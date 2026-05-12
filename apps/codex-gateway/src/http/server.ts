import {
  CreateApprovalRequestSchema,
  CreateExportApprovalRequestSchema,
  CreateExportPlanRequestSchema,
  CreateProposalRequestSchema,
  ReviseProposalRequestSchema,
  CreateTaskRequestSchema,
  CreateWorkspaceProjectRequestSchema
} from "@codex-app-server-bot/shared";
import Fastify, { type FastifyReply } from "fastify";
import { mkdir, readdir } from "node:fs/promises";
import type { Dirent } from "node:fs";
import { relative, resolve } from "node:path";
import type { CodexTransport } from "../codex/transport.js";
import type { CodexAnswerService } from "../codex/answerService.js";
import type { CodexImplementationService } from "../codex/implementationService.js";
import type { CodexProposalService } from "../codex/proposalService.js";
import { runProposedCommands } from "../commands/runCommands.js";
import type { Repository } from "../db/repository.js";
import { applyPatch } from "../patch/applyPatch.js";
import { redactSecrets } from "../security/redactSecrets.js";
import { applyExportPlan, inspectExportTarget } from "../workspace/applyExportPlan.js";
import { createExportPlan } from "../workspace/exportPlan.js";
import { getWorkspaceDiff } from "../workspace/gitDiff.js";
import { resolveTaskWorkspacePath, resolveWorkspaceProjectPath } from "../workspace/projectPaths.js";
import { sendError } from "./errors.js";

interface ServerOptions {
  repository: Repository;
  codexTransport?: CodexTransport;
  answerService?: CodexAnswerService;
  implementationService?: CodexImplementationService;
  proposalService?: CodexProposalService;
  workspacePath?: string;
  commandAllowlist?: string[];
  commandTimeoutMs?: number;
  exportTargets?: Record<string, string>;
}

