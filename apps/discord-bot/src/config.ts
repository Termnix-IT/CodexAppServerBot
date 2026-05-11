import { z } from "zod";

export const BotConfigSchema = z.object({
  discordToken: z.string().min(1),
  discordClientId: z.string().min(1),
  discordGuildId: z.string().min(1).optional(),
  codexGatewayUrl: z.string().url().default("http://127.0.0.1:3000"),
  workspaceId: z.string().min(1).default("default"),
  defaultExportTarget: z.string().min(1).optional()
});

export type BotConfig = z.infer<typeof BotConfigSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): BotConfig {
  return BotConfigSchema.parse({
    discordToken: emptyToUndefined(env.DISCORD_TOKEN),
    discordClientId: emptyToUndefined(env.DISCORD_CLIENT_ID),
    discordGuildId: emptyToUndefined(env.DISCORD_GUILD_ID),
    codexGatewayUrl: env.CODEX_GATEWAY_URL ?? "http://127.0.0.1:3000",
    workspaceId: env.WORKSPACE_ID ?? "default",
    defaultExportTarget: emptyToUndefined(env.DEFAULT_EXPORT_TARGET)
  });
}

function emptyToUndefined(value: string | undefined): string | undefined {
  return value && value.trim() ? value : undefined;
}
