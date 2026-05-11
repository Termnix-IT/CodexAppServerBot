import type Database from "better-sqlite3";
import { randomUUID } from "node:crypto";
import type {
  Approval,
  ApprovalAction,
  CreateProposalRequest,
  ExportPlanFile,
  ExportPlanStatus,
  CreateTaskRequest,
  LogLevel,
  Proposal,
  ProposalStatus,
  Task,
  TaskLog,
  TaskStatus
} from "@codex-app-server-bot/shared";
import { redactSecrets } from "../security/redactSecrets.js";

interface TaskRow {
  id: string;
  workspace_id: string;
  discord_user_id: string;
  discord_channel_id: string;
  discord_message_id: string | null;
  project_alias: string | null;
  mode: Task["mode"];
  prompt: string;
  status: TaskStatus;
  created_at: string;
  updated_at: string;
}

interface ProposalRow {
  id: string;
  task_id: string;
  summary: string;
  patch_text: string;
  patch_truncated: 0 | 1;
  proposed_commands_json: string;
  status: ProposalStatus;
  created_at: string;
  updated_at: string;
}

interface ApprovalRow {
  id: string;
  task_id: string;
  proposal_id: string;
  action: ApprovalAction;
  approved_by: string;
  approved_at: string;
}

interface LogRow {
  id: string;
  task_id: string;
  level: LogLevel;
  message: string;
  created_at: string;
}

interface ExportPlanRow {
  id: string;
  workspace_path: string;
  project_name: string;
  project_path: string;
  target_label: string;
  requested_by: string;
  status: ExportPlanStatus;
  total_files: number;
  total_bytes: number;
  max_entries: number;
  truncated: 0 | 1;
  files_json: string;
  approved_by: string | null;
  approved_at: string | null;
  applied_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface StoredExportPlan {
  exportPlanId: string;
  workspacePath: string;
  projectName: string;
  projectPath: string;
  targetLabel: string;
  requestedBy: string;
  status: ExportPlanStatus;
  totalFiles: number;
  totalBytes: number;
  maxEntries: number;
  truncated: boolean;
  files: ExportPlanFile[];
  approvedBy?: string;
  approvedAt?: string;
  appliedAt?: string;
  createdAt: string;
  updatedAt: string;
}

interface CreateExportPlanInput {
  workspacePath: string;
  projectName: string;
  projectPath: string;
  targetLabel: string;
  requestedBy: string;
  totalFiles: number;
  totalBytes: number;
  maxEntries: number;
  truncated: boolean;
  files: ExportPlanFile[];
}

export class Repository {
  constructor(private readonly db: Database.Database) {}

