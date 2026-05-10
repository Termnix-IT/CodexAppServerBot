import { loadConfig } from "./config.js";
import { CodexProposalService } from "./codex/proposalService.js";
import { StdioCodexTransport } from "./codex/stdioTransport.js";
import { openDatabase } from "./db/database.js";
import { loadEnv } from "./env.js";
import { Repository } from "./db/repository.js";
import { buildServer } from "./http/server.js";

loadEnv();
const config = loadConfig();
const db = openDatabase(config.databasePath);
const repository = new Repository(db);
const codexTransport = new StdioCodexTransport({
  command: config.codexCommand,
  requestTimeoutMs: config.codexRequestTimeoutMs
});
const proposalService = new CodexProposalService({
  transport: codexTransport,
  workspacePath: config.workspacePath,
  turnTimeoutMs: config.codexTurnTimeoutMs
});
const server = buildServer({
  repository,
  codexTransport,
  proposalService,
  workspacePath: config.workspacePath,
  commandAllowlist: config.commandAllowlist,
  commandTimeoutMs: config.commandTimeoutMs
});

async function shutdown(): Promise<void> {
  await server.close();
  await codexTransport.stop();
  db.close();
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
