import { constants } from "node:fs";
import { access, copyFile, mkdir, readFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import type { ExportApplyResult, ExportPlanFile, ExportTargetPreview } from "@codex-app-server-bot/shared";
import { assertPathInsideWorkspace, WorkspacePathError } from "./pathSafety.js";

interface ApplyExportPlanOptions {
  projectPath: string;
  targetPath: string;
  files: ExportPlanFile[];
}

export async function applyExportPlan({ projectPath, targetPath, files }: ApplyExportPlanOptions): Promise<ExportApplyResult> {
  const targetPreview = await inspectExportTarget({ projectPath, targetPath, files });

  if (targetPreview.conflictFiles.length > 0) {
    return {
      copiedFiles: [],
      skippedFiles: targetPreview.identicalFiles,
      conflicts: targetPreview.conflictFiles
    };
  }

  for (const file of files.filter((entry) => targetPreview.newFiles.includes(entry.path))) {
    const sourcePath = resolve(projectPath, file.path);
    const destinationPath = resolve(targetPath, file.path);

    await mkdir(dirname(destinationPath), { recursive: true });
    await copyFile(sourcePath, destinationPath, constants.COPYFILE_EXCL);
  }

  return {
    copiedFiles: targetPreview.newFiles,
    skippedFiles: targetPreview.identicalFiles,
    conflicts: []
  };
}

export async function inspectExportTarget({ projectPath, targetPath, files }: ApplyExportPlanOptions): Promise<ExportTargetPreview> {
  const newFiles: string[] = [];
  const identicalFiles: string[] = [];
  const conflictFiles: string[] = [];

  for (const file of files) {
    assertPathInsideWorkspace(projectPath, file.path);
    assertPathInsideWorkspace(targetPath, file.path);

    const sourcePath = resolve(projectPath, file.path);
    const destinationPath = resolve(targetPath, file.path);

    if (!(await fileExists(destinationPath))) {
      newFiles.push(file.path);
      continue;
    }

    if (await filesAreEqual(sourcePath, destinationPath)) {
      identicalFiles.push(file.path);
      continue;
    }

    conflictFiles.push(file.path);
  }

  return {
    newFiles,
    identicalFiles,
    conflictFiles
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
