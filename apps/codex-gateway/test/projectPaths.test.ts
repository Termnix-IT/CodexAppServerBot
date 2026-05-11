import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, it } from "vitest";
import type { Task } from "@codex-app-server-bot/shared";
import { resolveTaskWorkspacePath } from "../src/workspace/projectPaths.js";
import { WorkspacePathError } from "../src/workspace/pathSafety.js";

describe("resolveTaskWorkspacePath", () => {
  const tempPaths: string[] = [];

  afterEach(() => {
    for (const path of tempPaths.splice(0)) {
      rmSync(path, { recursive: true, force: true });
    }
  });

  it("uses the workspace root when projectAlias is omitted", async () => {
    const root = createTempWorkspace();

    await expect(resolveTaskWorkspacePath(root, createTask())).resolves.toBe(root);
  });

  it("resolves an existing project directory under the workspace root", async () => {
    const root = createTempWorkspace();
    const projectPath = join(root, "my-project");
    mkdirSync(projectPath);

    await expect(resolveTaskWorkspacePath(root, createTask("my-project"))).resolves.toBe(projectPath);
  });

  it("rejects missing projects", async () => {
    const root = createTempWorkspace();

    await expect(resolveTaskWorkspacePath(root, createTask("missing-project"))).rejects.toThrow(WorkspacePathError);
  });

  it("rejects project aliases that resolve to files", async () => {
    const root = createTempWorkspace();
    writeFileSync(join(root, "not-directory"), "");

    await expect(resolveTaskWorkspacePath(root, createTask("not-directory"))).rejects.toThrow(WorkspacePathError);
  });

  function createTempWorkspace(): string {
    const root = mkdtempSync(join(tmpdir(), "codex-workspace-"));
    tempPaths.push(root);
    return root;
  }

  function createTask(projectAlias?: string): Task {
    return {
      id: "task-1",
      workspaceId: "default",
      discordUserId: "user-1",
      discordChannelId: "channel-1",
      mode: "propose",
      prompt: "Update project",
      status: "queued",
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      ...(projectAlias ? { projectAlias } : {})
    };
  }
});
