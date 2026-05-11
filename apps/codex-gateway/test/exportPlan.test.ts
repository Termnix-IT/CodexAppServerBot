import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, it } from "vitest";
import { createExportPlan } from "../src/workspace/exportPlan.js";

describe("createExportPlan", () => {
  const tempPaths: string[] = [];

  afterEach(() => {
    for (const path of tempPaths.splice(0)) {
      rmSync(path, { recursive: true, force: true });
    }
  });

  it("lists project files with sizes and excludes generated folders", async () => {
    const projectPath = createTempProject();
    mkdirSync(join(projectPath, "src"));
    mkdirSync(join(projectPath, "node_modules"));
    writeFileSync(join(projectPath, "src", "index.ts"), "hello");
    writeFileSync(join(projectPath, "README.md"), "readme");
    writeFileSync(join(projectPath, "node_modules", "ignored.js"), "ignored");

    const plan = await createExportPlan(projectPath);

    expect(plan.totalFiles).toBe(2);
    expect(plan.totalBytes).toBe(11);
    expect(plan.truncated).toBe(false);
    expect(plan.files.map((file) => file.path)).toEqual(["src/index.ts", "README.md"]);
  });

  it("marks the plan truncated when file entries exceed the max", async () => {
    const projectPath = createTempProject();
    writeFileSync(join(projectPath, "a.txt"), "a");
    writeFileSync(join(projectPath, "b.txt"), "b");

    const plan = await createExportPlan(projectPath, 1);

    expect(plan.totalFiles).toBe(2);
    expect(plan.files).toHaveLength(1);
    expect(plan.truncated).toBe(true);
  });

  function createTempProject(): string {
    const root = mkdtempSync(join(tmpdir(), "codex-export-"));
    tempPaths.push(root);
    return root;
  }
});
