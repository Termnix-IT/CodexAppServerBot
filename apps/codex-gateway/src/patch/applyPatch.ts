import { spawn } from "node:child_process";
import { redactSecrets } from "../security/redactSecrets.js";
import { validatePatchPaths } from "../workspace/pathSafety.js";

export interface ApplyPatchOptions {
  workspacePath: string;
  patchText: string;
}

export interface ApplyPatchResult {
  output: string;
}

export async function applyPatch({ workspacePath, patchText }: ApplyPatchOptions): Promise<ApplyPatchResult> {
  const normalizedPatch = normalizePatchText(patchText);
  if (!normalizedPatch.trim()) {
    throw new PatchApplyError("Patch text is empty.");
  }

  validatePatchPaths(workspacePath, normalizedPatch);
  await runGitApply(workspacePath, normalizedPatch, ["apply", "--check", "--whitespace=nowarn", "-"]);
  const applyResult = await runGitApply(workspacePath, normalizedPatch, ["apply", "--whitespace=nowarn", "-"]);

  return {
    output: redactSecrets(applyResult.output || "Patch applied successfully.")
  };
}

function normalizePatchText(patchText: string): string {
  const lfPatch = patchText.replace(/\r\n/g, "\n");
  return lfPatch.endsWith("\n") ? lfPatch : `${lfPatch}\n`;
}

export class PatchApplyError extends Error {
  constructor(message: string) {
    super(message);
  }
}

function runGitApply(workspacePath: string, patchText: string, args: string[]): Promise<ApplyPatchResult> {
  return new Promise((resolve, reject) => {
    const child = spawn("git", args, {
      cwd: workspacePath,
      stdio: ["pipe", "pipe", "pipe"]
    });

    let stdout = "";
    let stderr = "";

    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString();
    });
    child.once("error", (error) => {
      reject(new PatchApplyError(error.message));
    });
    child.once("exit", (code) => {
      const output = [stdout.trim(), stderr.trim()].filter(Boolean).join("\n");
      if (code !== 0) {
        reject(new PatchApplyError(redactSecrets(output || `git ${args.join(" ")} failed with exit code ${code ?? "null"}.`)));
        return;
      }

      resolve({ output: redactSecrets(output) });
    });

    child.stdin.end(patchText);
  });
}
