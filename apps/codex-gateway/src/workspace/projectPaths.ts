import { stat } from "node:fs/promises";
import { resolve } from "node:path";
import { WorkspaceProjectNameSchema, type Task, type WorkspaceProjectName } from "@codex-app-server-bot/shared";
import { assertPathInsideWorkspace, WorkspacePathError } from "./pathSafety.js";

export async function resolveTaskWorkspacePath(workspaceRootPath: string, task: Task): Promise<string> {
  const workspaceRoot = resolve(workspaceRootPath);
  if (!task.projectAlias) {
    return workspaceRoot;
  }

  return resolveWorkspaceProjectPath(workspaceRoot, task.projectAlias);
}

export async function resolveWorkspaceProjectPath(workspaceRootPath: string, projectName: WorkspaceProjectName): Promise<string> {
  const workspaceRoot = resolve(workspaceRootPath);
  const projectAlias = WorkspaceProjectNameSchema.parse(projectName);
  const projectPath = resolve(workspaceRoot, projectAlias);
  assertPathInsideWorkspace(workspaceRoot, projectAlias);
  const stats = await stat(projectPath).catch(() => undefined);
  if (!stats) {
    throw new WorkspacePathError(`Workspace project does not exist: ${projectAlias}`);
  }

  if (!stats.isDirectory()) {
    throw new WorkspacePathError(`Workspace project must be a directory: ${projectAlias}`);
  }

  return projectPath;
}
