import type { ChatInputCommandInteraction } from "discord.js";
import type { ExportPlanFile, Proposal, ProposedCommand, TaskLog, TaskMode, WorkspaceTreeEntry } from "@codex-app-server-bot/shared";
import type { BotConfig } from "../config.js";
import type { GatewayClient } from "../gateway/client.js";
import { buildApprovalActionRow, buildExportApprovalActionRow } from "./approvalButtons.js";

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
    case "ask":
      await handleAnswerCommand({ interaction, gatewayClient, config }, "ask");
      return;
    case "plan":
      await handleAnswerCommand({ interaction, gatewayClient, config }, "plan");
      return;
    case "propose":
      await handleProposeCommand({ interaction, gatewayClient, config });
      return;
    case "status":
      await handleStatusCommand({ interaction, gatewayClient, config });
      return;
    case "proposal":
      await handleProposalCommand({ interaction, gatewayClient, config });
      return;
    case "logs":
      await handleLogsCommand({ interaction, gatewayClient, config });
      return;
    case "diff":
      await handleDiffCommand({ interaction, gatewayClient, config });
      return;
    case "workspace":
      await handleWorkspaceCommand({ interaction, gatewayClient, config });
      return;
    case "workspace-create":
      await handleWorkspaceCreateCommand({ interaction, gatewayClient, config });
      return;
    case "export-plan":
      await handleExportPlanCommand({ interaction, gatewayClient, config });
      return;
  }

  await interaction.reply({
    content: `未対応の subcommand です: ${subcommand}`,
    ephemeral: true
  });
}

async function handleAnswerCommand(
  { interaction, gatewayClient, config }: HandleCodexCommandOptions,
  mode: Extract<TaskMode, "ask" | "plan">
): Promise<void> {
  const prompt = interaction.options.getString("prompt", true);
  const projectAlias = interaction.options.getString("project") ?? undefined;

  await interaction.deferReply();

  const response = await gatewayClient.createTask({
    workspaceId: config.workspaceId,
    discordUserId: interaction.user.id,
    discordChannelId: interaction.channelId,
    discordMessageId: interaction.id,
    projectAlias,
    mode,
    prompt
  });
  const answerResponse = await gatewayClient.generateAnswer(response.task.id);

  await interaction.editReply({
    content: formatAnswerMessage(response.task.id, mode, response.task.projectAlias, answerResponse.answer)
  });
}

