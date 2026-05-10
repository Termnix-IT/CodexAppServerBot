import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { migrate } from "./schema.js";

export function openDatabase(databasePath: string): Database.Database {
  if (databasePath === ":memory:") {
    const db = new Database(databasePath);
    migrate(db);
    return db;
  }

  const resolvedPath = resolve(databasePath);
  mkdirSync(dirname(resolvedPath), { recursive: true });

  const db = new Database(resolvedPath);
  migrate(db);
  return db;
}
