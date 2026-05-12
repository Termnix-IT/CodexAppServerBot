# AGENTS.md

## Project Overview

- This repository is for a personal Discord Bot that uses CodexAppServer as a development assistant.
- The project has an initial MVP implementation for Discord-driven read-only ask/plan responses, read-only implementation proposals, approval-gated Codex implementation execution, proposal detail inspection, legacy patch application, legacy command execution, revision, task status/log inspection, fixed-workspace folder operations, project alias targeting under the fixed workspace root, and export plan display/approval/application.
- `設計メモ.md` is an uncommitted roadmap note for future implementation ideas, not the source of truth for implemented behavior.
- User-facing discussion and documentation should be Japanese by default.
- Keep code, commands, paths, API names, JSON keys, package names, and other technical identifiers in English.

## Current Repository State

- `設計メモ.md`: local roadmap notes for remaining/future work. It is intentionally not part of the current commit set.
- `README.md`: project overview, setup, environment variables, and local operation notes.
- `.env.example`: local environment variable template. Do not commit `.env`.
- `.env.docker.example`: Docker Compose environment variable template. Do not commit `.env.docker`.
- `Dockerfile`, `docker-compose.yml`, `.dockerignore`: Docker deployment files for separated Bot / Gateway / Codex app-server services. Docker Compose mounts `WORKSPACE_HOST_PATH` into containers as `/workspace`, passes `EXPORT_TARGETS` to the Gateway, and passes `DEFAULT_EXPORT_TARGET` to the Bot.
- `package.json`, `pnpm-workspace.yaml`, and `tsconfig.base.json`: workspace-level TypeScript project setup.
- `packages/shared/`: shared TypeScript types and zod schemas.
- `apps/codex-gateway/`: Fastify API, SQLite repository, Codex stdio transport, proposal generation, patch application, allowlisted command execution, task logs/status, and workspace tree/project-folder APIs.
- `apps/discord-bot/`: Discord slash commands, approval buttons, revise modal, workspace commands, and Gateway client.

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
- `apps/discord-bot/src/commands/codex.ts`: `/codex ask`, `/codex plan`, `/codex propose`, `/codex status`, `/codex proposal`, `/codex logs`, `/codex diff`, `/codex workspace`, `/codex workspace-create`, and `/codex export-plan` slash command definitions.
- `apps/discord-bot/src/gateway/client.ts`: typed HTTP client for the Gateway API.
- `apps/discord-bot/src/interactions/approvalButtons.ts`: Discord approval button custom IDs and approval API calls.
- `apps/discord-bot/src/env.ts`: loads `.env` by walking up parent directories from the package cwd.
- `apps/codex-gateway/`: task API, approval state, SQLite storage, Codex transport, patch application, command execution, workspace tree, and workspace project-folder creation.
- `apps/codex-gateway/src/codex/`: Codex transport interface, `stdio` implementation, read-only answer generation, and proposal generation.
- `apps/codex-gateway/src/codex/answerService.ts`: creates read-only Codex answer turns for `/codex ask` and `/codex plan`, without creating patch proposals.
- `apps/codex-gateway/src/codex/proposalService.ts`: creates read-only implementation proposal turns for `/codex propose`.
- `apps/codex-gateway/src/codex/implementationService.ts`: runs approved implementation turns by passing the original task prompt to Codex with workspace write access.
- `apps/codex-gateway/src/patch/applyPatch.ts`: applies approved unified diffs with `git apply --check` followed by `git apply`.
- `apps/codex-gateway/src/commands/runCommands.ts`: runs proposed commands only when they are included in the configured allowlist.
- `apps/codex-gateway/src/env.ts`: loads `.env` by walking up parent directories from the package cwd.
- `packages/shared/`: shared TypeScript types and zod schemas for tasks, proposals, approvals, and API payloads.

## Design Constraints

- Discord Bot and Codex Gateway should both be implemented in TypeScript.
- Local MVP transport should use `codex app-server --listen stdio://` via child process.
- Docker-oriented transport uses `CODEX_TRANSPORT=ws` and `CODEX_APP_SERVER_WS_URL` for `ws://` Codex app-server connections.
- Docker Compose uses `WORKSPACE_HOST_PATH` as the host bind mount for container `/workspace`; the tracked default is `./workspace`, while local absolute paths should stay in ignored `.env.docker`.
- The Docker `codex-app-server` image installs `bubblewrap` for Codex sandbox support.
- Keep Codex transport behind an interface so `stdio` and `ws` can be swapped by config.
- Initial workspace support is one fixed workspace root with `WORKSPACE_ID=default` and `WORKSPACE_PATH`.
- New work should stay under the fixed workspace root. `/codex workspace-create` may create project folders directly under that root.
- Multiple project folders are supported through task `projectAlias`; do not allow arbitrary paths.
- Gateway and Bot run from package directories during `pnpm --filter ... dev`, so `.env` loading must continue to work from nested cwd.

