import type { CreateProposalRequest, Task } from "@codex-app-server-bot/shared";
import { CodexTransportError, type CodexTransport } from "./transport.js";
import type { CodexNotification } from "./types.js";

interface ProposalServiceOptions {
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
        diff: string;
      }>;
    }
  | {
      type: string;
      [key: string]: unknown;
    };

export class CodexProposalService {
  constructor(private readonly options: ProposalServiceOptions) {}

  async generateProposal(task: Task, revisionPrompt?: string): Promise<CreateProposalRequest> {
    const thread = await this.options.transport.send<ThreadStartResult>("thread/start", {
      cwd: this.options.workspacePath,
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
          text: buildProposalPrompt(task.prompt, revisionPrompt),
          text_elements: []
        }
      ],
      cwd: this.options.workspacePath,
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

    const finalText = extractFinalAgentMessage(completed.turn.items);
    const patchText = extractPatchText(completed.turn.items, finalText);

    return {
      summary: summarizeFinalMessage(finalText),
      patchText,
      patchTruncated: false,
      proposedCommands: extractCommands(finalText)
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

function buildProposalPrompt(prompt: string, revisionPrompt?: string): string {
  const lines = [
    "あなたは Discord 経由の開発補助 Bot のために変更提案を作成します。",
    "重要: workspace のファイルは編集しないでください。shell command も実行しないでください。",
    "変更が必要な場合は、必ず unified diff だけを markdown の diff code block で提示してください。",
    "diff code block は `diff --git ...` で始めてください。",
    "変更不要、または情報不足で diff を作れない場合は、その理由と追加で必要な情報を短く説明してください。",
    "必要な test/build command があれば、diff code block の後に powershell code block で提示してください。",
    "",
    "依頼内容:",
    prompt
  ];

  if (revisionPrompt) {
    lines.push("", "追加の修正指示:", revisionPrompt);
  }

  return lines.join("\n");
}

function extractFinalAgentMessage(items: Array<ThreadItem>): string {
  const messages = items.filter((item): item is Extract<ThreadItem, { type: "agentMessage" }> => item.type === "agentMessage");
  return messages.at(-1)?.text ?? "";
}

function extractPatchText(items: Array<ThreadItem>, text: string): string {
  const fileChangeDiffs = items
    .filter((item): item is Extract<ThreadItem, { type: "fileChange" }> => item.type === "fileChange")
    .flatMap((item) => item.changes.map((change) => change.diff.trim()).filter(Boolean));

  if (fileChangeDiffs.length > 0) {
    return fileChangeDiffs.join("\n\n");
  }

  const diffBlock = /```diff\s*([\s\S]*?)```/i.exec(text);
  const patchText = diffBlock?.[1]?.trim() ?? "";
  if (patchText && looksLikeUnifiedDiff(patchText)) {
    return patchText;
  }

  return "";
}

function looksLikeUnifiedDiff(text: string): boolean {
  return /^diff --git\s/m.test(text) || /^---\s+\S+/m.test(text) || /^\+\+\+\s+\S+/m.test(text);
}

function summarizeFinalMessage(text: string): string {
  const firstNonEmptyLine = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line && !line.startsWith("```"));

  if (!firstNonEmptyLine) {
    return "Codex generated a proposal.";
  }

  return firstNonEmptyLine.length > 300 ? `${firstNonEmptyLine.slice(0, 297)}...` : firstNonEmptyLine;
}

function extractCommands(text: string): Array<{ command: string; reason?: string }> {
  const commands: Array<{ command: string; reason?: string }> = [];
  const blockPattern = /```(?:powershell|pwsh|bash|sh|shell|text)?\s*([\s\S]*?)```/gi;

  for (const match of text.matchAll(blockPattern)) {
    const body = match[1]?.trim();
    if (!body || body.startsWith("diff --git")) {
      continue;
    }

    for (const line of body.split(/\r?\n/)) {
      const command = line.trim();
      if (command) {
        commands.push({ command });
      }
    }
  }

  return commands;
}