export function buildServer({
  repository,
  codexTransport,
  answerService,
  implementationService,
  proposalService,
  workspacePath,
  commandAllowlist = [],
  commandTimeoutMs = 120000,
  exportTargets = {}
}: ServerOptions) {
  const server = Fastify({
    logger: true
  });

  server.get("/health", async () => ({
    ok: true
  }));

  server.get("/codex/health", async (_request, reply) => {
    if (!codexTransport) {
      return reply.status(503).send({
        ok: false,
        error: {
          code: "CODEX_TRANSPORT_DISABLED",
          message: "Codex transport is not configured."
        }
      });
    }

    try {
      const initialize = await codexTransport.initialize();
      return reply.send({
        ok: true,
        initialize
      });
    } catch (error) {
      return sendError(reply, error);
    }
  });

  server.get<{ Querystring: { depth?: string; max_entries?: string } }>("/workspace/tree", async (request, reply) => {
    if (!workspacePath) {
      return reply.status(503).send({
        error: {
          code: "WORKSPACE_NOT_CONFIGURED",
          message: "Workspace path is not configured."
        }
      });
    }

    try {
      const maxDepth = clampInteger(Number(request.query.depth ?? "2"), 0, 4, 2);
      const maxEntries = clampInteger(Number(request.query.max_entries ?? "120"), 1, 300, 120);
      const resolvedWorkspacePath = resolve(workspacePath);
      const builder = new WorkspaceTreeBuilder(resolvedWorkspacePath, maxDepth, maxEntries);
      const entries = await builder.readDirectory(resolvedWorkspacePath, 0);

      return reply.send({
        workspacePath: resolvedWorkspacePath,
        maxDepth,
        maxEntries,
        truncated: builder.truncated,
        entries
      });
    } catch (error) {
      return sendWorkspaceFsError(reply, error, workspacePath);
    }
  });

  server.post("/workspace/projects", async (request, reply) => {
    if (!workspacePath) {
      return reply.status(503).send({
        error: {
          code: "WORKSPACE_NOT_CONFIGURED",
          message: "Workspace path is not configured."
        }
      });
    }

    try {
      const body = CreateWorkspaceProjectRequestSchema.parse(request.body);
      const resolvedWorkspacePath = resolve(workspacePath);
      const projectPath = resolve(resolvedWorkspacePath, body.name);
      const relativePath = relative(resolvedWorkspacePath, projectPath).replaceAll("\\", "/");

      if (relativePath.startsWith("..") || relativePath === "" || relativePath.includes("/../")) {
        return reply.status(400).send({
          error: {
            code: "INVALID_WORKSPACE_PROJECT_PATH",
            message: "Project path must stay inside the configured workspace."
          }
        });
      }

      await mkdir(projectPath, { recursive: false });
      return reply.status(201).send({
        workspacePath: resolvedWorkspacePath,
        projectName: body.name,
        projectPath,
        relativePath
      });
    } catch (error) {
      if (isNodeError(error) && error.code === "EEXIST") {
        return reply.status(409).send({
          error: {
            code: "WORKSPACE_PROJECT_ALREADY_EXISTS",
            message: "Workspace project already exists."
          }
        });
      }

      return sendWorkspaceFsError(reply, error, workspacePath);
    }
  });

  server.post("/workspace/export-plan", async (request, reply) => {
    if (!workspacePath) {
      return reply.status(503).send({
        error: {
          code: "WORKSPACE_NOT_CONFIGURED",
          message: "Workspace path is not configured."
        }
      });
    }

    try {
      const body = CreateExportPlanRequestSchema.parse(request.body);
      if (!request.headers["x-discord-user-id"] || typeof request.headers["x-discord-user-id"] !== "string") {
        return reply.status(400).send({
          error: {
            code: "DISCORD_USER_REQUIRED",
            message: "x-discord-user-id header is required."
          }
        });
      }

      const targetPath = exportTargets[body.target];
      if (!targetPath) {
        return reply.status(400).send({
          error: {
            code: "EXPORT_TARGET_NOT_CONFIGURED",
            message: `Export target is not configured: ${body.target}`
          }
        });
      }

      const resolvedWorkspacePath = resolve(workspacePath);
      const projectPath = await resolveWorkspaceProjectPath(resolvedWorkspacePath, body.project);
      const plan = await createExportPlan(projectPath);
      const targetPreview = await inspectExportTarget({
        projectPath,
        targetPath,
        files: plan.files
      });
      const exportPlan = repository.createExportPlan({
        workspacePath: resolvedWorkspacePath,
        projectName: body.project,
        projectPath,
        targetLabel: body.target,
        requestedBy: request.headers["x-discord-user-id"],
        ...plan
      });

      return reply.status(201).send({
        ...exportPlan,
        targetPreview
      });
    } catch (error) {
      return sendWorkspaceFsError(reply, error, workspacePath);
    }
  });

  server.post<{ Params: { exportPlanId: string } }>("/workspace/export-plans/:exportPlanId/approvals", async (request, reply) => {
    try {
      const body = CreateExportApprovalRequestSchema.parse(request.body);
      const exportPlan = repository.getExportPlan(request.params.exportPlanId);
      if (!exportPlan) {
        return reply.status(404).send({
          error: {
            code: "EXPORT_PLAN_NOT_FOUND",
            message: `Export plan not found: ${request.params.exportPlanId}`
          }
        });
      }

      if (body.approvedBy !== exportPlan.requestedBy) {
        return reply.status(409).send({
          error: {
            code: "EXPORT_APPROVER_MISMATCH",
            message: "Only the original requester can approve this export plan."
          }
        });
      }

      if (exportPlan.status !== "waiting_approval") {
        return reply.status(409).send({
          error: {
            code: "EXPORT_PLAN_NOT_WAITING",
            message: "Only waiting approval export plans can be approved or rejected."
          }
        });
      }

      if (body.action === "approve_export" && exportPlan.truncated) {
        return reply.status(409).send({
          error: {
            code: "EXPORT_PLAN_TRUNCATED",
            message: "Truncated export plans cannot be approved because their stored file list is incomplete."
          }
        });
      }

      const status = body.action === "approve_export" ? "approved" : "rejected";
      const updatedExportPlan = repository.setExportPlanStatus(exportPlan.exportPlanId, status, body.approvedBy);
      return reply.status(201).send({ exportPlan: updatedExportPlan });
    } catch (error) {
      return sendError(reply, error);
    }
  });

  server.post<{ Params: { exportPlanId: string } }>("/workspace/export-plans/:exportPlanId/apply", async (request, reply) => {
    try {
      const exportPlan = repository.getExportPlan(request.params.exportPlanId);
      if (!exportPlan) {
        return reply.status(404).send({
          error: {
            code: "EXPORT_PLAN_NOT_FOUND",
            message: `Export plan not found: ${request.params.exportPlanId}`
          }
        });
      }

      if (exportPlan.status !== "approved") {
        return reply.status(409).send({
          error: {
            code: "EXPORT_PLAN_NOT_APPROVED",
            message: "Export plan must be approved before applying."
          }
        });
      }

      if (exportPlan.truncated) {
        return reply.status(409).send({
          error: {
            code: "EXPORT_PLAN_TRUNCATED",
            message: "Truncated export plans cannot be applied because their stored file list is incomplete."
          }
        });
      }

      const targetPath = exportTargets[exportPlan.targetLabel];
      if (!targetPath) {
        return reply.status(400).send({
          error: {
            code: "EXPORT_TARGET_NOT_CONFIGURED",
            message: `Export target is not configured: ${exportPlan.targetLabel}`
          }
        });
      }

      const result = await applyExportPlan({
        projectPath: exportPlan.projectPath,
        targetPath,
        files: exportPlan.files
      });

      if (result.conflicts.length > 0) {
        const failedExportPlan = repository.setExportPlanStatus(exportPlan.exportPlanId, "failed");
        return reply.send({
          exportPlan: failedExportPlan,
          result
        });
      }

      const updatedExportPlan = repository.setExportPlanStatus(exportPlan.exportPlanId, "applied");
      return reply.send({ exportPlan: updatedExportPlan, result });
    } catch (error) {
      try {
        repository.setExportPlanStatus(request.params.exportPlanId, "failed");
      } catch {
        // Ignore status update errors so the original failure is returned.
      }
      return sendError(reply, error);
    }
  });

  server.post("/tasks", async (request, reply) => {
    try {
      const body = CreateTaskRequestSchema.parse(request.body);
      const task = repository.createTask(body);
      return reply.status(201).send({ task });
    } catch (error) {
      return sendError(reply, error);
    }
  });

  server.get<{ Params: { taskId: string } }>("/tasks/:taskId", async (request, reply) => {
    try {
      const task = repository.getTask(request.params.taskId);
      if (!task) {
        return reply.status(404).send({
          error: {
            code: "TASK_NOT_FOUND",
            message: `Task not found: ${request.params.taskId}`
          }
        });
      }

      const proposals = repository.listProposals(task.id).map(redactProposalForDisplay);
      return reply.send({ task, proposals });
    } catch (error) {
      return sendError(reply, error);
    }
  });

  server.get<{ Params: { proposalId: string } }>("/proposals/:proposalId", async (request, reply) => {
    try {
      const proposal = repository.getProposal(request.params.proposalId);
      if (!proposal) {
        return reply.status(404).send({
          error: {
            code: "PROPOSAL_NOT_FOUND",
            message: `Proposal not found: ${request.params.proposalId}`
          }
        });
      }

      const task = repository.getTask(proposal.taskId);
      if (!task) {
        return reply.status(404).send({
          error: {
            code: "TASK_NOT_FOUND",
            message: `Task not found for proposal: ${proposal.taskId}`
          }
        });
      }

      return reply.send({ task, proposal: redactProposalForDisplay(proposal) });
    } catch (error) {
      return sendError(reply, error);
    }
  });

  server.post<{ Params: { taskId: string } }>("/tasks/:taskId/proposals", async (request, reply) => {
    try {
      const body = CreateProposalRequestSchema.parse(request.body);
      const proposal = repository.createProposal(request.params.taskId, body);
      return reply.status(201).send({ proposal: redactProposalForDisplay(proposal) });
    } catch (error) {
      return sendError(reply, error);
    }
  });

  server.post<{ Params: { taskId: string } }>("/tasks/:taskId/generate-answer", async (request, reply) => {
    if (!answerService) {
      return reply.status(503).send({
        error: {
          code: "ANSWER_SERVICE_DISABLED",
          message: "Codex answer service is not configured."
        }
      });
    }

    try {
      const task = repository.getTask(request.params.taskId);
      if (!task) {
        return reply.status(404).send({
          error: {
            code: "TASK_NOT_FOUND",
            message: `Task not found: ${request.params.taskId}`
          }
        });
      }

      if (task.mode !== "ask" && task.mode !== "plan") {
        return reply.status(409).send({
          error: {
            code: "TASK_MODE_NOT_ANSWERABLE",
            message: "Only ask and plan tasks can generate an answer."
          }
        });
      }

      repository.setTaskStatus(task.id, "running");
      const taskWorkspacePath = await resolveTaskWorkspacePath(workspacePath ?? ".", task);
      const answer = redactSecrets(await answerService.generateAnswer(task, taskWorkspacePath));
      repository.addLog(task.id, "info", formatAnswerLog(task.mode, answer));
      const updatedTask = repository.setTaskStatus(task.id, "completed");
      return reply.status(201).send({ task: updatedTask, answer });
    } catch (error) {
      try {
        repository.setTaskStatus(request.params.taskId, "failed");
      } catch {
        // Ignore status update errors so the original failure is returned.
      }
      return sendError(reply, error);
    }
  });

  server.post<{ Params: { taskId: string } }>("/tasks/:taskId/generate-proposal", async (request, reply) => {
    if (!proposalService) {
      return reply.status(503).send({
        error: {
          code: "PROPOSAL_SERVICE_DISABLED",
          message: "Codex proposal service is not configured."
        }
      });
    }

    try {
      const task = repository.getTask(request.params.taskId);
      if (!task) {
        return reply.status(404).send({
          error: {
            code: "TASK_NOT_FOUND",
            message: `Task not found: ${request.params.taskId}`
          }
        });
      }

      repository.setTaskStatus(task.id, "running");
      const taskWorkspacePath = await resolveTaskWorkspacePath(workspacePath ?? ".", task);
      const proposalInput = await proposalService.generateProposal(task, undefined, taskWorkspacePath);
      const proposal = repository.createProposal(task.id, proposalInput);
      return reply.status(201).send({ proposal: redactProposalForDisplay(proposal) });
    } catch (error) {
      try {
        repository.setTaskStatus(request.params.taskId, "failed");
      } catch {
        // Ignore status update errors so the original failure is returned.
      }
      return sendError(reply, error);
    }
  });

  server.post<{ Params: { taskId: string } }>("/tasks/:taskId/approvals", async (request, reply) => {
    try {
      const body = CreateApprovalRequestSchema.parse(request.body);
      const approval = repository.createApproval(
        request.params.taskId,
        body.proposalId,
        body.action,
        body.approvedBy
      );
      const task = repository.getTask(request.params.taskId);
      const proposal = repository.getProposal(body.proposalId);

      if (!task || !proposal) {
        return reply.status(404).send({
          error: {
            code: "APPROVAL_TARGET_NOT_FOUND",
            message: "Approval was recorded but the updated task or proposal could not be loaded."
          }
        });
      }

      return reply.status(201).send({ approval, task, proposal: redactProposalForDisplay(proposal) });
    } catch (error) {
      return sendError(reply, error);
    }
  });

  server.post<{ Params: { taskId: string; proposalId: string } }>(
    "/tasks/:taskId/proposals/:proposalId/run-implementation",
    async (request, reply) => {
      if (!workspacePath) {
        return reply.status(503).send({
          error: {
            code: "WORKSPACE_NOT_CONFIGURED",
            message: "Workspace path is not configured."
          }
        });
      }

      if (!implementationService) {
        return reply.status(503).send({
          error: {
            code: "IMPLEMENTATION_SERVICE_DISABLED",
            message: "Codex implementation service is not configured."
          }
        });
      }

      try {
        const task = repository.getTask(request.params.taskId);
        if (!task) {
          return reply.status(404).send({
            error: {
              code: "TASK_NOT_FOUND",
              message: `Task not found: ${request.params.taskId}`
            }
          });
        }

        const proposal = repository.getProposal(request.params.proposalId);
        if (!proposal || proposal.taskId !== task.id) {
          return reply.status(404).send({
            error: {
              code: "PROPOSAL_NOT_FOUND",
              message: `Proposal not found: ${request.params.proposalId}`
            }
          });
        }

        if (task.status !== "approved" || proposal.status !== "approved") {
          return reply.status(409).send({
            error: {
              code: "PROPOSAL_NOT_APPROVED",
              message: "Proposal must be approved before running implementation."
            }
          });
        }

        repository.setTaskStatus(task.id, "running");
        const taskWorkspacePath = await resolveTaskWorkspacePath(workspacePath, task);
        const result = await implementationService.runImplementation(task, taskWorkspacePath);
        const output = redactSecrets(result.output);
        repository.addLog(task.id, "info", formatImplementationLog(output, result.changedFiles));
        const updatedProposal = repository.setProposalStatus(proposal.id, "applied");
        const updatedTask = repository.setTaskStatus(task.id, "completed");

        return reply.send({
          task: updatedTask,
          proposal: redactProposalForDisplay(updatedProposal),
          output,
          changedFiles: result.changedFiles
        });
      } catch (error) {
        try {
          repository.setTaskStatus(request.params.taskId, "failed");
          repository.setProposalStatus(request.params.proposalId, "failed");
        } catch {
          // Ignore status update errors so the original failure is returned.
        }
        return sendError(reply, error);
      }
    }
  );

  server.post<{ Params: { taskId: string; proposalId: string } }>(
    "/tasks/:taskId/proposals/:proposalId/apply",
    async (request, reply) => {
      if (!workspacePath) {
        return reply.status(503).send({
          error: {
            code: "WORKSPACE_NOT_CONFIGURED",
            message: "Workspace path is not configured."
          }
        });
      }

      try {
        const task = repository.getTask(request.params.taskId);
        if (!task) {
          return reply.status(404).send({
            error: {
              code: "TASK_NOT_FOUND",
              message: `Task not found: ${request.params.taskId}`
            }
          });
        }

        const proposal = repository.getProposal(request.params.proposalId);
        if (!proposal || proposal.taskId !== task.id) {
          return reply.status(404).send({
            error: {
              code: "PROPOSAL_NOT_FOUND",
              message: `Proposal not found: ${request.params.proposalId}`
            }
          });
        }

        if (task.status !== "approved" || proposal.status !== "approved") {
          return reply.status(409).send({
            error: {
              code: "PROPOSAL_NOT_APPROVED",
              message: "Proposal must be approved before applying patch."
            }
          });
        }

        const taskWorkspacePath = await resolveTaskWorkspacePath(workspacePath, task);
        repository.setTaskStatus(task.id, "applying_patch");
        const result = await applyPatch({
          workspacePath: taskWorkspacePath,
          patchText: proposal.patchText
        });
        const updatedProposal = repository.setProposalStatus(proposal.id, "applied");
        const updatedTask = repository.setTaskStatus(task.id, "completed");
        repository.addLog(task.id, "info", result.output);

        return reply.send({
          task: updatedTask,
          proposal: redactProposalForDisplay(updatedProposal),
          output: result.output
        });
      } catch (error) {
        try {
          repository.setTaskStatus(request.params.taskId, "failed");
          repository.setProposalStatus(request.params.proposalId, "failed");
        } catch {
          // Ignore status update errors so the original failure is returned.
        }
        return sendError(reply, error);
      }
    }
  );

  server.post<{ Params: { taskId: string; proposalId: string } }>(
    "/tasks/:taskId/proposals/:proposalId/run-commands",
    async (request, reply) => {
      if (!workspacePath) {
        return reply.status(503).send({
          error: {
            code: "WORKSPACE_NOT_CONFIGURED",
            message: "Workspace path is not configured."
          }
        });
      }

      try {
        const task = repository.getTask(request.params.taskId);
        if (!task) {
          return reply.status(404).send({
            error: {
              code: "TASK_NOT_FOUND",
              message: `Task not found: ${request.params.taskId}`
            }
          });
        }

        const proposal = repository.getProposal(request.params.proposalId);
        if (!proposal || proposal.taskId !== task.id) {
          return reply.status(404).send({
            error: {
              code: "PROPOSAL_NOT_FOUND",
              message: `Proposal not found: ${request.params.proposalId}`
            }
          });
        }

        if (proposal.status !== "applied") {
          return reply.status(409).send({
            error: {
              code: "PROPOSAL_NOT_APPLIED",
              message: "Proposal commands can run only after the patch has been applied."
            }
          });
        }

        repository.setTaskStatus(task.id, "running_commands");
        const taskWorkspacePath = await resolveTaskWorkspacePath(workspacePath, task);
        const results = await runProposedCommands({
          workspacePath: taskWorkspacePath,
          commands: proposal.proposedCommands,
          allowlist: commandAllowlist,
          timeoutMs: commandTimeoutMs
        });
        for (const result of results) {
          repository.addLog(task.id, "info", formatCommandResultLog(result.command, result.exitCode, result.stdout, result.stderr));
        }

        const updatedTask = repository.setTaskStatus(task.id, "completed");
        const updatedProposal = repository.getProposal(proposal.id);
        if (!updatedProposal) {
          return reply.status(404).send({
            error: {
              code: "PROPOSAL_NOT_FOUND",
              message: `Proposal not found after command execution: ${proposal.id}`
            }
          });
        }

        return reply.send({
          task: updatedTask,
          proposal: redactProposalForDisplay(updatedProposal),
          results
        });
      } catch (error) {
        try {
          repository.setTaskStatus(request.params.taskId, "failed");
        } catch {
          // Ignore status update errors so the original failure is returned.
        }
        return sendError(reply, error);
      }
    }
  );

  server.post<{ Params: { taskId: string; proposalId: string } }>(
    "/tasks/:taskId/proposals/:proposalId/revise",
    async (request, reply) => {
      if (!proposalService) {
        return reply.status(503).send({
          error: {
            code: "PROPOSAL_SERVICE_DISABLED",
            message: "Codex proposal service is not configured."
          }
        });
      }

      try {
        const body = ReviseProposalRequestSchema.parse(request.body);
        const task = repository.getTask(request.params.taskId);
        if (!task) {
          return reply.status(404).send({
            error: {
              code: "TASK_NOT_FOUND",
              message: `Task not found: ${request.params.taskId}`
            }
          });
        }

        const rejectedProposal = repository.getProposal(request.params.proposalId);
        if (!rejectedProposal || rejectedProposal.taskId !== task.id) {
          return reply.status(404).send({
            error: {
              code: "PROPOSAL_NOT_FOUND",
              message: `Proposal not found: ${request.params.proposalId}`
            }
          });
        }

        const approval = repository.createApproval(task.id, rejectedProposal.id, "revise", body.approvedBy);
        repository.setTaskStatus(task.id, "running");
        const taskWorkspacePath = await resolveTaskWorkspacePath(workspacePath ?? ".", task);
        const revisedInput = await proposalService.generateProposal(task, body.prompt, taskWorkspacePath);
        const proposal = repository.createProposal(task.id, revisedInput);
        const updatedTask = repository.getTask(task.id);
        const updatedRejectedProposal = repository.getProposal(rejectedProposal.id);

        if (!updatedTask || !updatedRejectedProposal) {
          return reply.status(404).send({
            error: {
              code: "REVISE_TARGET_NOT_FOUND",
              message: "Revised proposal was created but the task or rejected proposal could not be loaded."
            }
          });
        }

        return reply.status(201).send({
          approval,
          task: updatedTask,
          rejectedProposal: redactProposalForDisplay(updatedRejectedProposal),
          proposal: redactProposalForDisplay(proposal)
        });
      } catch (error) {
        try {
          repository.setTaskStatus(request.params.taskId, "failed");
        } catch {
          // Ignore status update errors so the original failure is returned.
        }
        return sendError(reply, error);
      }
    }
  );

  server.get<{ Params: { taskId: string } }>("/tasks/:taskId/logs", async (request, reply) => {
    try {
      const task = repository.getTask(request.params.taskId);
      if (!task) {
        return reply.status(404).send({
          error: {
            code: "TASK_NOT_FOUND",
            message: `Task not found: ${request.params.taskId}`
          }
        });
      }

      return reply.send({ logs: repository.listLogs(task.id) });
    } catch (error) {
      return sendError(reply, error);
    }
  });

  server.get<{ Params: { taskId: string } }>("/tasks/:taskId/diff", async (request, reply) => {
    if (!workspacePath) {
      return reply.status(503).send({
        error: {
          code: "WORKSPACE_NOT_CONFIGURED",
          message: "Workspace path is not configured."
        }
      });
    }

    try {
      const task = repository.getTask(request.params.taskId);
      if (!task) {
        return reply.status(404).send({
          error: {
            code: "TASK_NOT_FOUND",
            message: `Task not found: ${request.params.taskId}`
          }
        });
      }

      const taskWorkspacePath = await resolveTaskWorkspacePath(workspacePath, task);
      const result = await getWorkspaceDiff(taskWorkspacePath);
      const maxDiffLength = 20000;
      const diff = redactSecrets(result.diff);
      return reply.send({
        task,
        diff: diff.length > maxDiffLength ? diff.slice(0, maxDiffLength) : diff,
        truncated: diff.length > maxDiffLength
      });
    } catch (error) {
      return sendWorkspaceFsError(reply, error, workspacePath);
    }
  });

  return server;
}

