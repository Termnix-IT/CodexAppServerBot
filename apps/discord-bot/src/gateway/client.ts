import {
  ApplyProposalResponseSchema,
  ApplyExportPlanResponseSchema,
  CreateApprovalResponseSchema,
  CreateExportApprovalResponseSchema,
  CreateExportPlanResponseSchema,
  CreateProposalResponseSchema,
  CreateTaskResponseSchema,
  ErrorResponseSchema,
  GenerateAnswerResponseSchema,
  GetTaskDiffResponseSchema,
  GetProposalResponseSchema,
  RunProposalCommandsResponseSchema,
  RunImplementationResponseSchema,
  ReviseProposalResponseSchema,
  GetTaskResponseSchema,
  ListTaskLogsResponseSchema,
  WorkspaceTreeResponseSchema,
  CreateWorkspaceProjectResponseSchema,
  type CreateApprovalRequest,
  type CreateApprovalResponse,
  type ApplyExportPlanResponse,
  type CreateExportApprovalResponse,
  type CreateExportPlanResponse,
  type ApplyProposalResponse,
  type RunProposalCommandsResponse,
  type RunImplementationResponse,
  type ReviseProposalResponse,
  type CreateTaskRequest,
  type CreateProposalResponse,
  type CreateTaskResponse,
  type GenerateAnswerResponse,
  type GetTaskDiffResponse,
  type GetProposalResponse,
  type GetTaskResponse,
  type ListTaskLogsResponse,
  type WorkspaceTreeResponse,
  type CreateWorkspaceProjectResponse
} from "@codex-app-server-bot/shared";

export class GatewayClient {
  constructor(private readonly baseUrl: string) {}

  async createTask(input: CreateTaskRequest): Promise<CreateTaskResponse> {
    const response = await fetch(new URL("/tasks", this.baseUrl), {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify(input)
    });

    const body: unknown = await response.json();
    if (!response.ok) {
      const parsedError = ErrorResponseSchema.safeParse(body);
      const message = parsedError.success
        ? `${parsedError.data.error.code}: ${parsedError.data.error.message}`
        : `Gateway request failed with status ${response.status}`;
      throw new GatewayClientError(message, response.status);
    }

    return CreateTaskResponseSchema.parse(body);
  }

  async generateProposal(taskId: string): Promise<CreateProposalResponse> {
    const response = await fetch(new URL(`/tasks/${taskId}/generate-proposal`, this.baseUrl), {
      method: "POST"
    });

    const body: unknown = await response.json();
    if (!response.ok) {
      const parsedError = ErrorResponseSchema.safeParse(body);
      const message = parsedError.success
        ? `${parsedError.data.error.code}: ${parsedError.data.error.message}`
        : `Gateway request failed with status ${response.status}`;
      throw new GatewayClientError(message, response.status);
    }

    return CreateProposalResponseSchema.parse(body);
  }

  async generateAnswer(taskId: string): Promise<GenerateAnswerResponse> {
    const response = await fetch(new URL(`/tasks/${taskId}/generate-answer`, this.baseUrl), {
      method: "POST"
    });

    const body: unknown = await response.json();
    if (!response.ok) {
      const parsedError = ErrorResponseSchema.safeParse(body);
      const message = parsedError.success
        ? `${parsedError.data.error.code}: ${parsedError.data.error.message}`
        : `Gateway request failed with status ${response.status}`;
      throw new GatewayClientError(message, response.status);
    }

    return GenerateAnswerResponseSchema.parse(body);
  }

  async createApproval(taskId: string, input: CreateApprovalRequest): Promise<CreateApprovalResponse> {
    const response = await fetch(new URL(`/tasks/${taskId}/approvals`, this.baseUrl), {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify(input)
    });

    const body: unknown = await response.json();
    if (!response.ok) {
      const parsedError = ErrorResponseSchema.safeParse(body);
      const message = parsedError.success
        ? `${parsedError.data.error.code}: ${parsedError.data.error.message}`
        : `Gateway request failed with status ${response.status}`;
      throw new GatewayClientError(message, response.status);
    }

    return CreateApprovalResponseSchema.parse(body);
  }

