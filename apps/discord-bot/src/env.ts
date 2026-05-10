import { existsSync } from "node:fs";
import { dirname, join, parse } from "node:path";
import { config as loadDotenv } from "dotenv";

export function loadEnv(): void {
  const envPath = findUp(".env", process.cwd());
  if (envPath) {
    loadDotenv({ path: envPath });
  } else {
    loadDotenv();
  }
}

function findUp(fileName: string, startDir: string): string | undefined {
  let currentDir = startDir;
  const root = parse(startDir).root;

  while (true) {
    const candidate = join(currentDir, fileName);
    if (existsSync(candidate)) {
      return candidate;
    }

    if (currentDir === root) {
      return undefined;
    }

    currentDir = dirname(currentDir);
  }
}
