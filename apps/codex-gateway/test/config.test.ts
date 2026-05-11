import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { afterEach, describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "../src/config.js";

describe("loadConfig workspace path", () => {
  const tempPaths: string[] = [];

  afterEach(() => {
    for (const path of tempPaths.splice(0)) {
      rmSync(path, { recursive: true, force: true });
    }
  });

  it("resolves WORKSPACE_PATH to an absolute path", () => {
    const config = loadConfig({
      WORKSPACE_PATH: ".",
      REQUIRE_WORKSPACE_PATH_EXISTS: "false"
    });

    expect(config.workspacePath).not.toBe(".");
  });

  it("can require WORKSPACE_PATH to exist as a directory", () => {
    const root = mkdtempSync(join(tmpdir(), "codex-gateway-"));
    tempPaths.push(root);
    const workspace = join(root, "workspace");
    mkdirSync(workspace);

    expect(loadConfig({ WORKSPACE_PATH: workspace, REQUIRE_WORKSPACE_PATH_EXISTS: "true" }).workspacePath).toBe(workspace);
  });

  it("rejects a missing required WORKSPACE_PATH", () => {
    const root = mkdtempSync(join(tmpdir(), "codex-gateway-"));
    tempPaths.push(root);

    expect(() => loadConfig({ WORKSPACE_PATH: join(root, "missing"), REQUIRE_WORKSPACE_PATH_EXISTS: "true" })).toThrow(ConfigError);
  });

  it("rejects a required WORKSPACE_PATH that is a file", () => {
    const root = mkdtempSync(join(tmpdir(), "codex-gateway-"));
    tempPaths.push(root);
    const filePath = join(root, "workspace.txt");
    writeFileSync(filePath, "");

    expect(() => loadConfig({ WORKSPACE_PATH: filePath, REQUIRE_WORKSPACE_PATH_EXISTS: "true" })).toThrow(ConfigError);
  });

  it("loads WebSocket transport settings", () => {
    const config = loadConfig({
      CODEX_TRANSPORT: "ws",
      CODEX_APP_SERVER_WS_URL: "ws://127.0.0.1:4567"
    });

    expect(config.codexTransport).toBe("ws");
    expect(config.codexAppServerWsUrl).toBe("ws://127.0.0.1:4567");
  });

  it("rejects unsupported transport names", () => {
    expect(() => loadConfig({ CODEX_TRANSPORT: "http" })).toThrow(ConfigError);
  });

  it("loads configured export targets as absolute paths", () => {
    const root = mkdtempSync(join(tmpdir(), "codex-gateway-"));
    tempPaths.push(root);
    const target = join(root, "target");
    mkdirSync(target);

    expect(loadConfig({ EXPORT_TARGETS: `main=${target}` }).exportTargets).toEqual({
      main: target
    });
  });

  it("rejects export targets that do not exist", () => {
    const root = mkdtempSync(join(tmpdir(), "codex-gateway-"));
    tempPaths.push(root);

    expect(() => loadConfig({ EXPORT_TARGETS: `main=${join(root, "missing")}` })).toThrow(ConfigError);
  });
});
