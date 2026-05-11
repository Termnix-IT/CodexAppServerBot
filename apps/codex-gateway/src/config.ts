import { existsSync, statSync } from "node:fs";
import { resolve } from "node:path";

export interface GatewayConfig {
  host: string;
  port: number;
  databasePath: string;
  workspaceId: string;
  workspacePath: string;
  requireWorkspacePathExists: boolean;
  codexTransport: "stdio" | "ws";
  codexAppServerWsUrl: string;
  codexCommand: string;
  codexRequestTimeoutMs: number;
  codexTurnTimeoutMs: number;
  applyPatchOnApproval: boolean;
  commandAllowlist: string[];
  commandTimeoutMs: number;
  exportTargets: Record<string, string>;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): GatewayConfig {
  const workspacePath = resolve(env.WORKSPACE_PATH ?? "./workspace/project");
  const requireWorkspacePathExists = (env.REQUIRE_WORKSPACE_PATH_EXISTS ?? "false").toLowerCase() === "true";

  if (requireWorkspacePathExists) {
    assertWorkspacePathExists(workspacePath);
  }

  return {
    host: env.HOST ?? "127.0.0.1",
    port: Number(env.PORT ?? "3000"),
    databasePath: env.DATABASE_PATH ?? "./data/app.sqlite",
    workspaceId: env.WORKSPACE_ID ?? "default",
    workspacePath,
    requireWorkspacePathExists,
    codexTransport: parseCodexTransport(env.CODEX_TRANSPORT),
    codexAppServerWsUrl: env.CODEX_APP_SERVER_WS_URL ?? "ws://127.0.0.1:3001",
    codexCommand: env.CODEX_COMMAND ?? "codex",
    codexRequestTimeoutMs: Number(env.CODEX_REQUEST_TIMEOUT_MS ?? "60000"),
    codexTurnTimeoutMs: Number(env.CODEX_TURN_TIMEOUT_MS ?? "120000"),
    applyPatchOnApproval: (env.APPLY_PATCH_ON_APPROVAL ?? "true").toLowerCase() === "true",
    commandAllowlist: parseCommandAllowlist(env.COMMAND_ALLOWLIST),
    commandTimeoutMs: Number(env.COMMAND_TIMEOUT_MS ?? "120000"),
    exportTargets: parseExportTargets(env.EXPORT_TARGETS)
  };
}

function parseCodexTransport(value: string | undefined): "stdio" | "ws" {
  const transport = (value ?? "stdio").toLowerCase();
  if (transport === "stdio" || transport === "ws") {
    return transport;
  }

  throw new ConfigError(`CODEX_TRANSPORT must be "stdio" or "ws": ${value}`);
}

function assertWorkspacePathExists(workspacePath: string): void {
  if (!existsSync(workspacePath)) {
    throw new ConfigError(`WORKSPACE_PATH does not exist: ${workspacePath}`);
  }

  if (!statSync(workspacePath).isDirectory()) {
    throw new ConfigError(`WORKSPACE_PATH must be a directory: ${workspacePath}`);
  }
}

export class ConfigError extends Error {
  constructor(message: string) {
    super(message);
  }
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

function parseExportTargets(value: string | undefined): Record<string, string> {
  if (!value) {
    return {};
  }

  return Object.fromEntries(
    value
      .split(",")
      .map((entry) => entry.trim())
      .filter(Boolean)
      .map((entry) => {
        const separatorIndex = entry.indexOf("=");
        if (separatorIndex <= 0) {
          throw new ConfigError(`EXPORT_TARGETS entries must use label=path: ${entry}`);
        }

        const label = entry.slice(0, separatorIndex).trim();
        const targetPath = entry.slice(separatorIndex + 1).trim();
        if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/.test(label) || !targetPath) {
          throw new ConfigError(`Invalid EXPORT_TARGETS entry: ${entry}`);
        }

        const resolvedTargetPath = resolve(targetPath);
        if (!existsSync(resolvedTargetPath)) {
          throw new ConfigError(`EXPORT_TARGETS path does not exist: ${resolvedTargetPath}`);
        }
        if (!statSync(resolvedTargetPath).isDirectory()) {
          throw new ConfigError(`EXPORT_TARGETS path must be a directory: ${resolvedTargetPath}`);
        }

        return [label, resolvedTargetPath];
      })
  );
}
