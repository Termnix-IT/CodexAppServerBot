import { spawn } from "node:child_process";
import type { CommandExecutionResult, ProposedCommand } from "@codex-app-server-bot/shared";
import { redactCommandResult, redactSecrets } from "../security/redactSecrets.js";

export interface RunProposedCommandsOptions {
  workspacePath: string;
  commands: ProposedCommand[];
  allowlist: string[];
  timeoutMs: number;
}

export async function runProposedCommands({
  workspacePath,
  commands,
  allowlist,
  timeoutMs
}: RunProposedCommandsOptions): Promise<CommandExecutionResult[]> {
  const results: CommandExecutionResult[] = [];

  for (const proposedCommand of commands) {
    if (!allowlist.includes(proposedCommand.command)) {
      throw new CommandExecutionError(`Command is not allowlisted: ${proposedCommand.command}`);
    }

    results.push(await runCommand(workspacePath, proposedCommand.command, timeoutMs));
  }

  return results;
}

export class CommandExecutionError extends Error {
  constructor(message: string) {
    super(message);
  }
}

function runCommand(workspacePath: string, command: string, timeoutMs: number): Promise<CommandExecutionResult> {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now();
    const child = spawn(command, {
      cwd: workspacePath,
      shell: true,
      stdio: ["ignore", "pipe", "pipe"]
    });

    let stdout = "";
    let stderr = "";
    let settled = false;

    const timeout = setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      child.kill();
      reject(new CommandExecutionError(`Command timed out after ${timeoutMs}ms: ${command}`));
    }, timeoutMs);

    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.once("error", (error) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeout);
      reject(new CommandExecutionError(error.message));
    });
    child.once("exit", (code) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeout);

      const result: CommandExecutionResult = {
        command,
        exitCode: code ?? -1,
        stdout,
        stderr,
        durationMs: Date.now() - startedAt
      };
      const redactedResult = redactCommandResult(result);

      if (redactedResult.exitCode !== 0) {
        reject(new CommandExecutionError(formatCommandFailure(redactedResult)));
        return;
      }

      resolve(redactedResult);
    });
  });
}

function formatCommandFailure(result: CommandExecutionResult): string {
  const output = [result.stdout.trim(), result.stderr.trim()].filter(Boolean).join("\n");
  return redactSecrets([`Command failed: ${result.command}`, `Exit code: ${result.exitCode}`, output].filter(Boolean).join("\n"));
}