  createTask(input: CreateTaskRequest): Task {
    const now = new Date().toISOString();
    const task: Task = {
      id: randomUUID(),
      workspaceId: input.workspaceId ?? "default",
      discordUserId: input.discordUserId,
      discordChannelId: input.discordChannelId,
      discordMessageId: input.discordMessageId,
      projectAlias: input.projectAlias,
      mode: input.mode,
      prompt: input.prompt,
      status: "queued",
      createdAt: now,
      updatedAt: now
    };

    this.db
      .prepare(
        `
        INSERT INTO tasks (
          id,
          workspace_id,
          discord_user_id,
          discord_channel_id,
          discord_message_id,
          project_alias,
          mode,
          prompt,
          status,
          created_at,
          updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      )
      .run(
        task.id,
        task.workspaceId,
        task.discordUserId,
        task.discordChannelId,
        task.discordMessageId ?? null,
        task.projectAlias ?? null,
        task.mode,
        task.prompt,
        task.status,
        task.createdAt,
        task.updatedAt
      );

    this.addLog(task.id, "info", `Task created in ${task.mode} mode.`);
    return task;
  }

  getTask(taskId: string): Task | undefined {
    const row = this.db.prepare("SELECT * FROM tasks WHERE id = ?").get(taskId) as TaskRow | undefined;
    return row ? mapTask(row) : undefined;
  }

  listProposals(taskId: string): Proposal[] {
    const rows = this.db
      .prepare("SELECT * FROM proposals WHERE task_id = ? ORDER BY created_at ASC")
      .all(taskId) as ProposalRow[];
    return rows.map(mapProposal);
  }

  getProposal(proposalId: string): Proposal | undefined {
    const row = this.db.prepare("SELECT * FROM proposals WHERE id = ?").get(proposalId) as ProposalRow | undefined;
    return row ? mapProposal(row) : undefined;
  }

  createProposal(taskId: string, input: CreateProposalRequest): Proposal {
    const task = this.getTask(taskId);
    if (!task) {
      throw new RepositoryError("TASK_NOT_FOUND", `Task not found: ${taskId}`);
    }

    const now = new Date().toISOString();
    const proposal: Proposal = {
      id: randomUUID(),
      taskId,
      summary: input.summary,
      patchText: input.patchText,
      patchTruncated: input.patchTruncated,
      proposedCommands: input.proposedCommands,
      status: "waiting_approval",
      createdAt: now,
      updatedAt: now
    };

    const transaction = this.db.transaction(() => {
      this.db
        .prepare(
          `
          INSERT INTO proposals (
            id,
            task_id,
            summary,
            patch_text,
            patch_truncated,
            proposed_commands_json,
            status,
            created_at,
            updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `
        )
        .run(
          proposal.id,
          proposal.taskId,
          proposal.summary,
          proposal.patchText,
          proposal.patchTruncated ? 1 : 0,
          JSON.stringify(proposal.proposedCommands),
          proposal.status,
          proposal.createdAt,
          proposal.updatedAt
        );
      this.updateTaskStatus(taskId, "waiting_approval");
      this.addLog(taskId, "info", `Proposal created: ${proposal.id}`);
    });

    transaction();
    return proposal;
  }

  setTaskStatus(taskId: string, status: TaskStatus): Task {
    const task = this.getTask(taskId);
    if (!task) {
      throw new RepositoryError("TASK_NOT_FOUND", `Task not found: ${taskId}`);
    }

    this.updateTaskStatus(taskId, status);
    this.addLog(taskId, "info", `Task status changed to ${status}.`);

    const updatedTask = this.getTask(taskId);
    if (!updatedTask) {
      throw new RepositoryError("TASK_NOT_FOUND", `Task not found after status update: ${taskId}`);
    }

    return updatedTask;
  }

  setProposalStatus(proposalId: string, status: ProposalStatus): Proposal {
    const proposal = this.getProposal(proposalId);
    if (!proposal) {
      throw new RepositoryError("PROPOSAL_NOT_FOUND", `Proposal not found: ${proposalId}`);
    }

    this.updateProposalStatus(proposalId, status);
    this.addLog(proposal.taskId, "info", `Proposal status changed to ${status}: ${proposalId}`);

    const updatedProposal = this.getProposal(proposalId);
    if (!updatedProposal) {
      throw new RepositoryError("PROPOSAL_NOT_FOUND", `Proposal not found after status update: ${proposalId}`);
    }

    return updatedProposal;
  }

  createApproval(taskId: string, proposalId: string, action: ApprovalAction, approvedBy: string): Approval {
    const task = this.getTask(taskId);
    if (!task) {
      throw new RepositoryError("TASK_NOT_FOUND", `Task not found: ${taskId}`);
    }

    const proposal = this.getProposal(proposalId);
    if (!proposal || proposal.taskId !== taskId) {
      throw new RepositoryError("PROPOSAL_NOT_FOUND", `Proposal not found for task: ${proposalId}`);
    }

    if (approvedBy !== task.discordUserId) {
      throw new RepositoryError("APPROVER_MISMATCH", "Only the original requester can approve this proposal.");
    }

    if (task.status !== "waiting_approval" || proposal.status !== "waiting_approval") {
      throw new RepositoryError("APPROVAL_NOT_WAITING", "Only waiting approval proposals can be approved, rejected, or revised.");
    }

    if (isPatchApprovalAction(action) && !proposal.patchText.trim()) {
      throw new RepositoryError("EMPTY_PATCH_APPROVAL", "Cannot approve a proposal that does not include patch text.");
    }

    const now = new Date().toISOString();
    const approval: Approval = {
      id: randomUUID(),
      taskId,
      proposalId,
      action,
      approvedBy,
      approvedAt: now
    };

    const { nextTaskStatus, nextProposalStatus } = getApprovalStatusTransition(action);

    const transaction = this.db.transaction(() => {
      this.db
        .prepare(
          `
          INSERT INTO approvals (
            id,
            task_id,
            proposal_id,
            action,
            approved_by,
            approved_at
          ) VALUES (?, ?, ?, ?, ?, ?)
        `
        )
        .run(approval.id, approval.taskId, approval.proposalId, approval.action, approval.approvedBy, approval.approvedAt);

      this.updateProposalStatus(proposalId, nextProposalStatus);
      this.updateTaskStatus(taskId, nextTaskStatus);
      this.addLog(taskId, "info", `Approval recorded: ${action}`);
    });

    transaction();
    return approval;
  }

  listLogs(taskId: string): TaskLog[] {
    const rows = this.db
      .prepare("SELECT * FROM logs WHERE task_id = ? ORDER BY created_at ASC")
      .all(taskId) as LogRow[];
    return rows.map(mapLog);
  }

  addLog(taskId: string, level: LogLevel, message: string): TaskLog {
    const log: TaskLog = {
      id: randomUUID(),
      taskId,
      level,
      message: redactSecrets(message),
      createdAt: new Date().toISOString()
    };

    this.db
      .prepare("INSERT INTO logs (id, task_id, level, message, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(log.id, log.taskId, log.level, log.message, log.createdAt);
    return log;
  }

  createExportPlan(input: CreateExportPlanInput): StoredExportPlan {
    const now = new Date().toISOString();
    const exportPlan: StoredExportPlan = {
      exportPlanId: randomUUID(),
      workspacePath: input.workspacePath,
      projectName: input.projectName,
      projectPath: input.projectPath,
      targetLabel: input.targetLabel,
      requestedBy: input.requestedBy,
      status: "waiting_approval",
      totalFiles: input.totalFiles,
      totalBytes: input.totalBytes,
      maxEntries: input.maxEntries,
      truncated: input.truncated,
      files: input.files,
      createdAt: now,
      updatedAt: now
    };

    this.db
      .prepare(
        `
        INSERT INTO export_plans (
          id,
          workspace_path,
          project_name,
          project_path,
          target_label,
          requested_by,
          status,
          total_files,
          total_bytes,
          max_entries,
          truncated,
          files_json,
          created_at,
          updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `
      )
      .run(
        exportPlan.exportPlanId,
        exportPlan.workspacePath,
        exportPlan.projectName,
        exportPlan.projectPath,
        exportPlan.targetLabel,
        exportPlan.requestedBy,
        exportPlan.status,
        exportPlan.totalFiles,
        exportPlan.totalBytes,
        exportPlan.maxEntries,
        exportPlan.truncated ? 1 : 0,
        JSON.stringify(exportPlan.files),
        exportPlan.createdAt,
        exportPlan.updatedAt
      );

    return exportPlan;
  }

  getExportPlan(exportPlanId: string): StoredExportPlan | undefined {
    const row = this.db.prepare("SELECT * FROM export_plans WHERE id = ?").get(exportPlanId) as ExportPlanRow | undefined;
    return row ? mapExportPlan(row) : undefined;
  }

  setExportPlanStatus(exportPlanId: string, status: ExportPlanStatus, actor?: string): StoredExportPlan {
    const exportPlan = this.getExportPlan(exportPlanId);
    if (!exportPlan) {
      throw new RepositoryError("EXPORT_PLAN_NOT_FOUND", `Export plan not found: ${exportPlanId}`);
    }

    const now = new Date().toISOString();
    this.db
      .prepare(
        `
        UPDATE export_plans
        SET status = ?,
            approved_by = COALESCE(?, approved_by),
            approved_at = CASE WHEN ? = 'approved' THEN ? ELSE approved_at END,
            applied_at = CASE WHEN ? = 'applied' THEN ? ELSE applied_at END,
            updated_at = ?
        WHERE id = ?
      `
      )
      .run(status, actor ?? null, status, now, status, now, now, exportPlanId);

    const updatedExportPlan = this.getExportPlan(exportPlanId);
    if (!updatedExportPlan) {
      throw new RepositoryError("EXPORT_PLAN_NOT_FOUND", `Export plan not found after status update: ${exportPlanId}`);
    }

    return updatedExportPlan;
  }

  private updateTaskStatus(taskId: string, status: TaskStatus): void {
    this.db
      .prepare("UPDATE tasks SET status = ?, updated_at = ? WHERE id = ?")
      .run(status, new Date().toISOString(), taskId);
  }

  private updateProposalStatus(proposalId: string, status: ProposalStatus): void {
    this.db
      .prepare("UPDATE proposals SET status = ?, updated_at = ? WHERE id = ?")
      .run(status, new Date().toISOString(), proposalId);
  }
}

function getApprovalStatusTransition(action: ApprovalAction): {
  nextTaskStatus: TaskStatus;
  nextProposalStatus: ProposalStatus;
} {
  switch (action) {
    case "approve_patch":
    case "approve_patch_and_test":
    case "approve_implementation":
      return {
        nextTaskStatus: "approved",
        nextProposalStatus: "approved"
      };
    case "reject":
      return {
        nextTaskStatus: "rejected",
        nextProposalStatus: "rejected"
      };
    case "revise":
      return {
        nextTaskStatus: "running",
        nextProposalStatus: "rejected"
      };
  }
}

function isPatchApprovalAction(action: ApprovalAction): boolean {
  return action === "approve_patch" || action === "approve_patch_and_test";
}

export class RepositoryError extends Error {
  constructor(
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

function mapTask(row: TaskRow): Task {
  return {
    id: row.id,
    workspaceId: row.workspace_id,
    discordUserId: row.discord_user_id,
    discordChannelId: row.discord_channel_id,
    discordMessageId: row.discord_message_id ?? undefined,
    projectAlias: row.project_alias ?? undefined,
    mode: row.mode,
    prompt: row.prompt,
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapProposal(row: ProposalRow): Proposal {
  return {
    id: row.id,
    taskId: row.task_id,
    summary: row.summary,
    patchText: row.patch_text,
    patchTruncated: Boolean(row.patch_truncated),
    proposedCommands: JSON.parse(row.proposed_commands_json) as Proposal["proposedCommands"],
    status: row.status,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };
}

function mapLog(row: LogRow): TaskLog {
  return {
    id: row.id,
    taskId: row.task_id,
    level: row.level,
    message: row.message,
    createdAt: row.created_at
  };
}

function mapExportPlan(row: ExportPlanRow): StoredExportPlan {
  const exportPlan: StoredExportPlan = {
    exportPlanId: row.id,
    workspacePath: row.workspace_path,
    projectName: row.project_name,
    projectPath: row.project_path,
    targetLabel: row.target_label,
    requestedBy: row.requested_by,
    status: row.status,
    totalFiles: row.total_files,
    totalBytes: row.total_bytes,
    maxEntries: row.max_entries,
    truncated: Boolean(row.truncated),
    files: JSON.parse(row.files_json) as ExportPlanFile[],
    createdAt: row.created_at,
    updatedAt: row.updated_at
  };

  if (row.approved_by) {
    exportPlan.approvedBy = row.approved_by;
  }
  if (row.approved_at) {
    exportPlan.approvedAt = row.approved_at;
  }
  if (row.applied_at) {
    exportPlan.appliedAt = row.applied_at;
  }

  return exportPlan;
}