  async getTask(taskId: string): Promise<GetTaskResponse> {
    const response = await fetch(new URL(`/tasks/${taskId}`, this.baseUrl));

    const body: unknown = await response.json();
    if (!response.ok) {
      const parsedError = ErrorResponseSchema.safeParse(body);
      const message = parsedError.success
        ? `${parsedError.data.error.code}: ${parsedError.data.error.message}`
        : `Gateway request failed with status ${response.status}`;
      throw new GatewayClientError(message, response.status);
    }

    return GetTaskResponseSchema.parse(body);
  }

  async getProposal(proposalId: string): Promise<GetProposalResponse> {
    const response = await fetch(new URL(`/proposals/${proposalId}`, this.baseUrl));

    const body: unknown = await response.json();
    if (!response.ok) {
      const parsedError = ErrorResponseSchema.safeParse(body);
      const message = parsedError.success
        ? `${parsedError.data.error.code}: ${parsedError.data.error.message}`
        : `Gateway request failed with status ${response.status}`;
      throw new GatewayClientError(message, response.status);
    }

    return GetProposalResponseSchema.parse(body);
  }

  async listTaskLogs(taskId: string): Promise<ListTaskLogsResponse> {
    const response = await fetch(new URL(`/tasks/${taskId}/logs`, this.baseUrl));

    const body: unknown = await response.json();
    if (!response.ok) {
      const parsedError = ErrorResponseSchema.safeParse(body);
      const message = parsedError.success
        ? `${parsedError.data.error.code}: ${parsedError.data.error.message}`
        : `Gateway request failed with status ${response.status}`;
      throw new GatewayClientError(message, response.status);
    }

    return ListTaskLogsResponseSchema.parse(body);
  }

  async getTaskDiff(taskId: string): Promise<GetTaskDiffResponse> {
    const response = await fetch(new URL(`/tasks/${taskId}/diff`, this.baseUrl));

    const body: unknown = await response.json();
    if (!response.ok) {
      const parsedError = ErrorResponseSchema.safeParse(body);
      const message = parsedError.success
        ? `${parsedError.data.error.code}: ${parsedError.data.error.message}`
        : `Gateway request failed with status ${response.status}`;
      throw new GatewayClientError(message, response.status);
    }

    return GetTaskDiffResponseSchema.parse(body);
  }

  async getWorkspaceTree(input: { depth?: number; maxEntries?: number } = {}): Promise<WorkspaceTreeResponse> {
    const url = new URL("/workspace/tree", this.baseUrl);
    if (input.depth !== undefined) {
      url.searchParams.set("depth", String(input.depth));
    }
    if (input.maxEntries !== undefined) {
      url.searchParams.set("max_entries", String(input.maxEntries));
    }

    const response = await fetch(url);

    const body: unknown = await response.json();
    if (!response.ok) {
      const parsedError = ErrorResponseSchema.safeParse(body);
      const message = parsedError.success
        ? `${parsedError.data.error.code}: ${parsedError.data.error.message}`
        : `Gateway request failed with status ${response.status}`;
      throw new GatewayClientError(message, response.status);
    }

    return WorkspaceTreeResponseSchema.parse(body);
  }

  async createWorkspaceProject(input: { name: string }): Promise<CreateWorkspaceProjectResponse> {
    const response = await fetch(new URL("/workspace/projects", this.baseUrl), {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify(input)
    });

    const body: unknown = await response.json();
    if (!response.ok) {
      const parsedError = ErrorResponseSchema.safeParse(body);
      const message = parsedError.success
        ? `${parsedError.data.error.code}: ${parsedError.data.error.message}`
        : `Gateway request failed with status ${response.status}`;
      throw new GatewayClientError(message, response.status);
    }

    return CreateWorkspaceProjectResponseSchema.parse(body);
  }

  async createExportPlan(input: { project: string; target: string; requestedBy: string }): Promise<CreateExportPlanResponse> {
    const response = await fetch(new URL("/workspace/export-plan", this.baseUrl), {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-discord-user-id": input.requestedBy
      },
      body: JSON.stringify({
        project: input.project,
        target: input.target
      })
    });

    const body: unknown = await response.json();
    if (!response.ok) {
      const parsedError = ErrorResponseSchema.safeParse(body);
      const message = parsedError.success
        ? `${parsedError.data.error.code}: ${parsedError.data.error.message}`
        : `Gateway request failed with status ${response.status}`;
      throw new GatewayClientError(message, response.status);
    }

