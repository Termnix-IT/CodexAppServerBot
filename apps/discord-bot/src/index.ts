import { Client, Events, GatewayIntentBits } from "discord.js";
import { loadConfig } from "./config.js";
import { loadEnv } from "./env.js";
import { GatewayClient } from "./gateway/client.js";
import { handleInteraction } from "./interactions/index.js";
import { registerCommands } from "./registerCommands.js";

loadEnv();
const config = loadConfig();
const gatewayClient = new GatewayClient(config.codexGatewayUrl);

await registerCommands(config);

const client = new Client({
  intents: [GatewayIntentBits.Guilds]
});

client.once(Events.ClientReady, (readyClient) => {
  console.log(`Discord Bot logged in as ${readyClient.user.tag}`);
});

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    await handleInteraction({ interaction, gatewayClient, config });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error(error);

    if (interaction.isRepliable()) {
      const payload = {
        content: `処理に失敗しました: ${message}`,
        ephemeral: true
      };

      if (interaction.deferred || interaction.replied) {
        await interaction.followUp(payload);
      } else {
        await interaction.reply(payload);
      }
    }
  }
});

await client.login(config.discordToken);
