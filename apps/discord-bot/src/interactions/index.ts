import type { Interaction } from "discord.js";
import type { BotConfig } from "../config.js";
import type { GatewayClient } from "../gateway/client.js";
import {
  handleApprovalButton,
  handleExportApprovalButton,
  handlePostImplementationButton,
  handlePostImplementationReviseModal,
  handleReviseModal,
  isApprovalButton,
  isExportApprovalButton,
  isPostImplementationButton,
  isPostImplementationReviseModal,
  isReviseModal
} from "./approvalButtons.js";
import { handleCodexCommand } from "./codex.js";

interface HandleInteractionOptions {
  interaction: Interaction;
  gatewayClient: GatewayClient;
  config: BotConfig;
}

export async function handleInteraction({
  interaction,
  gatewayClient,
  config
}: HandleInteractionOptions): Promise<void> {
  if (interaction.isButton() && isApprovalButton(interaction.customId)) {
    await handleApprovalButton(interaction, gatewayClient, config);
    return;
  }

  if (interaction.isButton() && isExportApprovalButton(interaction.customId)) {
    await handleExportApprovalButton(interaction, gatewayClient);
    return;
  }

  if (interaction.isButton() && isPostImplementationButton(interaction.customId)) {
    await handlePostImplementationButton(interaction, gatewayClient, config);
    return;
  }

  if (interaction.isModalSubmit() && isReviseModal(interaction.customId)) {
    await handleReviseModal(interaction, gatewayClient);
    return;
  }

  if (interaction.isModalSubmit() && isPostImplementationReviseModal(interaction.customId)) {
    await handlePostImplementationReviseModal(interaction, gatewayClient);
    return;
  }

  if (!interaction.isChatInputCommand()) {
    return;
  }

  if (interaction.commandName === "codex") {
    await handleCodexCommand({ interaction, gatewayClient, config });
  }
}
