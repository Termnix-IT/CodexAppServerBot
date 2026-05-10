import { CodexTransportError } from "./transport.js";
import type { CodexNotificationHandler, CodexTransport, InitializeResult } from "./types.js";

export class WsCodexTransport implements CodexTransport {
  constructor(private readonly url: string) {}

  async start(): Promise<void> {
    throw new CodexTransportError(`WebSocket Codex transport is not implemented yet: ${this.url}`);
  }

  async send<TResult = unknown, TParams = unknown>(_method: string, _params: TParams): Promise<TResult> {
    throw new CodexTransportError(`WebSocket Codex transport is not implemented yet: ${this.url}`);
  }

  async initialize(): Promise<InitializeResult> {
    throw new CodexTransportError(`WebSocket Codex transport is not implemented yet: ${this.url}`);
  }

  onNotification(_handler: CodexNotificationHandler): () => void {
    return () => undefined;
  }

  async stop(): Promise<void> {
    return;
  }
}
