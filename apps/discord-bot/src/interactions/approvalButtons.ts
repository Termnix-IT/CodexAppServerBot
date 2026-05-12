import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  type ButtonInteraction,
  type ModalSubmitInteraction
} from "discord.js";
import type { ApprovalAction } from "@codex-app-server-bot/shared";
import type { RunImplementationResponse } from "@codex-app-server-bot/shared";
import type { BotConfig } from "../config.js";
import type { GatewayClient } from "../gateway/client.js";

const CUSTOM_ID_PREFIX = "codex";
const EXPORT_CUSTOM_ID_PREFIX = "codex-export";
const POST_IMPLEMENTATION_CUSTOM_ID_PREFIX = "codex-post";
const REVISE_MODAL_PREFIX = "codex-revise";
const POST_IMPLEMENTATION_REVISE_MODAL_PREFIX = "codex-post-revise";
const REVISE_PROMPT_INPUT_ID = "prompt";

const actionCodeToApprovalAction = {
  ai: "approve_implementation",
  ap: "approve_patch",
  apt: "approve_patch_and_test",
  rj: "reject",
  rv: "revise"
} as const satisfies Record<string, ApprovalAction>;

type ApprovalActionCode = keyof typeof actionCodeToApprovalAction;

export function buildApprovalActionRow(
  taskId: string,
  proposalId: string,
  canApplyPatch = false
): ActionRowBuilder<ButtonBuilder> {
  const row = new ActionRowBuilder<ButtonBuilder>();

  row.addComponents(
    new ButtonBuilder()
      .setCustomId(buildApprovalCustomId("ai", taskId, proposalId))
      .setLabel("実装を依頼")
      .setStyle(ButtonStyle.Success)
  );

  if (canApplyPatch) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(buildApprovalCustomId("ap", taskId, proposalId))
        .setLabel("Patch を適用")
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(buildApprovalCustomId("apt", taskId, proposalId))
        .setLabel("Patch 適用 & Test")
        .setStyle(ButtonStyle.Primary)
    );
  }

  return row.addComponents(
    new ButtonBuilder()
      .setCustomId(buildApprovalCustomId("rj", taskId, proposalId))
      .setLabel("却下")
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(buildApprovalCustomId("rv", taskId, proposalId))
      .setLabel("修正依頼")
      .setStyle(ButtonStyle.Secondary)
  );
}

export function isApprovalButton(customId: string): boolean {
  return customId.startsWith(`${CUSTOM_ID_PREFIX}:`);
}

export function isExportApprovalButton(customId: string): boolean {
  return customId.startsWith(`${EXPORT_CUSTOM_ID_PREFIX}:`);
}

export function isPostImplementationButton(customId: string): boolean {
  return customId.startsWith(`${POST_IMPLEMENTATION_CUSTOM_ID_PREFIX}:`);
}

export function isReviseModal(customId: string): boolean {
  return customId.startsWith(`${REVISE_MODAL_PREFIX}:`);
}

export function isPostImplementationReviseModal(customId: string): boolean {
  return customId.startsWith(`${POST_IMPLEMENTATION_REVISE_MODAL_PREFIX}:`);
}

