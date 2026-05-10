import type { CodexTransport } from "./types.js";

export type { CodexTransport } from "./types.js";

export class CodexTransportError extends Error {
  constructor(
    message: string,
    readonly cause?: unknown
  ) {
    super(message);
  }
}
