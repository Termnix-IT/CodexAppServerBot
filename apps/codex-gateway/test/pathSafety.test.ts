import { describe, expect, it } from "vitest";
import { validatePatchPaths, WorkspacePathError } from "../src/workspace/pathSafety.js";

describe("validatePatchPaths", () => {
  const workspacePath = "C:/workspace/project";

  it("allows patch paths inside the workspace", () => {
    expect(() =>
      validatePatchPaths(
        workspacePath,
        [
          "diff --git a/src/index.ts b/src/index.ts",
          "--- a/src/index.ts",
          "+++ b/src/index.ts",
          "@@ -1 +1 @@",
          "-old",
          "+new"
        ].join("\n")
      )
    ).not.toThrow();
  });

  it("rejects parent traversal patch paths", () => {
    expect(() =>
      validatePatchPaths(
        workspacePath,
        [
          "diff --git a/../outside.txt b/../outside.txt",
          "--- a/../outside.txt",
          "+++ b/../outside.txt",
          "@@ -1 +1 @@",
          "-old",
          "+new"
        ].join("\n")
      )
    ).toThrow(WorkspacePathError);
  });

  it("rejects absolute patch paths", () => {
    expect(() =>
      validatePatchPaths(
        workspacePath,
        [
          "diff --git a/src/index.ts b/src/index.ts",
          "--- /tmp/outside.txt",
          "+++ b/src/index.ts",
          "@@ -1 +1 @@",
          "-old",
          "+new"
        ].join("\n")
      )
    ).toThrow(WorkspacePathError);
  });
});