async function handleProposeCommand({
  interaction,
  gatewayClient,
  config
}: HandleCodexCommandOptions): Promise<void> {
  const prompt = interaction.options.getString("prompt", true);
  const projectAlias = interaction.options.getString("project") ?? undefined;

  await interaction.deferReply();

  const response = await gatewayClient.createTask({
    workspaceId: config.workspaceId,
    discordUserId: interaction.user.id,
    discordChannelId: interaction.channelId,
    discordMessageId: interaction.id,
    projectAlias,
    mode: "propose",
    prompt
  });
  const proposalResponse = await gatewayClient.generateProposal(response.task.id);

  await interaction.editReply({
    content: formatProposalMessage(
      response.task.id,
      proposalResponse.proposal.id,
      response.task.projectAlias,
      proposalResponse.proposal.summary,
      proposalResponse.proposal.patchText
    ),
    components: [buildApprovalActionRow(response.task.id, proposalResponse.proposal.id)]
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
      "Task の状態を取得しました。",
      "",
      `Task ID: \`${response.task.id}\``,
      `Mode: \`${response.task.mode}\``,
      `状態: \`${response.task.status}\``,
      `Workspace: \`${response.task.workspaceId}\``,
      `Project: \`${response.task.projectAlias ?? "root"}\``,
      `作成日時: \`${response.task.createdAt}\``,
      `更新日時: \`${response.task.updatedAt}\``,
      "",
      "依頼内容:",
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

async function handleProposalCommand({
  interaction,
  gatewayClient
}: HandleCodexCommandOptions): Promise<void> {
  const proposalId = interaction.options.getString("proposal_id", true);
  const patchPart = interaction.options.getInteger("patch_part") ?? 1;

  await interaction.deferReply({ ephemeral: true });

  const response = await gatewayClient.getProposal(proposalId);
  const patchChunks = chunkForDiscordCodeBlock(response.proposal.patchText || "diff は検出されませんでした。", 1300);
  const selectedPart = clampPart(patchPart, patchChunks.length);

  await interaction.editReply({
    content: [
      "Proposal の詳細を取得しました。",
      "",
      `Task ID: \`${response.task.id}\``,
      `Proposal ID: \`${response.proposal.id}\``,
      `Task 状態: \`${response.task.status}\``,
      `Proposal 状態: \`${response.proposal.status}\``,
      `Project: \`${response.task.projectAlias ?? "root"}\``,
      `Patch: \`${response.proposal.patchText.trim() ? "あり" : "なし"}\``,
      `Patch part: \`${selectedPart}/${patchChunks.length}\``,
      "",
      "概要:",
      response.proposal.summary,
      "",
      "Commands:",
      "```text",
      truncateForDiscordCodeBlock(formatProposedCommands(response.proposal.proposedCommands), 500),
      "```",
      "",
      "Patch:",
      "```diff",
      patchChunks[selectedPart - 1] ?? "",
      "```"
    ].join("\n")
  });
}

async function handleLogsCommand({
  interaction,
  gatewayClient
}: HandleCodexCommandOptions): Promise<void> {
  const taskId = interaction.options.getString("task_id", true);
  const part = interaction.options.getInteger("part") ?? 1;

  await interaction.deferReply({ ephemeral: true });

  const response = await gatewayClient.listTaskLogs(taskId);
  const logChunks = chunkForDiscordCodeBlock(formatTaskLogs(response.logs), 1500);
  const selectedPart = clampPart(part, logChunks.length);
  await interaction.editReply({
    content: [
      "Task log を取得しました。",
      "",
      `Task ID: \`${taskId}\``,
      `Part: \`${selectedPart}/${logChunks.length}\``,
      "",
      "Logs:",
      "```text",
      logChunks[selectedPart - 1] ?? "",
      "```"
    ].join("\n")
  });
}

async function handleDiffCommand({
  interaction,
  gatewayClient
}: HandleCodexCommandOptions): Promise<void> {
  const taskId = interaction.options.getString("task_id", true);
  const part = interaction.options.getInteger("part") ?? 1;

  await interaction.deferReply({ ephemeral: true });

  const response = await gatewayClient.getTaskDiff(taskId);
  const diffText = response.diff.trim() || "差分はありません。";
  const diffChunks = chunkForDiscordCodeBlock(diffText, 1500);
  const selectedPart = clampPart(part, diffChunks.length);
  await interaction.editReply({
    content: [
      "Task 対象 workspace の git diff を取得しました。",
      "",
      `Task ID: \`${response.task.id}\``,
      `Project: \`${response.task.projectAlias ?? "root"}\``,
      `Part: \`${selectedPart}/${diffChunks.length}\``,
      response.truncated ? "Gateway 側で diff を省略しています。必要なら workspace で直接確認してください。" : undefined,
      "",
      "Diff:",
      "```diff",
      diffChunks[selectedPart - 1] ?? "",
      "```"
    ]
      .filter(Boolean)
      .join("\n")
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
      "Workspace のフォルダ状況を取得しました。",
      "",
      `Path: \`${response.workspacePath}\``,
      `表示階層: \`${response.maxDepth}\``,
      response.truncated ? `項目数: \`${response.maxEntries}+\` (省略あり)` : `項目数: \`${countWorkspaceEntries(response.entries)}\``,
      "",
      "一覧:",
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
      "Workspace project フォルダを作成しました。",
      "",
      `Name: \`${response.projectName}\``,
      `相対 path: \`${response.relativePath}\``,
      `Workspace: \`${response.workspacePath}\``,
      "",
      "次に `/codex workspace` でフォルダ状況を確認できます。"
    ].join("\n")
  });
}

async function handleExportPlanCommand({
  interaction,
  gatewayClient
}: HandleCodexCommandOptions): Promise<void> {
  const project = interaction.options.getString("project", true);
  const target = interaction.options.getString("target", true);

  await interaction.deferReply({ ephemeral: true });

  const response = await gatewayClient.createExportPlan({ project, target, requestedBy: interaction.user.id });
  await interaction.editReply({
    content: [
      "Export plan を作成しました。実行はまだ行いません。",
      "",
      `Export plan ID: \`${response.exportPlanId}\``,
      `Project: \`${response.projectName}\``,
      `Target label: \`${response.targetLabel}\``,
      `状態: \`${response.status}\``,
      `Project path: \`${response.projectPath}\``,
      `Files: \`${response.totalFiles}\``,
      `Total size: \`${formatBytes(response.totalBytes)}\``,
      response.truncated ? `表示: \`${response.files.length}/${response.totalFiles}\` (省略あり)` : `表示: \`${response.files.length}/${response.totalFiles}\``,
      response.truncated ? "Files が省略されているため、この plan は適用できません。対象を減らして作り直してください。" : undefined,
      "",
      "Target preview:",
      "```text",
      truncateForDiscordCodeBlock(formatExportTargetPreview(response.targetPreview), 700),
      "```",
      "",
      "Files:",
      "```text",
      truncateForDiscordCodeBlock(formatExportPlanFiles(response.files), 1500),
      "```",
      "",
      response.truncated
        ? "この plan は却下して、対象 file 数を減らしてから作り直してください。"
        : "適用する場合は下のボタンで明示承認してください。既存 file と内容が違う場合は conflict として停止します。"
    ]
      .filter(Boolean)
      .join("\n"),
    components: [buildExportApprovalActionRow(response.exportPlanId, !response.truncated)]
  });
}

function formatAnswerMessage(taskId: string, mode: Extract<TaskMode, "ask" | "plan">, projectAlias: string | undefined, answer: string): string {
  const title = mode === "plan" ? "Codex plan を作成しました。" : "Codex answer を作成しました。";

  return [
    title,
    "",
    `Task ID: \`${taskId}\``,
    `Mode: \`${mode}\``,
    `Project: \`${projectAlias ?? "root"}\``,
    "",
    "回答:",
    truncateForDiscordMessage(answer, 1700),
    "",
    "全文は `/codex logs` で確認できます。"
  ].join("\n");
}

function formatProposalMessage(
  taskId: string,
  proposalId: string,
  projectAlias: string | undefined,
  summary: string,
  patchText: string
): string {
  const hasPatch = hasPatchText(patchText);
  const diffPreview = hasPatch ? truncateForDiscordCodeBlock(patchText, 1200) : "承認後に Codex へ元の依頼内容を渡して実装します。";

  return [
    "Codex proposal を作成しました。",
    "",
    `Task ID: \`${taskId}\``,
    `Proposal ID: \`${proposalId}\``,
    `Project: \`${projectAlias ?? "root"}\``,
    "",
    "概要:",
    summary,
    "",
    hasPatch ? "差分:" : "実装方針:",
    hasPatch ? "```diff" : "```text",
    diffPreview,
    "```",
    "",
    "通常はこのまま `実装を依頼` を押してください。必要なら `修正依頼` で方針を調整できます。"
  ].join("\n");
}

function formatProposedCommands(commands: ProposedCommand[]): string {
  if (commands.length === 0) {
    return "No proposed commands.";
  }

  return commands.map((command) => `$ ${command.command}`).join("\n");
}

function truncateForDiscordMessage(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength - 45)}\n... Discord 表示用に回答を省略しました ...`;
}

function truncateForDiscordCodeBlock(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength - 40)}\n... Discord 表示用に diff を省略しました ...`;
}