export async function handleApprovalButton(
  interaction: ButtonInteraction,
  gatewayClient: GatewayClient,
  config: BotConfig
): Promise<void> {
  const parsed = parseApprovalCustomId(interaction.customId);
  if (!parsed) {
    await interaction.reply({
      content: "不正な approval button です。",
      ephemeral: true
    });
    return;
  }

  if (parsed.action === "revise") {
    await interaction.showModal(buildReviseModal(parsed.taskId, parsed.proposalId));
    return;
  }

  await interaction.deferReply({ ephemeral: true });

  const response = await gatewayClient.createApproval(parsed.taskId, {
    proposalId: parsed.proposalId,
    action: parsed.action,
    approvedBy: interaction.user.id
  });

  if (response.approval.action === "approve_implementation") {
    const implementationResponse = await gatewayClient.runImplementation(parsed.taskId, parsed.proposalId);
    await interaction.editReply({
      content: formatImplementationCompleteMessage(implementationResponse),
      components: [buildPostImplementationActionRow(implementationResponse.task, config)]
    });
    return;
  }

  if (response.approval.action === "approve_patch" || response.approval.action === "approve_patch_and_test") {
    const applyResponse = await gatewayClient.applyProposal(parsed.taskId, parsed.proposalId);
    if (response.approval.action === "approve_patch_and_test") {
      const commandResponse = await gatewayClient.runProposalCommands(parsed.taskId, parsed.proposalId);
      await interaction.editReply({
        content: [
          "Patch を適用し、command を実行しました。",
          "",
          `Task: \`${commandResponse.task.id}\``,
          `Task 状態: \`${commandResponse.task.status}\``,
          `Proposal 状態: \`${commandResponse.proposal.status}\``,
          "",
          "Patch 適用結果:",
          "```text",
          truncateForCodeBlock(applyResponse.output, 700),
          "```",
          "",
          "Command 実行結果:",
          "```text",
          truncateForCodeBlock(formatCommandResults(commandResponse.results), 1200),
          "```"
        ].join("\n")
      });
      return;
    }

    await interaction.editReply({
      content: [
        "Patch を適用しました。",
        "",
        `Task: \`${applyResponse.task.id}\``,
        `Task 状態: \`${applyResponse.task.status}\``,
        `Proposal 状態: \`${applyResponse.proposal.status}\``,
        "",
        "出力:",
        "```text",
        truncateForCodeBlock(applyResponse.output, 1200),
        "```"
      ].join("\n")
    });
    return;
  }

  await interaction.editReply({
    content: [
      "承認操作を記録しました。",
      "",
      `操作: \`${response.approval.action}\``,
      `Task: \`${response.task.id}\``,
      `Task 状態: \`${response.task.status}\``,
      `Proposal 状態: \`${response.proposal.status}\``,
      "",
      actionFollowUpMessage(response.approval.action)
    ].join("\n")
  });
}

export function buildExportApprovalActionRow(exportPlanId: string, canApplyExport = true): ActionRowBuilder<ButtonBuilder> {
  const row = new ActionRowBuilder<ButtonBuilder>();

  if (canApplyExport) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`${EXPORT_CUSTOM_ID_PREFIX}:ap:${exportPlanId}`)
        .setLabel("Export を適用")
        .setStyle(ButtonStyle.Success)
    );
  }

  return row.addComponents(
    new ButtonBuilder()
      .setCustomId(`${EXPORT_CUSTOM_ID_PREFIX}:rj:${exportPlanId}`)
      .setLabel("Export を却下")
      .setStyle(ButtonStyle.Danger)
  );
}

function buildPostImplementationActionRow(
  task: { id: string; projectAlias?: string | undefined },
  config: BotConfig
): ActionRowBuilder<ButtonBuilder> {
  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`${POST_IMPLEMENTATION_CUSTOM_ID_PREFIX}:df:${task.id}`)
      .setLabel("Diff 確認")
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`${POST_IMPLEMENTATION_CUSTOM_ID_PREFIX}:rv:${task.id}`)
      .setLabel("追加修正")
      .setStyle(ButtonStyle.Primary)
  );

  if (task.projectAlias && config.defaultExportTarget) {
    row.addComponents(
      new ButtonBuilder()
        .setCustomId(`${POST_IMPLEMENTATION_CUSTOM_ID_PREFIX}:ex:${task.id}`)
        .setLabel("Export plan")
        .setStyle(ButtonStyle.Success)
    );
  }

  return row;
}

export async function handlePostImplementationButton(
  interaction: ButtonInteraction,
  gatewayClient: GatewayClient,
  config: BotConfig
): Promise<void> {
  const parsed = parsePostImplementationCustomId(interaction.customId);
  if (!parsed) {
    await interaction.reply({
      content: "不正な post implementation button です。",
      ephemeral: true
    });
    return;
  }

  if (parsed.action === "revise") {
    await interaction.showModal(buildPostImplementationReviseModal(parsed.taskId));
    return;
  }

  if (parsed.action === "export") {
    await interaction.deferReply({ ephemeral: true });
    const task = (await gatewayClient.getTask(parsed.taskId)).task;
    if (!task.projectAlias || !config.defaultExportTarget) {
      await interaction.editReply({
        content: "Export plan を作成できません。project または DEFAULT_EXPORT_TARGET が未設定です。"
      });
      return;
    }

    const response = await gatewayClient.createExportPlan({
      project: task.projectAlias,
      target: config.defaultExportTarget,
      requestedBy: interaction.user.id
    });
    await interaction.editReply({
      content: [
        "Export plan を作成しました。実行はまだ行いません。",
        "",
        `Export plan ID: \`${response.exportPlanId}\``,
        `Project: \`${response.projectName}\``,
        `Target label: \`${response.targetLabel}\``,
        `Files: \`${response.totalFiles}\``,
        response.truncated ? "Files が省略されているため、この plan は適用できません。対象を減らして作り直してください。" : undefined,
        `Conflicts: \`${response.targetPreview?.conflictFiles.length ?? 0}\``,
        "",
        response.truncated
          ? "この plan は却下して、対象 file 数を減らしてから作り直してください。"
          : "適用する場合は下のボタンで明示承認してください。"
      ]
        .filter(Boolean)
        .join("\n"),
      components: [buildExportApprovalActionRow(response.exportPlanId, !response.truncated)]
    });
    return;
  }

  await interaction.deferReply({ ephemeral: true });
  const response = await gatewayClient.getTaskDiff(parsed.taskId);
  await interaction.editReply({
    content: [
      "Task 対象 workspace の git diff を取得しました。",
      "",
      `Task ID: \`${response.task.id}\``,
      `Project: \`${response.task.projectAlias ?? "root"}\``,
      response.truncated ? "Gateway 側で diff を省略しています。必要なら `/codex diff` で分割確認してください。" : undefined,
      "",
      "Diff:",
      "```diff",
      truncateForCodeBlock(response.diff.trim() || "差分はありません。", 1500),
      "```"
    ]
      .filter(Boolean)
      .join("\n")
  });
}

