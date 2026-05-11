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
import type { ApprovalAction, ProposedCommand } from "@codex-app-server-bot/shared";
import type { GatewayClient } from "../gateway/client.js";

const CUSTOM_ID_PREFIX = "codex";
const EXPORT_CUSTOM_ID_PREFIX = "codex-export";
const REVISE_MODAL_PREFIX = "codex-revise";
const REVISE_PROMPT_INPUT_ID = "prompt";

const actionCodeToApprovalAction = {
  ap: "approve_patch",
  apt: "approve_patch_and_test",
  rj: "reject",
  rv: "revise"
} as const satisfies Record<string, ApprovalAction>;

type ApprovalActionCode = keyof typeof actionCodeToApprovalAction;

export function buildApprovalActionRow(
  taskId: string,
  proposalId: string,
  canApplyPatch = true
): ActionRowBuilder<ButtonBuilder> {
  const row = new ActionRowBuilder<ButtonBuilder>();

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

export function isReviseModal(customId: string): boolean {
  return customId.startsWith(`${REVISE_MODAL_PREFIX}:`);
}

export async function handleApprovalButton(
  interaction: ButtonInteraction,
  gatewayClient: GatewayClient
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

export function buildExportApprovalActionRow(exportPlanId: string): ActionRowBuilder<ButtonBuilder> {
  return new ActionRowBuilder<ButtonBuilder>().addComponents(
    new ButtonBuilder()
      .setCustomId(`${EXPORT_CUSTOM_ID_PREFIX}:ap:${exportPlanId}`)
      .setLabel("Export を適用")
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`${EXPORT_CUSTOM_ID_PREFIX}:rj:${exportPlanId}`)
      .setLabel("Export を却下")
      .setStyle(ButtonStyle.Danger)
  );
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
      "差分:",
      "```diff",
      truncateForCodeBlock(response.proposal.patchText || "diff は検出されませんでした。", 1200),
      "```",
      "",
      "Commands:",
      "```text",
      truncateForCodeBlock(formatProposedCommands(response.proposal.proposedCommands), 500),
      "```",
      "",
      "新しい proposal を承認する場合は下のボタンを選択してください。"
    ].join("\n"),
    components: [buildApprovalActionRow(response.task.id, response.proposal.id, hasPatchText(response.proposal.patchText))]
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

function formatProposedCommands(commands: ProposedCommand[]): string {
  if (commands.length === 0) {
    return "No proposed commands.";
  }

  return commands.map((command) => `$ ${command.command}`).join("\n");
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

function truncateForCodeBlock(value: string, maxLength: number): string {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength - 40)}\n... Discord 表示用に出力を省略しました ...`;
}

function hasPatchText(patchText: string): boolean {
  return patchText.trim().length > 0;
}
