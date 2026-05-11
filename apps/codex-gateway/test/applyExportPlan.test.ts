import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, it } from "vitest";
import { applyExportPlan, inspectExportTarget } from "../src/workspace/applyExportPlan.js";

describe("applyExportPlan", () => {
  const tempPaths: string[] = [];

  afterEach(() => {
    for (const path of tempPaths.splice(0)) {
      rmSync(path, { recursive: true, force: true });
    }
  });

  it("copies new files and creates target directories", async () => {
    const { projectPath, targetPath } = createProjectAndTarget();
    mkdirSync(join(projectPath, "src"));
    writeFileSync(join(projectPath, "src", "index.ts"), "hello");

    const result = await applyExportPlan({
      projectPath,
      targetPath,
      files: [{ path: "src/index.ts", sizeBytes: 5 }]
    });

    expect(result.conflicts).toEqual([]);
    expect(result.copiedFiles).toEqual(["src/index.ts"]);
    expect(readFileSync(join(targetPath, "src", "index.ts"), "utf8")).toBe("hello");
  });

  it("skips identical target files", async () => {
    const { projectPath, targetPath } = createProjectAndTarget();
    writeFileSync(join(projectPath, "README.md"), "same");
    writeFileSync(join(targetPath, "README.md"), "same");

    const result = await applyExportPlan({
      projectPath,
      targetPath,
      files: [{ path: "README.md", sizeBytes: 4 }]
    });

    expect(result.copiedFiles).toEqual([]);
    expect(result.skippedFiles).toEqual(["README.md"]);
    expect(result.conflicts).toEqual([]);
  });

  it("reports conflicts and does not copy when target differs", async () => {
    const { projectPath, targetPath } = createProjectAndTarget();
    writeFileSync(join(projectPath, "README.md"), "source");
    writeFileSync(join(targetPath, "README.md"), "target");
    writeFileSync(join(projectPath, "new.txt"), "new");

    const result = await applyExportPlan({
      projectPath,
      targetPath,
      files: [
        { path: "README.md", sizeBytes: 6 },
        { path: "new.txt", sizeBytes: 3 }
      ]
    });

    expect(result.conflicts).toEqual(["README.md"]);
    expect(result.copiedFiles).toEqual([]);
    expect(readFileSync(join(targetPath, "README.md"), "utf8")).toBe("target");
    expect(() => readFileSync(join(targetPath, "new.txt"), "utf8")).toThrow();
  });

  it("previews new, identical, and conflicting target files", async () => {
    const { projectPath, targetPath } = createProjectAndTarget();
    writeFileSync(join(projectPath, "same.txt"), "same");
    writeFileSync(join(targetPath, "same.txt"), "same");
    writeFileSync(join(projectPath, "conflict.txt"), "source");
    writeFileSync(join(targetPath, "conflict.txt"), "target");
    writeFileSync(join(projectPath, "new.txt"), "new");

    const result = await inspectExportTarget({
      projectPath,
      targetPath,
      files: [
        { path: "same.txt", sizeBytes: 4 },
        { path: "conflict.txt", sizeBytes: 6 },
        { path: "new.txt", sizeBytes: 3 }
      ]
    });

    expect(result).toEqual({
      newFiles: ["new.txt"],
      identicalFiles: ["same.txt"],
      conflictFiles: ["conflict.txt"]
    });
  });

  function createProjectAndTarget(): { projectPath: string; targetPath: string } {
    const root = mkdtempSync(join(tmpdir(), "codex-export-apply-"));
    tempPaths.push(root);
    const projectPath = join(root, "project");
    const targetPath = join(root, "target");
    mkdirSync(projectPath);
    mkdirSync(targetPath);
    return { projectPath, targetPath };
  }
});