function formatCommandResultLog(command: string, exitCode: number, stdout: string, stderr: string): string {
  return [
    `Command completed: ${command}`,
    `Exit code: ${exitCode}`,
    stdout.trim() ? `stdout:\n${stdout.trim()}` : undefined,
    stderr.trim() ? `stderr:\n${stderr.trim()}` : undefined
  ]
    .filter(Boolean)
    .join("\n");
}

function formatAnswerLog(mode: "ask" | "plan", answer: string): string {
  return [`Codex ${mode} response:`, answer].join("\n");
}

function formatImplementationLog(output: string, changedFiles: string[]): string {
  return [
    "Codex implementation response:",
    output,
    "",
    "Changed files:",
    changedFiles.length > 0 ? changedFiles.map((file) => `- ${file}`).join("\n") : "No file changes were reported."
  ].join("\n");
}

function redactProposalForDisplay<T extends { summary: string; patchText: string }>(proposal: T): T {
  return {
    ...proposal,
    summary: redactSecrets(proposal.summary),
    patchText: redactSecrets(proposal.patchText)
  };
}

interface WorkspaceTreeEntry {
  name: string;
  path: string;
  type: "directory" | "file";
  children?: WorkspaceTreeEntry[];
}

const EXCLUDED_WORKSPACE_ENTRY_NAMES = new Set([".git", ".env", "node_modules", "dist", "build", ".turbo", ".next"]);

