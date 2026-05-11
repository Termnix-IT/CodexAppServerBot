import { loadConfig } from "./config.js";
import { CodexAnswerService } from "./codex/answerService.js";
import { CodexImplementationService } from "./codex/implementationService.js";
import { CodexProposalService } from "./codex/proposalService.js";
import { StdioCodexTransport } from "./codex/stdioTransport.js";
import { WsCodexTransport } from "./codex/wsTransport.js";
import type { CodexTransport } from "./codex/transport.js";
import { openDatabase } from "./db/database.js";
import { loadEnv } from "./env.js";
import { Repository } from "./db/repository.js";
import { buildServer } from "./http/server.js";

loadEnv();
const config = loadConfig();
const db = openDatabase(config.databasePath);
const repository = new Repository(db);
const codexTransport = createCodexTransport(config);
const answerService = new CodexAnswerService({
  transport: codexTransport,
  workspacePath: config.workspacePath,
  turnTimeoutMs: config.codexTurnTimeoutMs
});
const proposalService = new CodexProposalService({
  transport: codexTransport,
  workspacePath: config.workspacePath,
  turnTimeoutMs: config.codexTurnTimeoutMs
});
const implementationService = new CodexImplementationService({
  transport: codexTransport,
  workspacePath: config.workspacePath,
  turnTimeoutMs: config.codexTurnTimeoutMs
});
const server = buildServer({
  repository,
  codexTransport,
  answerService,
  implementationService,
  proposalService,
  workspacePath: config.workspacePath,
  commandAllowlist: config.commandAllowlist,
  commandTimeoutMs: config.commandTimeoutMs,
  exportTargets: config.exportTargets
});

async function shutdown(): Promise<void> {
  await server.close();
  await codexTransport.stop();
  db.close();
}

function createCodexTransport(config: ReturnType<typeof loadConfig>): CodexTransport {
  if (config.codexTransport === "ws") {
    return new WsCodexTransport({
      url: config.codexAppServerWsUrl,
      requestTimeoutMs: config.codexRequestTimeoutMs
    });
  }

  return new StdioCodexTransport({
    command: config.codexCommand,
    requestTimeoutMs: config.codexRequestTimeoutMs
  });
}

process.once("SIGINT", () => {
  void shutdown().finally(() => {
    process.exit(0);
  });
});

process.once("SIGTERM", () => {
  void shutdown().finally(() => {
    process.exit(0);
  });
});

try {
  await server.listen({
    host: config.host,
    port: config.port
  });
} catch (error) {
  server.log.error(error);
  process.exitCode = 1;
}