export async function handleExportApprovalButton(
  interaction: ButtonInteraction,
  gatewayClient: GatewayClient
): Promise<void> {
  const parsed = parseExportApprovalCustomId(interaction.customId);
  if (!parsed) {
    await interaction.reply({
      content: "不正な export approval button です。",
      ephemeral: true
    });
    return;
  }

  await interaction.deferReply({ ephemeral: true });

  const approvalResponse = await gatewayClient.createExportApproval(parsed.exportPlanId, {
    action: parsed.action,
    approvedBy: interaction.user.id
  });

  if (parsed.action === "reject_export") {
    await interaction.editReply({
      content: [
        "Export plan を却下しました。",
        "",
        `Export plan: \`${approvalResponse.exportPlan.exportPlanId}\``,
        `状態: \`${approvalResponse.exportPlan.status}\``
      ].join("\n")
    });
    return;
  }

  const applyResponse = await gatewayClient.applyExportPlan(parsed.exportPlanId);
  if (applyResponse.result.conflicts.length > 0) {
    await interaction.editReply({
      content: [
        "Export は conflict のため停止しました。既存 file は上書きしていません。",
        "",
        `Export plan: \`${applyResponse.exportPlan.exportPlanId}\``,
        `Project: \`${applyResponse.exportPlan.projectName}\``,
        `Target label: \`${applyResponse.exportPlan.targetLabel}\``,
        `状態: \`${applyResponse.exportPlan.status}\``,
        "",
        `Conflicts: \`${applyResponse.result.conflicts.length}\``,
        `Skipped identical: \`${applyResponse.result.skippedFiles.length}\``,
        "",
        "Conflict files:",
        "```text",
        truncateForCodeBlock(applyResponse.result.conflicts.join("\n"), 1200),
        "```"
      ].join("\n")
    });
    return;
  }

  await interaction.editReply({
    content: [
      "Export を適用しました。",
      "",
      `Export plan: \`${applyResponse.exportPlan.exportPlanId}\``,
      `Project: \`${applyResponse.exportPlan.projectName}\``,
      `Target label: \`${applyResponse.exportPlan.targetLabel}\``,
      `状態: \`${applyResponse.exportPlan.status}\``,
      "",
      `Copied: \`${applyResponse.result.copiedFiles.length}\``,
      `Skipped: \`${applyResponse.result.skippedFiles.length}\``,
      "",
      "Copied files:",
      "```text",
      truncateForCodeBlock(applyResponse.result.copiedFiles.join("\n") || "copied file はありません。", 1200),
      "```"
    ].join("\n")
  });
}

function parseExportApprovalCustomId(customId: string):
  | {
      action: "approve_export" | "reject_export";
      exportPlanId: string;
    }
  | undefined {
  const [prefix, actionCode, exportPlanId] = customId.split(":");
  if (prefix !== EXPORT_CUSTOM_ID_PREFIX || !exportPlanId) {
    return undefined;
  }

  if (actionCode === "ap") {
    return { action: "approve_export", exportPlanId };
  }

  if (actionCode === "rj") {
    return { action: "reject_export", exportPlanId };
  }

  return undefined;
}

