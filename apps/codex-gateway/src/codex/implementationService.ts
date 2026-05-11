import type { Task } from "@codex-app-server-bot/shared";
import { CodexTransportError, type CodexTransport } from "./transport.js";
import type { CodexNotification } from "./types.js";

interface ImplementationServiceOptions {
  transport: CodexTransport;
  workspacePath: string;
  turnTimeoutMs: number;
}

interface ThreadStartResult {
  thread: {
    id: string;
  };
}

interface TurnStartResult {
  turn: {
    id: string;
  };
}

interface TurnCompletedParams {
  threadId: string;
  turn: {
    id: string;
    status: "completed" | "interrupted" | "failed" | "inProgress";
    error: {
      message: string;
    } | null;
    items: Array<ThreadItem>;
  };
}

type ThreadItem =
  | {
      type: "agentMessage";
      text: string;
    }
  | {
      type: "fileChange";
      changes: Array<{
        path: string;
        diff?: string;
      }>;
    }
  | {
      type: string;
      [key: string]: unknown;
    };

export interface CodexImplementationResult {
  output: string;
  changedFiles: string[];
}

export class CodexImplementationService {
  constructor(private readonly options: ImplementationServiceOptions) {}

  async runImplementation(task: Task, cwd = this.options.workspacePath): Promise<CodexImplementationResult> {
    const thread = await this.options.transport.send<ThreadStartResult>("thread/start", {
      cwd,
      approvalPolicy: "never",
      approvalsReviewer: "user",
      sandbox: "workspace-write",
      ephemeral: true,
      threadSource: "user",
      experimentalRawEvents: false,
      persistExtendedHistory: false
    });

    const turn = await this.options.transport.send<TurnStartResult>("turn/start", {
      threadId: thread.thread.id,
      input: [
        {
          type: "text",
          text: buildImplementationPrompt(task.prompt),
          text_elements: []
        }
      ],
      cwd,
      approvalPolicy: "never",
      sandboxPolicy: {
        type: "workspaceWrite",
        networkAccess: false
      }
    });

    const completed = await this.waitForTurnCompleted(thread.thread.id, turn.turn.id);
    if (completed.turn.status !== "completed") {
      throw new CodexTransportError(
        completed.turn.error?.message ?? `Codex turn did not complete successfully: ${completed.turn.status}`
      );
    }

    return {
      output: extractFinalAgentMessage(completed.turn.items).trim() || "Codex implementation completed.",
      changedFiles: extractChangedFiles(completed.turn.items)
    };
  }

  private async waitForTurnCompleted(threadId: string, turnId: string): Promise<TurnCompletedParams> {
    return new Promise<TurnCompletedParams>((resolve, reject) => {
      const timeout = setTimeout(() => {
        unsubscribe();
        reject(new CodexTransportError(`Timed out waiting for Codex turn completion: ${turnId}`));
      }, this.options.turnTimeoutMs);

      const unsubscribe = this.options.transport.onNotification((notification: CodexNotification) => {
        if (notification.method !== "turn/completed") {
          return;
        }

        const params = notification.params as TurnCompletedParams;
        if (params.threadId !== threadId || params.turn.id !== turnId) {
          return;
        }

        clearTimeout(timeout);
        unsubscribe();
        resolve(params);
      });
    });
  }
}

function buildImplementationPrompt(prompt: string): string {
  return [
    "あなたは Discord 経由で依頼された実装作業を担当します。",
    "workspace 内で必要なファイル編集と検証を行ってください。",
    "git push、deploy、secret 表示は行わないでください。",
    "作業完了後、変更内容、実行した検証、残る注意点を短く報告してください。",
    "",
    "依頼内容:",
    prompt
  ].join("\n");
}

function extractFinalAgentMessage(items: Array<ThreadItem>): string {
  const messages = items.filter((item): item is Extract<ThreadItem, { type: "agentMessage" }> => item.type === "agentMessage");
  return messages.at(-1)?.text ?? "";
}

function extractChangedFiles(items: Array<ThreadItem>): string[] {
  const paths = items
    .filter((item): item is Extract<ThreadItem, { type: "fileChange" }> => item.type === "fileChange")
    .flatMap((item) => item.changes.map((change) => change.path).filter(Boolean));

  return [...new Set(paths)].sort((left, right) => left.localeCompare(right));
}