    return CreateExportPlanResponseSchema.parse(body);
  }

  async createExportApproval(
    exportPlanId: string,
    input: { action: "approve_export" | "reject_export"; approvedBy: string }
  ): Promise<CreateExportApprovalResponse> {
    const response = await fetch(new URL(`/workspace/export-plans/${exportPlanId}/approvals`, this.baseUrl), {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify(input)
    });

    const body: unknown = await response.json();
    if (!response.ok) {
      const parsedError = ErrorResponseSchema.safeParse(body);
      const message = parsedError.success
        ? `${parsedError.data.error.code}: ${parsedError.data.error.message}`
        : `Gateway request failed with status ${response.status}`;
      throw new GatewayClientError(message, response.status);
    }

    return CreateExportApprovalResponseSchema.parse(body);
  }

  async applyExportPlan(exportPlanId: string): Promise<ApplyExportPlanResponse> {
    const response = await fetch(new URL(`/workspace/export-plans/${exportPlanId}/apply`, this.baseUrl), {
      method: "POST"
    });

    const body: unknown = await response.json();
    if (!response.ok) {
      const parsedError = ErrorResponseSchema.safeParse(body);
      const message = parsedError.success
        ? `${parsedError.data.error.code}: ${parsedError.data.error.message}`
        : `Gateway request failed with status ${response.status}`;
      throw new GatewayClientError(message, response.status);
    }

    return ApplyExportPlanResponseSchema.parse(body);
  }

  async applyProposal(taskId: string, proposalId: string): Promise<ApplyProposalResponse> {
    const response = await fetch(new URL(`/tasks/${taskId}/proposals/${proposalId}/apply`, this.baseUrl), {
      method: "POST"
    });

    const body: unknown = await response.json();
    if (!response.ok) {
      const parsedError = ErrorResponseSchema.safeParse(body);
      const message = parsedError.success
        ? `${parsedError.data.error.code}: ${parsedError.data.error.message}`
        : `Gateway request failed with status ${response.status}`;
      throw new GatewayClientError(message, response.status);
    }

    return ApplyProposalResponseSchema.parse(body);
  }

  async runImplementation(taskId: string, proposalId: string): Promise<RunImplementationResponse> {
    const response = await fetch(new URL(`/tasks/${taskId}/proposals/${proposalId}/run-implementation`, this.baseUrl), {
      method: "POST"
    });

    const body: unknown = await response.json();
    if (!response.ok) {
      const parsedError = ErrorResponseSchema.safeParse(body);
      const message = parsedError.success
        ? `${parsedError.data.error.code}: ${parsedError.data.error.message}`
        : `Gateway request failed with status ${response.status}`;
      throw new GatewayClientError(message, response.status);
    }

    return RunImplementationResponseSchema.parse(body);
  }

  async runProposalCommands(taskId: string, proposalId: string): Promise<RunProposalCommandsResponse> {
    const response = await fetch(new URL(`/tasks/${taskId}/proposals/${proposalId}/run-commands`, this.baseUrl), {
      method: "POST"
    });

    const body: unknown = await response.json();
    if (!response.ok) {
      const parsedError = ErrorResponseSchema.safeParse(body);
      const message = parsedError.success
        ? `${parsedError.data.error.code}: ${parsedError.data.error.message}`
        : `Gateway request failed with status ${response.status}`;
      throw new GatewayClientError(message, response.status);
    }

    return RunProposalCommandsResponseSchema.parse(body);
  }

  async reviseProposal(taskId: string, proposalId: string, input: { approvedBy: string; prompt: string }): Promise<ReviseProposalResponse> {
    const response = await fetch(new URL(`/tasks/${taskId}/proposals/${proposalId}/revise`, this.baseUrl), {
      method: "POST",
      headers: {
        "content-type": "application/json"
      },
      body: JSON.stringify(input)
    });

    const body: unknown = await response.json();
    if (!response.ok) {
      const parsedError = ErrorResponseSchema.safeParse(body);
      const message = parsedError.success
        ? `${parsedError.data.error.code}: ${parsedError.data.error.message}`
        : `Gateway request failed with status ${response.status}`;
      throw new GatewayClientError(message, response.status);
    }

    return ReviseProposalResponseSchema.parse(body);
  }
}

export class GatewayClientError extends Error {
  constructor(
    message: string,
    readonly statusCode: number
  ) {
    super(message);
  }
}
