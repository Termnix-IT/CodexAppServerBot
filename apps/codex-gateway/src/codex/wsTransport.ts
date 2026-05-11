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

interface WsCodexTransportOptions {
  url: string;
  requestTimeoutMs?: number;
}

interface WebSocketLike {
  readyState: number;
  onopen: (() => void) | null;
  onerror: ((event: unknown) => void) | null;
  onclose: ((event: { code?: number; reason?: string }) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  send(data: string): void;
  close(): void;
}

interface WebSocketConstructorLike {
  new (url: string): WebSocketLike;
  OPEN: number;
}

export class WsCodexTransport implements CodexTransport {
  private socket: WebSocketLike | undefined;
  private connectPromise: Promise<void> | undefined;
  private nextRequestId: CodexRequestId = 1;
  private initializePromise: Promise<InitializeResult> | undefined;
  private initializeResult: InitializeResult | undefined;
  private readonly pending = new Map<CodexRequestId, PendingRequest>();
  private readonly notificationHandlers = new Set<CodexNotificationHandler>();

  constructor(private readonly options: WsCodexTransportOptions) {}

  async start(): Promise<void> {
    if (this.socket && this.isOpen(this.socket)) {
      return;
    }

    if (this.connectPromise) {
      await this.connectPromise;
      return;
    }

    const WebSocketConstructor = getWebSocketConstructor();
    const socket = new WebSocketConstructor(this.options.url);
    this.socket = socket;

    this.connectPromise = new Promise<void>((resolve, reject) => {
      socket.onopen = () => {
        this.connectPromise = undefined;
        resolve();
      };

      socket.onerror = (event) => {
        const error = new CodexTransportError(`WebSocket Codex transport failed to connect: ${this.options.url}`, event);
        this.connectPromise = undefined;
        if (this.socket === socket) {
          this.clearSocketState();
        }
        reject(error);
      };
    });

    socket.onmessage = (event) => {
      void this.handleMessage(event.data);
    };
    socket.onclose = (event) => {
      const error = new CodexTransportError(
        `WebSocket Codex transport closed. code=${event.code ?? "unknown"} reason=${event.reason ?? ""}`.trim()
      );
      this.connectPromise = undefined;
      if (this.socket === socket) {
        this.clearSocketState();
        this.rejectAll(error);
      }
    };

    await this.connectPromise;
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

  onNotification(handler: CodexNotificationHandler): () => void {
    this.notificationHandlers.add(handler);
    return () => {
      this.notificationHandlers.delete(handler);
    };
  }

  async stop(): Promise<void> {
    const socket = this.socket;
    if (!socket) {
      return;
    }

    this.clearSocketState();
    socket.close();
    this.rejectAll(new CodexTransportError("WebSocket Codex transport was stopped."));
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

    if (!this.socket || !this.isOpen(this.socket)) {
      throw new CodexTransportError("WebSocket Codex transport is not connected.");
    }

    const id = this.nextRequestId++;
    const request = { method, id, params };
    const requestTimeoutMs = this.options.requestTimeoutMs ?? 10000;

    const result = new Promise<TResult>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new CodexTransportError(`Codex WebSocket request timed out: ${method}`));
      }, requestTimeoutMs);

      this.pending.set(id, {
        resolve: (value) => resolve(value as TResult),
        reject,
        timeout
      });
    });

    this.socket.send(JSON.stringify(request));
    return result;
  }

  private sendNotification(notification: { method: string; params?: unknown }): void {
    if (!this.socket || !this.isOpen(this.socket)) {
      throw new CodexTransportError("WebSocket Codex transport is not connected.");
    }

    this.socket.send(JSON.stringify(notification));
  }

  private async handleMessage(data: unknown): Promise<void> {
    let text: string;
    if (typeof data === "string") {
      text = data;
    } else if (data instanceof ArrayBuffer) {
      text = Buffer.from(data).toString("utf8");
    } else if (ArrayBuffer.isView(data)) {
      text = Buffer.from(data.buffer, data.byteOffset, data.byteLength).toString("utf8");
    } else if (data && typeof data === "object" && "text" in data && typeof data.text === "function") {
      text = await (data as { text(): Promise<string> }).text();
    } else {
      throw new CodexTransportError("Unsupported WebSocket message payload from Codex app-server.");
    }

    let message: unknown;
    try {
      message = JSON.parse(text);
    } catch (error) {
      this.rejectAll(new CodexTransportError(`Invalid JSON from Codex WebSocket app-server: ${text}`, error));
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

  private isOpen(socket: WebSocketLike): boolean {
    return socket.readyState === getWebSocketConstructor().OPEN;
  }

  private clearSocketState(): void {
    this.socket = undefined;
    this.connectPromise = undefined;
    this.initializePromise = undefined;
    this.initializeResult = undefined;
  }

  private rejectAll(error: Error): void {
    for (const [id, pending] of this.pending.entries()) {
      clearTimeout(pending.timeout);
      pending.reject(error);
      this.pending.delete(id);
    }
  }
}

function getWebSocketConstructor(): WebSocketConstructorLike {
  const constructor = (globalThis as { WebSocket?: WebSocketConstructorLike }).WebSocket;
  if (!constructor) {
    throw new CodexTransportError("Global WebSocket is not available in this Node.js runtime.");
  }

  return constructor;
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
