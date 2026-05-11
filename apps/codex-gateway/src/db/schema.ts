import type Database from "better-sqlite3";

export function migrate(db: Database.Database): void {
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");

  db.exec(`
    CREATE TABLE IF NOT EXISTS tasks (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      discord_user_id TEXT NOT NULL,
      discord_channel_id TEXT NOT NULL,
      discord_message_id TEXT,
      mode TEXT NOT NULL,
      prompt TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS proposals (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      summary TEXT NOT NULL,
      patch_text TEXT NOT NULL,
      patch_truncated INTEGER NOT NULL,
      proposed_commands_json TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS approvals (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      proposal_id TEXT NOT NULL REFERENCES proposals(id) ON DELETE CASCADE,
      action TEXT NOT NULL,
      approved_by TEXT NOT NULL,
      approved_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS logs (
      id TEXT PRIMARY KEY,
      task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
      level TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS export_plans (
      id TEXT PRIMARY KEY,
      workspace_path TEXT NOT NULL,
      project_name TEXT NOT NULL,
      project_path TEXT NOT NULL,
      target_label TEXT NOT NULL,
      requested_by TEXT NOT NULL,
      status TEXT NOT NULL,
      total_files INTEGER NOT NULL,
      total_bytes INTEGER NOT NULL,
      max_entries INTEGER NOT NULL,
      truncated INTEGER NOT NULL,
      files_json TEXT NOT NULL,
      approved_by TEXT,
      approved_at TEXT,
      applied_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
    CREATE INDEX IF NOT EXISTS idx_proposals_task_id ON proposals(task_id);
    CREATE INDEX IF NOT EXISTS idx_approvals_task_id ON approvals(task_id);
    CREATE INDEX IF NOT EXISTS idx_logs_task_id ON logs(task_id);
    CREATE INDEX IF NOT EXISTS idx_export_plans_status ON export_plans(status);
  `);

  addColumnIfMissing(db, "tasks", "project_alias", "TEXT");
}

function addColumnIfMissing(db: Database.Database, tableName: string, columnName: string, columnDefinition: string): void {
  const rows = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{ name: string }>;
  if (rows.some((row) => row.name === columnName)) {
    return;
  }

  db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${columnDefinition}`);
}
