import type { ChatInputCommandInteraction } from "discord.js";
import type { Proposal, TaskLog, WorkspaceTreeEntry } from "@codex-app-server-bot/shared";
import type { BotConfig } from "../config.js";
import type { GatewayClient } from "../gateway/client.js";
import { buildApprovalActionRow } from "./approvalButtons.js";

interface HandleCodexCommandOptions {
  interaction: ChatInputCommandInteraction;
  gatewayClient: GatewayClient;
  config: BotConfig;
}

export async function handleCodexCommand({
  interaction,
  gatewayClient,
  config
}: HandleCodexCommandOptions): Promise<void> {
  const subcommand = interaction.options.getSubcommand();

  switch (subcommand) {
    case "propose":
      await handleProposeCommand({ interaction, gatewayClient, config });
      return;
    case "status":
      await handleStatusCommand({ interaction, gatewayClient, config });
      return;
    case "logs":
      await handleLogsCommand({ interaction, gatewayClient, config });
      return;
    case "workspace":
      await handleWorkspaceCommand({ interaction, gatewayClient, config });
      return;
    case "workspace-create":
      await handleWorkspaceCreateCommand({ interaction, gatewayClient, config });
      return;
  }

  await interaction.reply({
    content: `未対応の subcommand です: ${subcommand}`,
    ephemeral: true
  });
}

async function handleProposeCommand({
  interaction,
  gatewayClient,
  config
}: HandleCodexCommandOptions): Promise<void> {
  const prompt = interaction.options.getString("prompt", true);

  await interaction.deferReply();

  const response = await gatewayClient.createTask({
    workspaceId: config.workspaceId,
    discordUserId: interaction.user.id,
    discordChannelId: interaction.channelId,
    discordMessageId: interaction.id,
    mode: "propose",
    prompt
  });
  const proposalResponse = await gatewayClient.generateProposal(response.task.id);

  await interaction.editReply({
    content: formatProposalMessage(
      response.task.id,
      proposalResponse.proposal.id,
      proposalResponse.proposal.summary,
      proposalResponse.proposal.patchText
    ),
    components: [buildApprovalActionRow(response.task.id, proposalResponse.proposal.id, hasPatchText(proposalResponse.proposal.patchText))]
  });
}

async function handleStatusCommand({
  interaction,
  gatewayClient
}: HandleCodexCommandOptions): Promise<void> {
  const taskId = interaction.options.getString("task_id", true);

  await interaction.deferReply({ ephemeral: true });

  const response = await gatewayClient.getTask(taskId);
  await interaction.editReply({
    content: [
      "Task status を取得しました。",
      "",
      `Task ID: \`${response.task.id}\``,
      `Mode: \`${response.task.mode}\``,
      `Status: \`${response.task.status}\``,
      `Workspace: \`${response.task.workspaceId}\``,
      `Created: \`${response.task.createdAt}\``,
      `Updated: \`${response.task.updatedAt}\``,
      "",
      "Prompt:",
      "```text",
      truncateForDiscordCodeBlock(response.task.prompt, 800),
      "```",
      "",
      "Proposals:",
      "```text",
      truncateForDiscordCodeBlock(formatProposalStatusList(response.proposals), 1200),
      "```"
    ].join("\n")
  });
}

async function handleLogsCommand({
  interaction,
  gatewayClient
}: HandleCodexCommandOptions): Promise<void> {
  const taskId = interaction.options.getString("task_id", true);

  await interaction.deferReply({ ephemeral: true });

  const response = await gatewayClient.listTaskLogs(taskId);
  await interaction.editReply({
    content: [
      "Task logs を取得しました。",
      "",
      `Task ID: \`${taskId}\``,
      "",
      "Logs:",
      "```text",
      truncateForDiscordCodeBlock(formatTaskLogs(response.logs), 1600),
      "```"
    ].join("\n")
  });
}

