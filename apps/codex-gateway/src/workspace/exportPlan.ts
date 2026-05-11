import { readdir, stat } from "node:fs/promises";
import { relative, resolve } from "node:path";
import type { ExportPlanFile } from "@codex-app-server-bot/shared";

const EXCLUDED_EXPORT_ENTRY_NAMES = new Set([".git", ".env", "node_modules", "dist", "build", ".turbo", ".next"]);

export interface ExportPlan {
  totalFiles: number;
  totalBytes: number;
  maxEntries: number;
  truncated: boolean;
  files: ExportPlanFile[];
}

export async function createExportPlan(projectPath: string, maxEntries = 200): Promise<ExportPlan> {
  const builder = new ExportPlanBuilder(resolve(projectPath), maxEntries);
  await builder.readDirectory(resolve(projectPath));
  return builder.toPlan();
}

class ExportPlanBuilder {
  private totalFiles = 0;
  private totalBytes = 0;
  private truncated = false;
  private readonly files: ExportPlanFile[] = [];

  constructor(
    private readonly projectPath: string,
    private readonly maxEntries: number
  ) {}

  async readDirectory(directoryPath: string): Promise<void> {
    const dirents = await readdir(directoryPath, { withFileTypes: true });

    for (const dirent of dirents.sort(compareDirents)) {
      if (EXCLUDED_EXPORT_ENTRY_NAMES.has(dirent.name)) {
        continue;
      }

      const fullPath = resolve(directoryPath, dirent.name);
      if (dirent.isDirectory()) {
        await this.readDirectory(fullPath);
        continue;
      }

      if (!dirent.isFile()) {
        continue;
      }

      const stats = await stat(fullPath);
      this.totalFiles += 1;
      this.totalBytes += stats.size;

      if (this.files.length >= this.maxEntries) {
        this.truncated = true;
        continue;
      }

      this.files.push({
        path: relative(this.projectPath, fullPath).replaceAll("\\", "/"),
        sizeBytes: stats.size
      });
    }
  }

  toPlan(): ExportPlan {
    return {
      totalFiles: this.totalFiles,
      totalBytes: this.totalBytes,
      maxEntries: this.maxEntries,
      truncated: this.truncated,
      files: this.files
    };
  }
}

function compareDirents(left: import("node:fs").Dirent, right: import("node:fs").Dirent): number {
  if (left.isDirectory() !== right.isDirectory()) {
    return left.isDirectory() ? -1 : 1;
  }

  return left.name.localeCompare(right.name);
}
