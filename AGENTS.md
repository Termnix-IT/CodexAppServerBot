# AGENTS.md

## Project Overview

- This repository is for a personal Discord Bot that uses CodexAppServer as a development assistant.
- The project has an initial MVP implementation for Discord-driven Codex proposal, approval, patch application, command execution, and revision flows.
- The agreed design is documented in `設計メモ.md`.
- User-facing discussion and documentation should be Japanese by default.
- Keep code, commands, paths, API names, JSON keys, package names, and other technical identifiers in English.

## Current Repository State

- `設計メモ.md`: design notes and MVP specification.
- `README.md`: project overview, setup, environment variables, and local operation notes.
- `.env.example`: local environment variable template. Do not commit `.env`.
- `package.json`, `pnpm-workspace.yaml`, and `tsconfig.base.json`: workspace-level TypeScript project setup.
- `packages/shared/`: shared TypeScript types and zod schemas.
- `apps/codex-gateway/`: Fastify API, SQLite repository, Codex stdio transport, proposal generation, patch application, and allowlisted command execution.
- `apps/discord-bot/`: Discord slash command, approval buttons, revise modal, and Gateway client.

## Stack

- `pnpm workspace`
- `TypeScript`
- `discord.js`
- `Fastify`
- `better-sqlite3`
- `zod`
- `tsx`
- `vitest`

Use `corepack pnpm install` in a fresh checkout.

## Repository Structure

```text
apps/
  discord-bot/
  codex-gateway/
packages/
  shared/
```

- `apps/discord-bot/`: Discord commands, interactions, and message formatting.
- `apps/discord-bot/src/commands/codex.ts`: `/codex propose` slash command definition.
- `apps/discord-bot/src/gateway/client.ts`: typed HTTP client for the Gateway API.
- `apps/discord-bot/src/interactions/approvalButtons.ts`: Discord approval button custom IDs and approval API calls.
- `apps/discord-bot/src/env.ts`: loads `.env` by walking up parent directories from the package cwd.
- `apps/codex-gateway/`: task API, approval state, SQLite storage, Codex transport, patch application, command execution.
- `apps/codex-gateway/src/codex/`: Codex transport interface and `stdio` implementation.
- `apps/codex-gateway/src/codex/proposalService.ts`: creates read-only Codex proposal turns and extracts diff/code blocks into proposals.
- `apps/codex-gateway/src/patch/applyPatch.ts`: applies approved unified diffs with `git apply --check` followed by `git apply`.
- `apps/codex-gateway/src/commands/runCommands.ts`: runs proposed commands only when they are included in the configured allowlist.
- `apps/codex-gateway/src/env.ts`: loads `.env` by walking up parent directories from the package cwd.
- `packages/shared/`: shared TypeScript types and zod schemas for tasks, proposals, approvals, and API payloads.

## Design Constraints

- Discord Bot and Codex Gateway should both be implemented in TypeScript.
- MVP transport should use `codex app-server --listen stdio://` via child process.
- Docker-oriented future transport should support `ws://` Codex app-server connections.
- Keep Codex transport behind an interface so `stdio` and `ws` can be swapped by config.
- Initial workspace support is one fixed repo with `WORKSPACE_ID=default`.
- Preserve an extension path for multiple workspaces via `workspace_id` or `project_alias`.
- Gateway and Bot run from package directories during `pnpm --filter ... dev`, so `.env` loading must continue to work from nested cwd.

## Safety And Approval Rules

- Do not apply file edits before an explicit Discord approval flow exists.
- Patch proposals should be shown as Markdown `diff` code blocks where possible.
- If a patch is too long for Discord, store the full patch server-side and show a summary plus `proposal_id`.
- Shell commands must be approval-gated.
- Use an allowlist for shell commands in the MVP.
- Do not include `git push`, deploy operations, or secret display in the MVP.
- Only the original Discord requester should be able to approve, reject, or revise a proposal.
- Patch application must only happen after task and proposal status are both `approved`.
- Proposed command execution must only happen after the proposal has been applied.
- Revise should reject the previous proposal and create a new `waiting_approval` proposal from the additional instruction.
- `Approve Patch & Test` must apply the patch first, then run only the proposal commands accepted by `COMMAND_ALLOWLIST`.

## Coding Conventions

- Use English names for executable/imported code files, modules, scripts, config files, and build files.
- Prefer Japanese names for reference documents meant primarily for the user, such as `設計メモ.md`.
- Keep technical identifiers inside Japanese documents in their original English form.
- Avoid introducing implementation frameworks or dependencies that contradict `設計メモ.md` without updating the design first.
- Keep Discord-visible user text Japanese unless there is a clear reason to use English command/API identifiers.

## Key Commands

- `corepack pnpm install`: install workspace dependencies.
- `corepack pnpm build`: build all workspace packages.
- `corepack pnpm typecheck`: typecheck all workspace packages.
- `corepack pnpm test`: run tests for all workspace packages.
- `corepack pnpm dev:gateway`: run the Codex Gateway dev server.
- `corepack pnpm dev:bot`: register Discord commands and run the Discord Bot.
- `.env.example`: environment variable template for local operation.

Gateway smoke checks:

```text
GET /health
GET /codex/health
```

Main Discord command:

```text
/codex propose
```

## Agent Workflow Notes

- Treat `設計メモ.md` as the source of truth for product intent, but prefer current source code for implemented behavior.
- If implementation choices change, update `設計メモ.md`, `README.md`, and this file together.
- Before editing, check `git status --short` and preserve unrelated user changes.
- Do not commit, push, install dependencies, or run network-dependent setup unless the user asks or approves.
- Never print `.env` or Discord token values in chat or logs.
- When testing Discord login or command registration, redact token and bot tag values from shared output.
