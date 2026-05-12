import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, it } from "vitest";
import type Database from "better-sqlite3";
import { openDatabase } from "../src/db/database.js";
import { Repository } from "../src/db/repository.js";
import { buildServer } from "../src/http/server.js";

describe("export plan approvals", () => {
  const tempPaths: string[] = [];
  let db: Database.Database | undefined;

  afterEach(() => {
    db?.close();
    db = undefined;
    for (const path of tempPaths.splice(0)) {
      rmSync(path, { recursive: true, force: true });
    }
  });

  it("rejects approval for truncated export plans", async () => {
    const { repository } = createRepository();
    const exportPlan = repository.createExportPlan({
      workspacePath: "C:/workspace",
      projectName: "my-project",
      projectPath: "C:/workspace/my-project",
      targetLabel: "main",
      requestedBy: "user-1",
      totalFiles: 2,
      totalBytes: 2,
      maxEntries: 1,
      truncated: true,
      files: [{ path: "a.txt", sizeBytes: 1 }]
    });
    const server = buildServer({ repository });

    const response = await server.inject({
      method: "POST",
      url: `/workspace/export-plans/${exportPlan.exportPlanId}/approvals`,
      payload: {
        action: "approve_export",
        approvedBy: "user-1"
      }
    });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({
      error: {
        code: "EXPORT_PLAN_TRUNCATED"
      }
    });
  });

  it("rejects apply for truncated export plans even if already approved", async () => {
    const root = mkdtempSync(join(tmpdir(), "codex-export-approval-"));
    tempPaths.push(root);
    const projectPath = join(root, "project");
    const targetPath = join(root, "target");
    mkdirSync(projectPath);
    mkdirSync(targetPath);

    const { repository } = createRepository();
    const exportPlan = repository.createExportPlan({
      workspacePath: root,
      projectName: "project",
      projectPath,
      targetLabel: "main",
      requestedBy: "user-1",
      totalFiles: 2,
      totalBytes: 2,
      maxEntries: 1,
      truncated: true,
      files: [{ path: "a.txt", sizeBytes: 1 }]
    });
    repository.setExportPlanStatus(exportPlan.exportPlanId, "approved", "user-1");
    const server = buildServer({
      repository,
      exportTargets: {
        main: targetPath
      }
    });

    const response = await server.inject({
      method: "POST",
      url: `/workspace/export-plans/${exportPlan.exportPlanId}/apply`
    });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toMatchObject({
      error: {
        code: "EXPORT_PLAN_TRUNCATED"
      }
    });
  });

  function createRepository(): { repository: Repository } {
    db = openDatabase(":memory:");
    return { repository: new Repository(db) };
  }
});
