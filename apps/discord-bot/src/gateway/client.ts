import {
  ApplyProposalResponseSchema,
  CreateApprovalResponseSchema,
  CreateProposalResponseSchema,
  CreateTaskResponseSchema,
  ErrorResponseSchema,
  RunProposalCommandsResponseSchema,
  ReviseProposalResponseSchema,
  GetTaskResponseSchema,
  ListTaskLogsResponseSchema,
  WorkspaceTreeResponseSchema,
  CreateWorkspaceProjectResponseSchema,
  type CreateApprovalRequest,
  type CreateApprovalResponse,
  type ApplyProposalResponse,
  type RunProposalCommandsResponse,
  type ReviseProposalResponse,
  type CreateTaskRequest,
  type CreateProposalResponse,
  type CreateTaskResponse,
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
