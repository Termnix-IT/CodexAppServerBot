import { z } from "zod";

export const WorkspaceIdSchema = z.string().min(1).default("default");

export const WorkspaceProjectNameSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/, "Use only letters, numbers, hyphen, and underscore.");
export type WorkspaceProjectName = z.infer<typeof WorkspaceProjectNameSchema>;

export const TaskModeSchema = z.enum(["ask", "plan", "propose"]);
export type TaskMode = z.infer<typeof TaskModeSchema>;

export const TaskStatusSchema = z.enum([
  "queued",
  "running",
  "waiting_approval",
  "approved",
  "applying_patch",
  "running_commands",
  "completed",
  "rejected",
  "failed",
  "cancelled"
]);
export type TaskStatus = z.infer<typeof TaskStatusSchema>;

export const ProposalStatusSchema = z.enum([
  "draft",
  "waiting_approval",
  "approved",
  "applied",
  "rejected",
  "failed"
]);
export type ProposalStatus = z.infer<typeof ProposalStatusSchema>;

export const ApprovalActionSchema = z.enum([
  "approve_implementation",
  "approve_patch",
  "approve_patch_and_test",
  "reject",
  "revise"
]);
export type ApprovalAction = z.infer<typeof ApprovalActionSchema>;

export const LogLevelSchema = z.enum(["debug", "info", "warn", "error"]);
export type LogLevel = z.infer<typeof LogLevelSchema>;

export const ProposedCommandSchema = z.object({
  command: z.string().min(1),
  reason: z.string().min(1).optional()
});
export type ProposedCommand = z.infer<typeof ProposedCommandSchema>;

export const TaskSchema = z.object({
  id: z.string().min(1),
  workspaceId: z.string().min(1),
  discordUserId: z.string().min(1),
  discordChannelId: z.string().min(1),
  discordMessageId: z.string().min(1).optional(),
  projectAlias: WorkspaceProjectNameSchema.optional(),
  mode: TaskModeSchema,
  prompt: z.string().min(1),
  status: TaskStatusSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime()
});
export type Task = z.infer<typeof TaskSchema>;

export const ProposalSchema = z.object({
  id: z.string().min(1),
  taskId: z.string().min(1),
  summary: z.string().min(1),
  patchText: z.string(),
  patchTruncated: z.boolean(),
  proposedCommands: z.array(ProposedCommandSchema),
  status: ProposalStatusSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime()
});
export type Proposal = z.infer<typeof ProposalSchema>;

export const ApprovalSchema = z.object({
  id: z.string().min(1),
  taskId: z.string().min(1),
  proposalId: z.string().min(1),
  action: ApprovalActionSchema,
  approvedBy: z.string().min(1),
  approvedAt: z.string().datetime()
});
export type Approval = z.infer<typeof ApprovalSchema>;

export const TaskLogSchema = z.object({
  id: z.string().min(1),
  taskId: z.string().min(1),
  level: LogLevelSchema,
  message: z.string().min(1),
  createdAt: z.string().datetime()
});
export type TaskLog = z.infer<typeof TaskLogSchema>;

export const CreateTaskRequestSchema = z.object({
  workspaceId: WorkspaceIdSchema.optional(),
  discordUserId: z.string().min(1),
  discordChannelId: z.string().min(1),
  discordMessageId: z.string().min(1).optional(),
  projectAlias: WorkspaceProjectNameSchema.optional(),
  mode: TaskModeSchema,
  prompt: z.string().min(1)
});
export type CreateTaskRequest = z.infer<typeof CreateTaskRequestSchema>;

export const CreateTaskResponseSchema = z.object({
  task: TaskSchema
});
export type CreateTaskResponse = z.infer<typeof CreateTaskResponseSchema>;

export const CreateProposalRequestSchema = z.object({
  summary: z.string().min(1),
  patchText: z.string(),
  patchTruncated: z.boolean().default(false),
  proposedCommands: z.array(ProposedCommandSchema).default([])
});
export type CreateProposalRequest = z.infer<typeof CreateProposalRequestSchema>;

