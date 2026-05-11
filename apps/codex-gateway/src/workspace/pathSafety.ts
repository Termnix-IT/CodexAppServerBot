import { isAbsolute, relative, resolve } from "node:path";

export class WorkspacePathError extends Error {
  constructor(message: string) {
    super(message);
  }
}

export function assertPathInsideWorkspace(workspacePath: string, candidatePath: string): void {
  const resolvedWorkspacePath = resolve(workspacePath);
  const resolvedCandidatePath = resolve(resolvedWorkspacePath, candidatePath);
  const relativePath = relative(resolvedWorkspacePath, resolvedCandidatePath);

  if (
    relativePath === "" ||
    relativePath.startsWith("..") ||
    isAbsolute(relativePath)
  ) {
    throw new WorkspacePathError(`Path must stay inside the configured workspace: ${candidatePath}`);
  }
}

export function validatePatchPaths(workspacePath: string, patchText: string): void {
  for (const path of extractPatchPaths(patchText)) {
    if (path === "/dev/null") {
      continue;
    }

    if (isAbsolute(path)) {
      throw new WorkspacePathError(`Patch path must be relative: ${path}`);
    }

    assertPathInsideWorkspace(workspacePath, stripGitPrefix(path));
  }
}

function extractPatchPaths(patchText: string): string[] {
  const paths: string[] = [];

  for (const line of patchText.split(/\r?\n/)) {
    if (line.startsWith("--- ") || line.startsWith("+++ ")) {
      const path = parsePatchPath(line.slice(4));
      if (path) {
        paths.push(path);
      }
      continue;
    }

    if (line.startsWith("diff --git ")) {
      const parts = tokenizePatchPathArgs(line.slice("diff --git ".length));
      for (const part of parts.slice(0, 2)) {
        const path = parsePatchPath(part);
        if (path) {
          paths.push(path);
        }
      }
    }
  }

  return paths;
}

function parsePatchPath(value: string): string | undefined {
  const trimmed = value.trim();
  const closingQuoteIndex = trimmed.startsWith("\"") ? trimmed.indexOf("\"", 1) : -1;
  const path = closingQuoteIndex > 0 ? trimmed.slice(1, closingQuoteIndex) : trimmed.split(/\s+/)[0];
  if (!path) {
    return undefined;
  }

  return path;
}

function tokenizePatchPathArgs(value: string): string[] {
  const paths: string[] = [];
  const pattern = /"([^"]+)"|(\S+)/g;

  for (const match of value.matchAll(pattern)) {
    paths.push(match[1] ?? match[2] ?? "");
  }

  return paths.filter(Boolean);
}

function stripGitPrefix(path: string): string {
  if (path.startsWith("a/") || path.startsWith("b/")) {
    return path.slice(2);
  }

  return path;
}
