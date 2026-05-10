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
import type { GatewayClient } from "../gateway/client.js";

const CUSTOM_ID_PREFIX = "codex";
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
        .setLabel("Approve Patch")
        .setStyle(ButtonStyle.Success),
      new ButtonBuilder()
        .setCustomId(buildApprovalCustomId("apt", taskId, proposalId))
        .setLabel("Approve Patch & Test")
        .setStyle(ButtonStyle.Primary)
    );
  }

  return row.addComponents(
    new ButtonBuilder()
      .setCustomId(buildApprovalCustomId("rj", taskId, proposalId))
      .setLabel("Reject")
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(buildApprovalCustomId("rv", taskId, proposalId))
      .setLabel("Revise")
      .setStyle(ButtonStyle.Secondary)
  );
}

export function isApprovalButton(customId: string): boolean {
  return customId.startsWith(`${CUSTOM_ID_PREFIX}:`);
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
          `Task status: \`${commandResponse.task.status}\``,
          `Proposal status: \`${commandResponse.proposal.status}\``,
          "",
          "Patch output:",
          "```text",
          truncateForCodeBlock(applyResponse.output, 700),
          "```",
          "",
          "Command results:",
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
        `Task status: \`${applyResponse.task.status}\``,
        `Proposal status: \`${applyResponse.proposal.status}\``,
        "",
        "Output:",
        "```text",
        truncateForCodeBlock(applyResponse.output, 1200),
        "```"
      ].join("\n")
    });
    return;
  }

  await interaction.editReply({
    content: [
      "Approval を記録しました。",
      "",
      `Action: \`${response.approval.action}\``,
      `Task: \`${response.task.id}\``,
      `Task status: \`${response.task.status}\``,
      `Proposal status: \`${response.proposal.status}\``,
      "",
      actionFollowUpMessage(response.approval.action)
    ].join("\n")
  });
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
      return "この proposal は rejected になりました。workspace には何も適用しません。";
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
      content: "不正な revise modal です。",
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
      "Revise proposal を作成しました。",
      "",
      `Task: \`${response.task.id}\``,
      `Rejected proposal: \`${response.rejectedProposal.id}\``,
      `New proposal: \`${response.proposal.id}\``,
      "",
      "Summary:",
      response.proposal.summary,
      "",
      "Diff:",
      "```diff",
      truncateForCodeBlock(response.proposal.patchText || "diff は検出されませんでした。", 1200),
      "```",
      "",
      "新しい proposal を承認する場合は下の button を選択してください。"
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
    .setTitle("Revise Codex Proposal")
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

function formatCommandResults(
  results: Array<{ command: string; exitCode: number; stdout: string; stderr: string; durationMs: number }>
): string {
  if (results.length === 0) {
    return "No proposed commands.";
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

  return `${value.slice(0, maxLength - 40)}\n... output truncated in Discord preview ...`;
}

function hasPatchText(patchText: string): boolean {
  return patchText.trim().length > 0;
}