function parsePostImplementationCustomId(customId: string):
  | {
      action: "diff" | "revise" | "export";
      taskId: string;
    }
  | undefined {
  const [prefix, actionCode, taskId] = customId.split(":");
  if (prefix !== POST_IMPLEMENTATION_CUSTOM_ID_PREFIX || !taskId) {
    return undefined;
  }

  if (actionCode === "df") {
    return { action: "diff", taskId };
  }

  if (actionCode === "rv") {
    return { action: "revise", taskId };
  }

  if (actionCode === "ex") {
    return { action: "export", taskId };
  }

  return undefined;
}

function buildApprovalCustomId(actionCode: ApprovalActionCode, taskId: string, proposalId: string): string {
  return `${CUSTOM_ID_PREFIX}:${actionCode}:${taskId}:${proposalId}`;
}

function parseApprovalCustomId(customId: string):
  | {
      action: ApprovalAction;
      taskId: string;
      proposalId: string;
    }
  | undefined {
  const [prefix, actionCode, taskId, proposalId] = customId.split(":");
  if (prefix !== CUSTOM_ID_PREFIX || !isApprovalActionCode(actionCode) || !taskId || !proposalId) {
    return undefined;
  }

  return {
    action: actionCodeToApprovalAction[actionCode],
    taskId,
    proposalId
  };
}

function isApprovalActionCode(value: string | undefined): value is ApprovalActionCode {
  return Boolean(value && value in actionCodeToApprovalAction);
}

function actionFollowUpMessage(action: ApprovalAction): string {
  switch (action) {
    case "approve_patch":
      return "Patch を適用します。";
    case "approve_patch_and_test":
      return "Patch を適用して command を実行します。";
    case "approve_implementation":
      return "Codex に実装作業を依頼します。";
    case "reject":
      return "この proposal は却下されました。workspace には何も適用しません。";
    case "revise":
      return "追加指示をもとに proposal を作り直します。";
  }
}

export async function handleReviseModal(
  interaction: ModalSubmitInteraction,
  gatewayClient: GatewayClient
): Promise<void> {
  const parsed = parseReviseModalCustomId(interaction.customId);
  if (!parsed) {
    await interaction.reply({
      content: "不正な修正依頼 modal です。",
      ephemeral: true
    });
    return;
  }

  const prompt = interaction.fields.getTextInputValue(REVISE_PROMPT_INPUT_ID);
  await interaction.deferReply({ ephemeral: true });

  const response = await gatewayClient.reviseProposal(parsed.taskId, parsed.proposalId, {
    approvedBy: interaction.user.id,
    prompt
  });

  await interaction.editReply({
    content: [
      "修正版 proposal を作成しました。",
      "",
      `Task: \`${response.task.id}\``,
      `Project: \`${response.task.projectAlias ?? "root"}\``,
      `却下した proposal: \`${response.rejectedProposal.id}\``,
      `新しい proposal: \`${response.proposal.id}\``,
      "",
      "概要:",
      response.proposal.summary,
      "",
      response.proposal.patchText.trim() ? "差分:" : "実装方針:",
      response.proposal.patchText.trim() ? "```diff" : "```text",
      truncateForCodeBlock(response.proposal.patchText || "承認後に Codex へ元の依頼内容と追加指示を渡して実装します。", 1200),
      "```",
      "",
      "新しい proposal を承認する場合は下のボタンで Codex に実装を依頼してください。"
    ].join("\n"),
    components: [buildApprovalActionRow(response.task.id, response.proposal.id)]
  });
}

export async function handlePostImplementationReviseModal(
  interaction: ModalSubmitInteraction,
  gatewayClient: GatewayClient
): Promise<void> {
  const parsed = parsePostImplementationReviseModalCustomId(interaction.customId);
  if (!parsed) {
    await interaction.reply({
      content: "不正な追加修正 modal です。",
      ephemeral: true
    });
    return;
  }

  const prompt = interaction.fields.getTextInputValue(REVISE_PROMPT_INPUT_ID);
  await interaction.deferReply({ ephemeral: true });

  const originalTask = (await gatewayClient.getTask(parsed.taskId)).task;
  const taskResponse = await gatewayClient.createTask({
    workspaceId: originalTask.workspaceId,
    discordUserId: interaction.user.id,
    discordChannelId: interaction.channelId ?? originalTask.discordChannelId,
    discordMessageId: interaction.id,
    projectAlias: originalTask.projectAlias,
    mode: "propose",
    prompt: ["元の依頼:", originalTask.prompt, "", "追加修正:", prompt].join("\n")
  });
  const proposalResponse = await gatewayClient.generateProposal(taskResponse.task.id);

  await interaction.editReply({
    content: [
      "追加修正用の proposal を作成しました。",
      "",
      `Task: \`${taskResponse.task.id}\``,
      `Project: \`${taskResponse.task.projectAlias ?? "root"}\``,
      `Proposal: \`${proposalResponse.proposal.id}\``,
      "",
      "概要:",
      proposalResponse.proposal.summary,
      "",
      "実装方針:",
      "```text",
      truncateForCodeBlock(proposalResponse.proposal.patchText || "承認後に Codex へ追加修正を依頼します。", 1200),
      "```",
      "",
      "承認する場合は下のボタンで Codex に実装を依頼してください。"
    ].join("\n"),
    components: [buildApprovalActionRow(taskResponse.task.id, proposalResponse.proposal.id)]
  });
}