function chunkForDiscordCodeBlock(value: string, maxLength: number): string[] {
  if (!value) {
    return [""];
  }

  const chunks: string[] = [];
  for (let index = 0; index < value.length; index += maxLength) {
    chunks.push(value.slice(index, index + maxLength));
  }

  return chunks.length > 0 ? chunks : [""];
}

function clampPart(part: number, totalParts: number): number {
  return Math.min(Math.max(part, 1), Math.max(totalParts, 1));
}

function formatProposalStatusList(proposals: Proposal[]): string {
  if (proposals.length === 0) {
    return "proposal はありません。";
  }

  return proposals
    .map((proposal) =>
      [
        `id=${proposal.id}`,
        `status=${proposal.status}`,
        `patch=${proposal.patchText.trim() ? "あり" : "なし"}`,
        `commands=${proposal.proposedCommands.length}`,
        `updated=${proposal.updatedAt}`
      ].join(" ")
    )
    .join("\n");
}

function formatTaskLogs(logs: TaskLog[]): string {
  if (logs.length === 0) {
    return "log はありません。";
  }

  return logs
    .map((log) => `[${log.createdAt}] ${log.level.toUpperCase()} ${log.message}`)
    .join("\n\n");
}

function formatWorkspaceTree(entries: WorkspaceTreeEntry[]): string {
  if (entries.length === 0) {
    return "workspace は空です。";
  }

  return entries.map((entry) => formatWorkspaceTreeEntry(entry, "")).join("\n");
}

function formatWorkspaceTreeEntry(entry: WorkspaceTreeEntry, indent: string): string {
  const suffix = entry.type === "directory" ? "/" : "";
  const current = `${indent}${entry.name}${suffix}`;
  const children = entry.children?.map((child) => formatWorkspaceTreeEntry(child, `${indent}  `)) ?? [];
  return [current, ...children].join("\n");
}

function formatExportPlanFiles(files: ExportPlanFile[]): string {
  if (files.length === 0) {
    return "export 対象 file はありません。";
  }

  return files.map((file) => `${file.path} (${formatBytes(file.sizeBytes)})`).join("\n");
}

function formatExportTargetPreview(
  targetPreview: { newFiles: string[]; identicalFiles: string[]; conflictFiles: string[] } | undefined
): string {
  if (!targetPreview) {
    return "target preview はありません。";
  }

  return [
    `New: ${targetPreview.newFiles.length}`,
    `Identical: ${targetPreview.identicalFiles.length}`,
    `Conflicts: ${targetPreview.conflictFiles.length}`,
    "",
    "Conflict files:",
    targetPreview.conflictFiles.join("\n") || "conflict はありません。"
  ].join("\n");
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KiB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

function countWorkspaceEntries(entries: WorkspaceTreeEntry[]): number {
  return entries.reduce((total, entry) => total + 1 + countWorkspaceEntries(entry.children ?? []), 0);
}

function hasPatchText(patchText: string): boolean {
  return patchText.trim().length > 0;
}
