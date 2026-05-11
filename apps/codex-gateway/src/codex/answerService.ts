import type { Task } from "@codex-app-server-bot/shared";
import { CodexTransportError, type CodexTransport } from "./transport.js";
import type { CodexNotification } from "./types.js";

interface AnswerServiceOptions {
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
      type: string;
      [key: string]: unknown;
    };

export class CodexAnswerService {
  constructor(private readonly options: AnswerServiceOptions) {}

  async generateAnswer(task: Task, cwd = this.options.workspacePath): Promise<string> {
    const thread = await this.options.transport.send<ThreadStartResult>("thread/start", {
      cwd,
      approvalPolicy: "never",
      approvalsReviewer: "user",
      sandbox: "read-only",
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
          text: buildAnswerPrompt(task.mode, task.prompt),
          text_elements: []
        }
      ],
      cwd,
      approvalPolicy: "never",
      sandboxPolicy: {
        type: "readOnly",
        networkAccess: false
      }
    });

    const completed = await this.waitForTurnCompleted(thread.thread.id, turn.turn.id);
    if (completed.turn.status !== "completed") {
      throw new CodexTransportError(
        completed.turn.error?.message ?? `Codex turn did not complete successfully: ${completed.turn.status}`
      );
    }

    const answer = extractFinalAgentMessage(completed.turn.items).trim();
    return answer || "Codex から回答本文を取得できませんでした。";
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

function buildAnswerPrompt(mode: Task["mode"], prompt: string): string {
  if (mode === "plan") {
    return [
      "あなたは Discord 経由の開発補助 Bot のために実装計画を作成します。",
      "重要: workspace のファイルは編集しないでください。shell command も実行しないでください。",
      "read-only で調査し、回答だけを返してください。diff や patch は作らないでください。",
      "出力は次の見出しに寄せてください: 概要、変更候補ファイル、実装手順、リスク、検証コマンド候補。",
      "",
      "依頼内容:",
      prompt
    ].join("\n");
  }

  return [
    "あなたは Discord 経由の開発補助 Bot のために workspace について質問に答えます。",
    "重要: workspace のファイルは編集しないでください。shell command も実行しないでください。",
    "read-only で確認し、回答本文だけを返してください。diff や patch は作らないでください。",
    "",
    "質問:",
    prompt
  ].join("\n");
}

function extractFinalAgentMessage(items: Array<ThreadItem>): string {
  const messages = items.filter((item): item is Extract<ThreadItem, { type: "agentMessage" }> => item.type === "agentMessage");
  return messages.at(-1)?.text ?? "";
}