function buildReviseModal(taskId: string, proposalId: string): ModalBuilder {
  const promptInput = new TextInputBuilder()
    .setCustomId(REVISE_PROMPT_INPUT_ID)
    .setLabel("追加の修正指示")
    .setStyle(TextInputStyle.Paragraph)
    .setMinLength(1)
    .setMaxLength(1800)
    .setRequired(true);

  return new ModalBuilder()
    .setCustomId(`${REVISE_MODAL_PREFIX}:${taskId}:${proposalId}`)
    .setTitle("Codex proposal の修正依頼")
    .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(promptInput));
}

function buildPostImplementationReviseModal(taskId: string): ModalBuilder {
  const promptInput = new TextInputBuilder()
    .setCustomId(REVISE_PROMPT_INPUT_ID)
    .setLabel("追加修正の内容")
    .setStyle(TextInputStyle.Paragraph)
    .setMinLength(1)
    .setMaxLength(1800)
    .setRequired(true);

  return new ModalBuilder()
    .setCustomId(`${POST_IMPLEMENTATION_REVISE_MODAL_PREFIX}:${taskId}`)
    .setTitle("実装後の追加修正")
    .addComponents(new ActionRowBuilder<TextInputBuilder>().addComponents(promptInput));
}

function parseReviseModalCustomId(customId: string):
  | {
      taskId: string;
      proposalId: string;
    }
  | undefined {
  const [prefix, taskId, proposalId] = customId.split(":");
  if (prefix !== REVISE_MODAL_PREFIX || !taskId || !proposalId) {
    return undefined;
  }

  return { taskId, proposalId };
}

function parsePostImplementationReviseModalCustomId(customId: string):
  | {
      taskId: string;
    }
  | undefined {
  const [prefix, taskId] = customId.split(":");
  if (prefix !== POST_IMPLEMENTATION_REVISE_MODAL_PREFIX || !taskId) {
    return undefined;
  }

  return { taskId };
}

function formatImplementationCompleteMessage(response: RunImplementationResponse): string {
  return [
    "実装が完了しました。",
    "",
    `Task: \`${response.task.id}\``,
    `Project: \`${response.task.projectAlias ?? "root"}\``,
    `状態: \`${response.task.status}\``,
    "",
    "変更ファイル:",
    "```text",
    truncateForCodeBlock(formatChangedFiles(response.changedFiles), 500),
    "```",
    "",
    "詳細は `Diff 確認` または `/codex logs` で確認できます。"
  ].join("\n");
}

function formatCommandResults(
  results: Array<{ command: string; exitCode: number; stdout: string; stderr: string; durationMs: number }>
): string {
  if (results.length === 0) {
    return "提案された command はありません。";
  }

  return results
    .map((result) => {
      const output = [result.stdout.trim(), result.stderr.trim()].filter(Boolean).join("\n");
      return [`$ ${result.command}`, `exitCode=${result.exitCode} durationMs=${result.durationMs}`, output].filter(Boolean).join("\n");
    })
    .join("\n\n");
}

function formatChangedFiles(changedFiles: string[], maxFiles = 5): string {
  if (changedFiles.length === 0) {
    return "変更ファイルは報告されませんでした。";
  }

  const visibleFiles = changedFiles.slice(0, maxFiles);
  const suffix = changedFiles.length > maxFiles ? `\n... 他 ${changedFiles.length - maxFiles} 件` : "";
  return `${visibleFiles.join("\n")}${suffix}`;
}

function truncateForCodeBlock(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength - 40)}\n... Discord 表示用に出力を省略しました ...`;
}

function hasPatchText(patchText: string): boolean {
  return patchText.trim().length > 0;
}
