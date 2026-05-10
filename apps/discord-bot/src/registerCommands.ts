import { REST, Routes } from "discord.js";
import type { BotConfig } from "./config.js";
import { commandDefinitions } from "./commands/codex.js";

export async function registerCommands(config: BotConfig): Promise<void> {
  const rest = new REST({ version: "10" }).setToken(config.discordToken);

  if (config.discordGuildId) {
    await rest.put(Routes.applicationGuildCommands(config.discordClientId, config.discordGuildId), {
      body: commandDefinitions
    });
    return;
  }

  await rest.put(Routes.applicationCommands(config.discordClientId), {
    body: commandDefinitions
  });
}
