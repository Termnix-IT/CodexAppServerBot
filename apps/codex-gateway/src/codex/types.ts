export type CodexRequestId = number;

export interface CodexResponse<TResult = unknown> {
  id: CodexRequestId;
  result?: TResult;
  error?: {
    code?: string | number;
    message: string;
    data?: unknown;
  };
}

export interface CodexTransport {
  start(): Promise<void>;
  send<TResult = unknown, TParams = unknown>(method: string, params: TParams): Promise<TResult>;
  initialize(): Promise<InitializeResult>;
  onNotification(handler: CodexNotificationHandler): () => void;
  stop(): Promise<void>;
}

export interface CodexNotification<TParams = unknown> {
  method: string;
  params: TParams;
}

export type CodexNotificationHandler = (notification: CodexNotification) => void;

export interface InitializeResult {
  userAgent: string;
  codexHome: string;
  platformFamily: string;
  platformOs: string;
}
