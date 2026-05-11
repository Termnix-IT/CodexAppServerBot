import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { WorkspacePathError } from "./pathSafety.js";

const execFileAsync = promisify(execFile);

export interface GitDiffResult {
  diff: string;
}

export async function getWorkspaceDiff(workspacePath: string): Promise<GitDiffResult> {
  try {
    const { stdout } = await execFileAsync("git", ["diff", "--no-ext-diff", "--"], {
      cwd: workspacePath,
      maxBuffer: 1024 * 1024 * 5,
      windowsHide: true
    });

    return {
      diff: stdout
    };
  } catch (error) {
    throw new WorkspacePathError(`Failed to read workspace git diff: ${error instanceof Error ? error.message : "Unknown error"}`);
  }
}
