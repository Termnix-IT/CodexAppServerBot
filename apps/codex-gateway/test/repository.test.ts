import { afterEach, describe, expect, it } from "vitest";
import type Database from "better-sqlite3";
import { openDatabase } from "../src/db/database.js";
import { Repository, RepositoryError } from "../src/db/repository.js";

describe("Repository approvals", () => {
  let db: Database.Database | undefined;

  afterEach(() => {
    db?.close();
    db = undefined;
  });

  it("rejects approval when the task or proposal is no longer waiting", () => {
    const repository = createRepository();
    const task = repository.createTask({
      workspaceId: "default",
      discordUserId: "user-1",
      discordChannelId: "channel-1",
      mode: "propose",
      prompt: "Update README"
    });
    const proposal = repository.createProposal(task.id, {
      summary: "Update README",
      patchText: "diff --git a/README.md b/README.md\n--- a/README.md\n+++ b/README.md\n@@ -1 +1 @@\n-old\n+new\n",
      patchTruncated: false,
      proposedCommands: []
    });

    repository.createApproval(task.id, proposal.id, "approve_patch", "user-1");

    expect(() => repository.createApproval(task.id, proposal.id, "approve_patch", "user-1")).toThrow(RepositoryError);
    expect(() => repository.createApproval(task.id, proposal.id, "approve_patch", "user-1")).toThrow(
      "Only waiting approval proposals can be approved, rejected, or revised."
    );
  });

  it("allows reject for no-patch proposals but rejects patch approval", () => {
    const repository = createRepository();
    const task = repository.createTask({
      workspaceId: "default",
      discordUserId: "user-1",
      discordChannelId: "channel-1",
      mode: "propose",
      prompt: "Explain why no change is needed"
    });
    const proposal = repository.createProposal(task.id, {
      summary: "No change needed",
      patchText: "",
      patchTruncated: false,
      proposedCommands: []
    });

    expect(() => repository.createApproval(task.id, proposal.id, "approve_patch", "user-1")).toThrow(
      "Cannot approve a proposal that does not include patch text."
    );

    const rejectTask = repository.createTask({
      workspaceId: "default",
      discordUserId: "user-1",
      discordChannelId: "channel-1",
      mode: "propose",
      prompt: "Another no-op"
    });
    const rejectProposal = repository.createProposal(rejectTask.id, {
      summary: "No change needed",
      patchText: "",
      patchTruncated: false,
      proposedCommands: []
    });

    const approval = repository.createApproval(rejectTask.id, rejectProposal.id, "reject", "user-1");
    expect(approval.action).toBe("reject");
    expect(repository.getTask(rejectTask.id)?.status).toBe("rejected");
  });

  it("allows implementation approval for no-patch proposals", () => {
    const repository = createRepository();
    const task = repository.createTask({
      workspaceId: "default",
      discordUserId: "user-1",
      discordChannelId: "channel-1",
      mode: "propose",
      prompt: "Implement the requested change directly"
    });
    const proposal = repository.createProposal(task.id, {
      summary: "Ready to implement",
      patchText: "",
      patchTruncated: false,
      proposedCommands: []
    });

    const approval = repository.createApproval(task.id, proposal.id, "approve_implementation", "user-1");

    expect(approval.action).toBe("approve_implementation");
    expect(repository.getTask(task.id)?.status).toBe("approved");
    expect(repository.getProposal(proposal.id)?.status).toBe("approved");
  });

  it("redacts secrets before storing task logs", () => {
    const repository = createRepository();
    const task = repository.createTask({
      workspaceId: "default",
      discordUserId: "user-1",
      discordChannelId: "channel-1",
      mode: "ask",
      prompt: "Check logs"
    });

    repository.addLog(task.id, "info", "OPENAI_API_KEY=sk-1234567890abcdef");

    const logs = repository.listLogs(task.id);
    expect(logs.at(-1)?.message).toBe("OPENAI_API_KEY=[REDACTED]");
  });

  it("stores an optional project alias on tasks", () => {
    const repository = createRepository();
    const task = repository.createTask({
      workspaceId: "default",
      discordUserId: "user-1",
      discordChannelId: "channel-1",
      mode: "propose",
      prompt: "Update project",
      projectAlias: "my-project"
    });

    expect(repository.getTask(task.id)?.projectAlias).toBe("my-project");
  });

  it("stores export plans and updates export status", () => {
    const repository = createRepository();
    const exportPlan = repository.createExportPlan({
      workspacePath: "C:/workspace",
      projectName: "my-project",
      projectPath: "C:/workspace/my-project",
      targetLabel: "main",
      requestedBy: "user-1",
      totalFiles: 1,
      totalBytes: 5,
      maxEntries: 200,
      truncated: false,
      files: [{ path: "README.md", sizeBytes: 5 }]
    });

    expect(repository.getExportPlan(exportPlan.exportPlanId)?.status).toBe("waiting_approval");

    const approved = repository.setExportPlanStatus(exportPlan.exportPlanId, "approved", "user-1");
    expect(approved.status).toBe("approved");
    expect(approved.approvedBy).toBe("user-1");
    expect(approved.approvedAt).toBeDefined();

    const applied = repository.setExportPlanStatus(exportPlan.exportPlanId, "applied");
    expect(applied.status).toBe("applied");
    expect(applied.appliedAt).toBeDefined();
  });

  function createRepository(): Repository {
    db = openDatabase(":memory:");
    return new Repository(db);
  }
});