export const CreateProposalResponseSchema = z.object({
  proposal: ProposalSchema
});
export type CreateProposalResponse = z.infer<typeof CreateProposalResponseSchema>;

export const GenerateAnswerResponseSchema = z.object({
  task: TaskSchema,
  answer: z.string()
});
export type GenerateAnswerResponse = z.infer<typeof GenerateAnswerResponseSchema>;

export const CreateApprovalRequestSchema = z.object({
  proposalId: z.string().min(1),
  action: ApprovalActionSchema,
  approvedBy: z.string().min(1)
});
export type CreateApprovalRequest = z.infer<typeof CreateApprovalRequestSchema>;

export const CreateApprovalResponseSchema = z.object({
  approval: ApprovalSchema,
  task: TaskSchema,
  proposal: ProposalSchema
});
export type CreateApprovalResponse = z.infer<typeof CreateApprovalResponseSchema>;

export const ApplyProposalResponseSchema = z.object({
  task: TaskSchema,
  proposal: ProposalSchema,
  output: z.string()
});
export type ApplyProposalResponse = z.infer<typeof ApplyProposalResponseSchema>;

export const CommandExecutionResultSchema = z.object({
  command: z.string().min(1),
  exitCode: z.number().int(),
  stdout: z.string(),
  stderr: z.string(),
  durationMs: z.number().int().nonnegative()
});
export type CommandExecutionResult = z.infer<typeof CommandExecutionResultSchema>;

export const RunProposalCommandsResponseSchema = z.object({
  task: TaskSchema,
  proposal: ProposalSchema,
  results: z.array(CommandExecutionResultSchema)
});
export type RunProposalCommandsResponse = z.infer<typeof RunProposalCommandsResponseSchema>;

export const RunImplementationResponseSchema = z.object({
  task: TaskSchema,
  proposal: ProposalSchema,
  output: z.string(),
  changedFiles: z.array(z.string())
});
export type RunImplementationResponse = z.infer<typeof RunImplementationResponseSchema>;

export const ReviseProposalRequestSchema = z.object({
  approvedBy: z.string().min(1),
  prompt: z.string().min(1)
});
export type ReviseProposalRequest = z.infer<typeof ReviseProposalRequestSchema>;

export const ReviseProposalResponseSchema = z.object({
  approval: ApprovalSchema,
  task: TaskSchema,
  rejectedProposal: ProposalSchema,
  proposal: ProposalSchema
});
export type ReviseProposalResponse = z.infer<typeof ReviseProposalResponseSchema>;

export const GetTaskResponseSchema = z.object({
  task: TaskSchema,
  proposals: z.array(ProposalSchema)
});
export type GetTaskResponse = z.infer<typeof GetTaskResponseSchema>;

export const GetProposalResponseSchema = z.object({
  task: TaskSchema,
  proposal: ProposalSchema
});
export type GetProposalResponse = z.infer<typeof GetProposalResponseSchema>;

export const ListTaskLogsResponseSchema = z.object({
  logs: z.array(TaskLogSchema)
});
export type ListTaskLogsResponse = z.infer<typeof ListTaskLogsResponseSchema>;

export const GetTaskDiffResponseSchema = z.object({
  task: TaskSchema,
  diff: z.string(),
  truncated: z.boolean()
});
export type GetTaskDiffResponse = z.infer<typeof GetTaskDiffResponseSchema>;

export interface WorkspaceTreeEntry {
  name: string;
  path: string;
  type: "directory" | "file";
  children?: WorkspaceTreeEntry[] | undefined;
}

export const WorkspaceTreeEntrySchema: z.ZodType<WorkspaceTreeEntry> = z.object({
  name: z.string().min(1),
  path: z.string(),
  type: z.enum(["directory", "file"]),
  children: z.array(z.lazy((): z.ZodType<WorkspaceTreeEntry> => WorkspaceTreeEntrySchema)).optional()
});

