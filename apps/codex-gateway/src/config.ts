export interface GatewayConfig {
  host: string;
  port: number;
  databasePath: string;
  workspaceId: string;
  workspacePath: string;
  codexCommand: string;
  codexRequestTimeoutMs: number;
  codexTurnTimeoutMs: number;
  applyPatchOnApproval: boolean;
  commandAllowlist: string[];
  commandTimeoutMs: number;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): GatewayConfig {
  return {
    host: env.HOST ?? "127.0.0.1",
    port: Number(env.PORT ?? "3000"),
    databasePath: env.DATABASE_PATH ?? "./data/app.sqlite",
    workspaceId: env.WORKSPACE_ID ?? "default",
    workspacePath: env.WORKSPACE_PATH ?? "./workspace/project",
    codexCommand: env.CODEX_COMMAND ?? "codex",
    codexRequestTimeoutMs: Number(env.CODEX_REQUEST_TIMEOUT_MS ?? "60000"),
    codexTurnTimeoutMs: Number(env.CODEX_TURN_TIMEOUT_MS ?? "120000"),
    applyPatchOnApproval: (env.APPLY_PATCH_ON_APPROVAL ?? "true").toLowerCase() === "true",
    commandAllowlist: parseCommandAllowlist(env.COMMAND_ALLOWLIST),
    commandTimeoutMs: Number(env.COMMAND_TIMEOUT_MS ?? "120000")
  };
}

function parseCommandAllowlist(value: string | undefined): string[] {
  if (value) {
    return value
      .split(",")
      .map((command) => command.trim())
      .filter(Boolean);
  }

  return ["npm test", "npm run test", "npm run build", "npm run lint", "pnpm test", "pnpm build", "pnpm lint"];
}
