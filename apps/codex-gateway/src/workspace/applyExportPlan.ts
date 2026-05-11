import { constants } from "node:fs";
import { access, copyFile, mkdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { ExportApplyResult, ExportPlanFile } from "@codex-app-server-bot/shared";
import { assertPathInsideWorkspace, WorkspacePathError } from "./pathSafety.js";

interface ApplyExportPlanOptions {
  projectPath: string;
  targetPath: string;
  files: ExportPlanFile[];
}

export async function applyExportPlan({ projectPath, targetPath, files }: ApplyExportPlanOptions): Promise<ExportApplyResult> {
  const conflicts: string[] = [];
  const copiedFiles: string[] = [];
  const skippedFiles: string[] = [];

  for (const file of files) {
    assertPathInsideWorkspace(projectPath, file.path);
    assertPathInsideWorkspace(targetPath, file.path);

    const sourcePath = resolve(projectPath, file.path);
    const destinationPath = resolve(targetPath, file.path);

    if (await fileExists(destinationPath)) {
      if (await filesAreEqual(sourcePath, destinationPath)) {
        skippedFiles.push(file.path);
        continue;
      }

      conflicts.push(file.path);
      continue;
    }
  }

  if (conflicts.length > 0) {
    return {
      copiedFiles,
      skippedFiles,
      conflicts
    };
  }

  for (const file of files) {
    const sourcePath = resolve(projectPath, file.path);
    const destinationPath = resolve(targetPath, file.path);

    if (skippedFiles.includes(file.path)) {
      continue;
    }

    await mkdir(dirname(destinationPath), { recursive: true });
    await copyFile(sourcePath, destinationPath, constants.COPYFILE_EXCL);
    copiedFiles.push(file.path);
  }

  return {
    copiedFiles,
    skippedFiles,
    conflicts
  };
}

async function fileExists(path: string): Promise<boolean> {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
}

async function filesAreEqual(leftPath: string, rightPath: string): Promise<boolean> {
  try {
    const [left, right] = await Promise.all([readFile(leftPath), readFile(rightPath)]);
    return left.equals(right);
  } catch (error) {
    throw new WorkspacePathError(`Failed to compare export target file: ${error instanceof Error ? error.message : "Unknown error"}`);
  }
}