export const WorkspaceTreeResponseSchema = z.object({
  workspacePath: z.string().min(1),
  maxDepth: z.number().int().nonnegative(),
  maxEntries: z.number().int().positive(),
  truncated: z.boolean(),
  entries: z.array(WorkspaceTreeEntrySchema)
});
export type WorkspaceTreeResponse = z.infer<typeof WorkspaceTreeResponseSchema>;

export const CreateWorkspaceProjectRequestSchema = z.object({
  name: WorkspaceProjectNameSchema
});
export type CreateWorkspaceProjectRequest = z.infer<typeof CreateWorkspaceProjectRequestSchema>;

export const CreateWorkspaceProjectResponseSchema = z.object({
  workspacePath: z.string().min(1),
  projectName: WorkspaceProjectNameSchema,
  projectPath: z.string().min(1),
  relativePath: z.string().min(1)
});
export type CreateWorkspaceProjectResponse = z.infer<typeof CreateWorkspaceProjectResponseSchema>;

export const ExportTargetLabelSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]*$/, "Use only letters, numbers, hyphen, and underscore.");
export type ExportTargetLabel = z.infer<typeof ExportTargetLabelSchema>;

export const ExportPlanStatusSchema = z.enum(["waiting_approval", "approved", "applied", "rejected", "failed"]);
export type ExportPlanStatus = z.infer<typeof ExportPlanStatusSchema>;

export const CreateExportPlanRequestSchema = z.object({
  project: WorkspaceProjectNameSchema,
  target: ExportTargetLabelSchema
});
export type CreateExportPlanRequest = z.infer<typeof CreateExportPlanRequestSchema>;

export const ExportPlanFileSchema = z.object({
  path: z.string().min(1),
  sizeBytes: z.number().int().nonnegative()
});
export type ExportPlanFile = z.infer<typeof ExportPlanFileSchema>;

export const ExportTargetPreviewSchema = z.object({
  newFiles: z.array(z.string()),
  identicalFiles: z.array(z.string()),
  conflictFiles: z.array(z.string())
});
export type ExportTargetPreview = z.infer<typeof ExportTargetPreviewSchema>;

export const CreateExportPlanResponseSchema = z.object({
  exportPlanId: z.string().min(1),
  workspacePath: z.string().min(1),
  projectName: WorkspaceProjectNameSchema,
  projectPath: z.string().min(1),
  targetLabel: ExportTargetLabelSchema,
  status: ExportPlanStatusSchema,
  requestedBy: z.string().min(1),
  totalFiles: z.number().int().nonnegative(),
  totalBytes: z.number().int().nonnegative(),
  maxEntries: z.number().int().positive(),
  truncated: z.boolean(),
  files: z.array(ExportPlanFileSchema),
  targetPreview: ExportTargetPreviewSchema.optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime()
});
export type CreateExportPlanResponse = z.infer<typeof CreateExportPlanResponseSchema>;

export const ExportApprovalActionSchema = z.enum(["approve_export", "reject_export"]);
export type ExportApprovalAction = z.infer<typeof ExportApprovalActionSchema>;

export const CreateExportApprovalRequestSchema = z.object({
  action: ExportApprovalActionSchema,
  approvedBy: z.string().min(1)
});
export type CreateExportApprovalRequest = z.infer<typeof CreateExportApprovalRequestSchema>;

export const CreateExportApprovalResponseSchema = z.object({
  exportPlan: CreateExportPlanResponseSchema
});
export type CreateExportApprovalResponse = z.infer<typeof CreateExportApprovalResponseSchema>;

export const ExportApplyResultSchema = z.object({
  copiedFiles: z.array(z.string()),
  skippedFiles: z.array(z.string()),
  conflicts: z.array(z.string())
});
export type ExportApplyResult = z.infer<typeof ExportApplyResultSchema>;

export const ApplyExportPlanResponseSchema = z.object({
  exportPlan: CreateExportPlanResponseSchema,
  result: ExportApplyResultSchema
});
export type ApplyExportPlanResponse = z.infer<typeof ApplyExportPlanResponseSchema>;

export const ErrorResponseSchema = z.object({
  error: z.object({
    code: z.string().min(1),
    message: z.string().min(1)
  })
});
export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;