class WorkspaceTreeBuilder {
  truncated = false;
  private entryCount = 0;

  constructor(
    private readonly rootPath: string,
    private readonly maxDepth: number,
    private readonly maxEntries: number
  ) {}

  async readDirectory(directoryPath: string, depth: number): Promise<WorkspaceTreeEntry[]> {
    const dirents = await readdir(directoryPath, { withFileTypes: true });
    const entries: WorkspaceTreeEntry[] = [];

    for (const dirent of dirents.sort(compareDirectoryEntries)) {
      if (this.entryCount >= this.maxEntries) {
        this.truncated = true;
        break;
      }

      if (EXCLUDED_WORKSPACE_ENTRY_NAMES.has(dirent.name)) {
        continue;
      }

      const fullPath = resolve(directoryPath, dirent.name);
      const relativePath = relative(this.rootPath, fullPath).replaceAll("\\", "/");

      if (dirent.isDirectory()) {
        this.entryCount += 1;
        const entry: WorkspaceTreeEntry = {
          name: dirent.name,
          path: relativePath,
          type: "directory"
        };

        if (depth < this.maxDepth) {
          entry.children = await this.readDirectory(fullPath, depth + 1);
        }

        entries.push(entry);
        continue;
      }

      if (dirent.isFile()) {
        this.entryCount += 1;
        entries.push({
          name: dirent.name,
          path: relativePath,
          type: "file"
        });
      }
    }

    return entries;
  }
}

function compareDirectoryEntries(left: Dirent, right: Dirent): number {
  if (left.isDirectory() !== right.isDirectory()) {
    return left.isDirectory() ? -1 : 1;
  }

  return left.name.localeCompare(right.name);
}

function clampInteger(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isInteger(value)) {
    return fallback;
  }

  return Math.min(max, Math.max(min, value));
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}

function sendWorkspaceFsError(reply: FastifyReply, error: unknown, workspacePath: string): FastifyReply {
  if (isNodeError(error) && error.code === "ENOENT") {
    return reply.status(404).send({
      error: {
        code: "WORKSPACE_NOT_FOUND",
        message: `Workspace path does not exist: ${resolve(workspacePath)}`
      }
    });
  }

  return sendError(reply, error);
}
