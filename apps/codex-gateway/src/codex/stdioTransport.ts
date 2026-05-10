import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { createInterface, type Interface } from "node:readline";
import { CodexTransportError } from "./transport.js";
import type {
  CodexNotification,
  CodexNotificationHandler,
  CodexRequestId,
  CodexResponse,
  CodexTransport,
  InitializeResult
} from "./types.js";

interface PendingRequest {
  resolve: (result: unknown) => void;
  reject: (error: Error) => void;
  timeout: NodeJS.Timeout;
}

interface StdioCodexTransportOptions {
  command?: string;
  args?: string[];
  requestTimeoutMs?: number;
}

export class StdioCodexTransport implements CodexTransport {
  private child: ChildProcessWithoutNullStreams | undefined;
  private stdoutLines: Interface | undefined;
  private startPromise: Promise<void> | undefined;
  private nextRequestId: CodexRequestId = 1;
  private initializePromise: Promise<InitializeResult> | undefined;
  private initializeResult: InitializeResult | undefined;
  private readonly recentStderr: string[] = [];
  private readonly pending = new Map<CodexRequestId, PendingRequest>();
  private readonly notificationHandlers = new Set<CodexNotificationHandler>();

  constructor(private readonly options: StdioCodexTransportOptions = {}) {}

  async start(): Promise<void> {
    if (this.child) {
      if (this.startPromise) {
        await this.startPromise;
      }
      return;
    }

    const command = this.options.command ?? "codex";
    const args = this.options.args ?? ["app-server", "--listen", "stdio://"];
    this.recentStderr.length = 0;
    const child = spawn(command, args, {
      stdio: ["pipe", "pipe", "pipe"]
    });

    this.child = child;
    this.stdoutLines = createInterface({
      input: child.stdout,
      crlfDelay: Infinity
    });

    this.stdoutLines.on("line", (line) => this.handleStdoutLine(line));
    child.stderr.on("data", (chunk: Buffer) => this.handleStderr(chunk));
    this.startPromise = new Promise<void>((resolve, reject) => {
      child.once("spawn", () => {
        this.startPromise = undefined;
        resolve();
      });

      child.once("error", (error) => {
        const transportError = new CodexTransportError("Codex app-server failed to start.", error);
        this.startPromise = undefined;
        if (this.child === child) {
          this.resetChild(transportError);
        }
        reject(transportError);
      });
    });

    child.once("exit", (code, signal) => {
      const transportError = new CodexTransportError(
        `Codex app-server exited. code=${code ?? "null"} signal=${signal ?? "null"}`
      );
      this.startPromise = undefined;
      if (this.child === child) {
        this.clearChildState();
        this.rejectAll(transportError);
      }
    });

    await this.startPromise;
  }

  async initialize(): Promise<InitializeResult> {
    if (this.initializeResult) {
      return this.initializeResult;
    }

    this.initializePromise ??= this.sendInitialize();

    try {
      this.initializeResult = await this.initializePromise;
      return this.initializeResult;
    } catch (error) {
      this.initializePromise = undefined;
      throw error;
    }
  }

  async send<TResult = unknown, TParams = unknown>(method: string, params: TParams): Promise<TResult> {
    if (method !== "initialize") {
      await this.initialize();
    }

    return this.sendRaw<TResult, TParams>(method, params);
  }

  private async sendInitialize(): Promise<InitializeResult> {
    const result = await this.sendRaw<InitializeResult>("initialize", {
      clientInfo: {
        name: "codex-app-server-bot",
        title: "CodexAppServerBot",
        version: "0.1.0"
      },
      capabilities: {
        experimentalApi: true
      }
    });

    this.sendNotification({
      method: "initialized"
    });

    return result;
  }

  private async sendRaw<TResult = unknown, TParams = unknown>(method: string, params: TParams): Promise<TResult> {
    await this.start();

    if (!this.child) {
      throw new CodexTransportError("Codex app-server is not running.");
    }

    const id = this.nextRequestId++;
    const request = { method, id, params };
    const requestTimeoutMs = this.options.requestTimeoutMs ?? 10000;

    const result = new Promise<TResult>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        const error = new CodexTransportError(this.formatTimeoutMessage(method));
        this.resetChild(error);
        reject(error);
      }, requestTimeoutMs);

      this.pending.set(id, {
        resolve: (value) => resolve(value as TResult),
        reject,
        timeout
      });
    });

    this.child.stdin.write(`${JSON.stringify(request)}\n`);
    return result;
  }

  private sendNotification(notification: { method: string; params?: unknown }): void {
    if (!this.child) {
      throw new CodexTransportError("Codex app-server is not running.");
    }

    this.child.stdin.write(`${JSON.stringify(notification)}\n`);
  }

  onNotification(handler: CodexNotificationHandler): () => void {
    this.notificationHandlers.add(handler);
    return () => {
      this.notificationHandlers.delete(handler);
    };
  }

  async stop(): Promise<void> {
    if (!this.child) {
      return;
    }

    const child = this.child;
    this.clearChildState();
    child.kill();
    this.rejectAll(new CodexTransportError("Codex app-server was stopped."));
  }

  private handleStdoutLine(line: string): void {
    if (!line.trim()) {
      return;
    }

    let message: unknown;
    try {
      message = JSON.parse(line);
    } catch (error) {
      this.rejectAll(new CodexTransportError(`Invalid JSON from Codex app-server: ${line}`, error));
      return;
    }

    if (!isCodexResponse(message)) {
      if (isCodexNotification(message)) {
        for (const handler of this.notificationHandlers) {
          handler(message);
        }
      }
      return;
    }

    const pending = this.pending.get(message.id);
    if (!pending) {
      return;
    }

    clearTimeout(pending.timeout);
    this.pending.delete(message.id);

    if (message.error) {
      pending.reject(new CodexTransportError(message.error.message, message.error));
      return;
    }

    pending.resolve(message.result);
  }

  private handleStderr(chunk: Buffer): void {
    const text = chunk.toString().trim();
    if (text) {
      this.recentStderr.push(text);
      this.recentStderr.splice(0, Math.max(0, this.recentStderr.length - 5));
      console.warn(text);
    }
  }

  private formatTimeoutMessage(method: string): string {
    const message = `Codex request timed out: ${method}`;
    if (this.recentStderr.length === 0) {
      return message;
    }

    return `${message}\nRecent Codex stderr:\n${this.recentStderr.join("\n")}`;
  }

  private resetChild(error: Error): void {
    const child = this.child;
    this.clearChildState();
    if (child && !child.killed) {
      child.kill();
    }
    this.rejectAll(error);
  }

  private clearChildState(): void {
    this.child = undefined;
    this.startPromise = undefined;
    this.initializePromise = undefined;
    this.initializeResult = undefined;
    this.stdoutLines?.close();
    this.stdoutLines = undefined;
  }

  private rejectAll(error: Error): void {
    for (const [id, pending] of this.pending.entries()) {
      clearTimeout(pending.timeout);
      pending.reject(error);
      this.pending.delete(id);
    }
  }
}

function isCodexResponse(value: unknown): value is CodexResponse {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as { id?: unknown; result?: unknown; error?: unknown };
  return typeof candidate.id === "number" && ("result" in candidate || "error" in candidate);
}

function isCodexNotification(value: unknown): value is CodexNotification {
  if (!value || typeof value !== "object") {
    return false;
  }

  const candidate = value as { method?: unknown; params?: unknown };
  return typeof candidate.method === "string" && "params" in candidate;
}