async function handleWorkspaceCommand({
  interaction,
  gatewayClient
}: HandleCodexCommandOptions): Promise<void> {
  const depth = interaction.options.getInteger("depth") ?? 2;

  await interaction.deferReply({ ephemeral: true });

  const response = await gatewayClient.getWorkspaceTree({ depth, maxEntries: 120 });
  await interaction.editReply({
    content: [
      "Workspace tree を取得しました。",
      "",
      `Path: \`${response.workspacePath}\``,
      `Depth: \`${response.maxDepth}\``,
      response.truncated ? `Entries: \`${response.maxEntries}+\` (truncated)` : `Entries: \`${countWorkspaceEntries(response.entries)}\``,
      "",
      "Tree:",
      "```text",
      truncateForDiscordCodeBlock(formatWorkspaceTree(response.entries), 1600),
      "```"
    ].join("\n")
  });
}

async function handleWorkspaceCreateCommand({
  interaction,
  gatewayClient
}: HandleCodexCommandOptions): Promise<void> {
  const name = interaction.options.getString("name", true);

  await interaction.deferReply({ ephemeral: true });

  const response = await gatewayClient.createWorkspaceProject({ name });
  await interaction.editReply({
    content: [
      "Workspace project folder を作成しました。",
      "",
      `Name: \`${response.projectName}\``,
      `Relative path: \`${response.relativePath}\``,
      `Workspace: \`${response.workspacePath}\``,
      "",
      "次に `/codex workspace` で folder 状況を確認できます。"
    ].join("\n")
  });
}

function formatProposalMessage(taskId: string, proposalId: string, summary: string, patchText: string): string {
  const hasPatch = hasPatchText(patchText);
  const diffPreview = hasPatch ? truncateForDiscordCodeBlock(patchText, 1200) : "diff は検出されませんでした。";
  const followUp = hasPatch
    ? "承認する場合は下の button を選択してください。"
    : "適用可能な diff がないため、Reject または Revise を選択してください。";

  return [
    "Codex proposal を作成しました。",
    "",
    `Task ID: \`${taskId}\``,
    `Proposal ID: \`${proposalId}\``,
    "",
    "Summary:",
    summary,
    "",
    "Diff:",
    "```diff",
    diffPreview,
    "```",
    "",
    followUp
  ].join("\n");
}

function truncateForDiscordCodeBlock(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength - 40)}\n... diff truncated in Discord preview ...`;
}

function formatProposalStatusList(proposals: Proposal[]): string {
  if (proposals.length === 0) {
    return "No proposals.";
  }

  return proposals
    .map((proposal) =>
      [
        `id=${proposal.id}`,
        `status=${proposal.status}`,
        `patch=${proposal.patchText.trim() ? "yes" : "no"}`,
        `commands=${proposal.proposedCommands.length}`,
        `updated=${proposal.updatedAt}`
      ].join(" ")
    )
    .join("\n");
}

function formatTaskLogs(logs: TaskLog[]): string {
  if (logs.length === 0) {
    return "No logs.";
  }

  return logs
    .slice(-20)
    .map((log) => `[${log.createdAt}] ${log.level.toUpperCase()} ${log.message}`)
    .join("\n\n");
}

function formatWorkspaceTree(entries: WorkspaceTreeEntry[]): string {
  if (entries.length === 0) {
    return "Workspace is empty.";
  }

  return entries.map((entry) => formatWorkspaceTreeEntry(entry, "")).join("\n");
}

function formatWorkspaceTreeEntry(entry: WorkspaceTreeEntry, indent: string): string {
  const suffix = entry.type === "directory" ? "/" : "";
  const current = `${indent}${entry.name}${suffix}`;
  const children = entry.children?.map((child) => formatWorkspaceTreeEntry(child, `${indent}  `)) ?? [];
  return [current, ...children].join("\n");
}

function countWorkspaceEntries(entries: WorkspaceTreeEntry[]): number {
  return entries.reduce((total, entry) => total + 1 + countWorkspaceEntries(entry.children ?? []), 0);
}

function hasPatchText(patchText: string): boolean {
  return patchText.trim().length > 0;
}