## Safety And Approval Rules

- Do not run implementation turns before an explicit Discord approval flow exists.
- `/codex propose` should create a read-only implementation proposal, not a Gateway-managed command list.
- If a patch is too long for Discord, store the full patch server-side and show a summary plus `proposal_id`.
- Shell commands must be approval-gated.
- Use an allowlist for shell commands in the MVP.
- Do not include `git push`, deploy operations, or secret display in the MVP.
- `/codex export-plan` may copy files only through the explicit `Approve Export` button and only to configured `EXPORT_TARGETS`.
- Export apply must not overwrite conflicting target files; differing existing files must stop the export as conflicts.
- Truncated export plans must not expose apply buttons and must be rejected by Gateway approval/apply endpoints because their stored file list is incomplete.
- Only the original Discord requester should be able to approve, reject, or revise a proposal.
- Implementation execution must only happen after task and proposal status are both `approved`.
- Patch application must only happen after task and proposal status are both `approved`.
- Patch application must reject unified diff paths that are absolute or escape `WORKSPACE_PATH`.
- Task `projectAlias` must resolve to an existing directory directly under `WORKSPACE_PATH`.
- Proposed command execution must only happen after the proposal has been applied.
- Revise should reject the previous proposal and create a new `waiting_approval` proposal from the additional instruction.
- Legacy `Approve Patch & Test` must apply the patch first, then run only the proposal commands accepted by `COMMAND_ALLOWLIST`.
- Empty patch proposals must not expose patch approval buttons, and the Gateway must reject patch approval for proposals without patch text.
- Gateway responses and logs that can reach Discord must redact token / secret-like values before storage or display.
- Workspace folder creation must remain constrained to safe project names under `WORKSPACE_PATH`.

## Coding Conventions

- Use English names for executable/imported code files, modules, scripts, config files, and build files.
- Prefer Japanese names for reference documents meant primarily for the user, such as `設計メモ.md`.
- Keep technical identifiers inside Japanese documents in their original English form.
- Keep Discord-visible user text Japanese unless there is a clear reason to use English command/API identifiers.

## Key Commands

- `corepack pnpm install`: install workspace dependencies.
- `corepack pnpm build`: build all workspace packages.
- `corepack pnpm typecheck`: typecheck all workspace packages.
- `corepack pnpm test`: run tests for all workspace packages.
- `corepack pnpm dev:gateway`: run the Codex Gateway dev server.
- `corepack pnpm dev:bot`: register Discord commands and run the Discord Bot.
- `docker compose --env-file .env.docker up --build`: build and run separated Docker services.
- `docker compose --env-file .env.docker exec codex-app-server sh`: enter the Codex app-server container for CLI authentication or inspection.
- `.env.example`: environment variable template for local operation.
- `.env.docker.example`: environment variable template for Docker Compose operation.
- `REQUIRE_WORKSPACE_PATH_EXISTS=true`: optional Gateway startup check that requires `WORKSPACE_PATH` to exist and be a directory.
- `CODEX_TRANSPORT=stdio|ws`: selects child-process stdio or WebSocket Codex app-server transport.
- `EXPORT_TARGETS=label=path,...`: fixed export target allowlist used by `/codex export-plan` approval flow.
- `DEFAULT_EXPORT_TARGET=<label>`: optional Bot default target label used by the post-implementation Export plan button.

Gateway smoke checks:

```text
GET /health
GET /codex/health
```

Main Discord commands:

```text
/codex propose
/codex ask
/codex plan
/codex status
/codex proposal
/codex logs
/codex diff
/codex workspace
/codex workspace-create
/codex export-plan
```

## Agent Workflow Notes

- Treat current source code and `README.md` as the source of truth for implemented behavior.
- Treat `設計メモ.md` as a local roadmap note for future work. Do not assume it describes shipped behavior.
- If implemented behavior changes, update `README.md` and this file together. Update `設計メモ.md` only when future-work planning changes.
- Before editing, check `git status --short` and preserve unrelated user changes.
- Do not commit, push, install dependencies, or run network-dependent setup unless the user asks or approves.
- Never print `.env` or Discord token values in chat or logs.
- When testing Discord login or command registration, redact token and bot tag values from shared output.
