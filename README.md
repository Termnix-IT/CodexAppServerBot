# CodexAppServerBot

Discord から CodexAppServer を活用する、自分用の開発補助 Bot プロジェクトです。

出先で思いついた小さな開発アイデアを Discord 経由で Codex に渡し、変更案の作成、差分確認、承認後の patch 適用や test 実行までを扱うことを目指します。

## Status

現在は初期実装段階です。TypeScript monorepo の土台、共有 schema、Codex Gateway の task/proposal API から実装しています。

詳細な設計は [設計メモ.md](./設計メモ.md) を参照してください。

## MVP 方針

- Discord Bot と Codex Gateway はどちらも TypeScript で実装する
- package manager は `pnpm workspace` を使う予定
- Discord Bot は `discord.js` を使う予定
- Codex Gateway は `Fastify`, `better-sqlite3`, `zod` を使う予定
- 初期 MVP では `codex-gateway` が `codex app-server --listen stdio://` を child process として起動する
- 将来的な Docker 展開時に `ws://` 接続へ拡張する
- ファイル編集と shell command 実行は Discord 上の button 承認を必須にする

## Planned Architecture

```text
Discord
  ↓
discord-bot
  ↓ internal HTTP
codex-gateway
  ↓ stdio
codex app-server
  ↓
workspace
```

将来的な Docker 展開では、`discord-bot`, `codex-gateway`, `codex app-server` を分離する想定です。

## Planned Commands

```text
/codex ask      質問・相談
/codex plan     実装方針の作成
/codex propose  変更差分の提案
/codex status   task 状態確認
/codex logs     task log 確認
/codex workspace workspace folder 状況確認
/codex workspace-create workspace 直下に作業用 folder 作成
```

初期 MVP では `/codex propose`, `/codex status`, `/codex logs`, `/codex workspace`, `/codex workspace-create` を実装済みです。

## Approval Flow

```text
/codex propose <依頼内容>
  ↓
Codex が変更案を作成
  ↓
Discord に summary / diff / command を code block で表示
  ↓
[Approve Patch] [Approve Patch & Test] [Reject] [Revise]
  ↓
承認 action を Gateway に記録
```

現時点では `Approve Patch` で承認済み proposal の patch 適用、`Approve Patch & Test` で patch 適用後の allowlist command 実行、`Revise` で追加指示から新しい proposal を作る流れまで実装済みです。

## Planned Stack

```text
pnpm workspace
TypeScript
discord.js
Fastify
better-sqlite3
zod
tsx
vitest
```

## Commands

依存関係を install した後に利用する想定です。

```text
corepack pnpm install
corepack pnpm build
corepack pnpm typecheck
corepack pnpm test
corepack pnpm dev:gateway
corepack pnpm dev:bot
```

## Setup

1. 依存関係を install します。

```text
corepack pnpm install
```

2. `.env.example` を参考に `.env` を作成します。

```text
DISCORD_TOKEN=
DISCORD_CLIENT_ID=
DISCORD_GUILD_ID=
CODEX_GATEWAY_URL=http://127.0.0.1:3000
WORKSPACE_PATH=./workspace/project
DATABASE_PATH=./data/app.sqlite
CODEX_REQUEST_TIMEOUT_MS=60000
```

3. `WORKSPACE_PATH` に対象 repo を配置します。

初期 MVP は 1 repo 固定です。`WORKSPACE_PATH` は `git apply` と proposed command 実行の作業ディレクトリになります。

4. Gateway を起動します。

```text
corepack pnpm dev:gateway
```

5. 別 terminal で Bot を起動します。

```text
corepack pnpm dev:bot
```

Bot 起動時に slash command を登録します。開発中は `DISCORD_GUILD_ID` を設定すると guild-scoped registration になり、反映が速くなります。
`dev:gateway` / `dev:bot` は app package directory から実行されますが、起動時に親 directory をたどって repository root の `.env` を読み込みます。

## Smoke Checks

Gateway 単体の確認:

```text
curl http://127.0.0.1:3000/health
curl http://127.0.0.1:3000/codex/health
```

Discord からの確認:

```text
/codex propose prompt:README に短い説明を追加して
/codex status task_id:<Task ID>
/codex logs task_id:<Task ID>
/codex workspace depth:2
/codex workspace-create name:my-project
```

期待する流れ:

```text
proposal 表示
→ Approve Patch / Approve Patch & Test / Reject / Revise button 表示
→ 承認 action に応じて Gateway が処理
→ 必要に応じて `/codex status`, `/codex logs`, `/codex workspace` で状態確認
→ 新規作業場所が必要なら `/codex workspace-create` で固定 workspace 直下に folder 作成
```

## Environment Variables

```text
DISCORD_TOKEN                Discord Bot token
DISCORD_CLIENT_ID            Discord application client id
DISCORD_GUILD_ID             optional development guild id
CODEX_GATEWAY_URL            Discord Bot から見た Gateway URL
HOST                         Gateway bind host
PORT                         Gateway port
WORKSPACE_ID                 initial value: default
WORKSPACE_PATH               patch apply / command execution target repo
DATABASE_PATH                SQLite database path
CODEX_COMMAND                codex command path/name
CODEX_REQUEST_TIMEOUT_MS     app-server request timeout (default: 60000)
CODEX_TURN_TIMEOUT_MS        Codex proposal turn timeout
COMMAND_TIMEOUT_MS           proposed command timeout
COMMAND_ALLOWLIST            comma-separated allowlist
```

## Discord Application Notes

Discord Developer Portal で Bot を作成し、最低限以下を設定します。

- Bot token を `DISCORD_TOKEN` に設定
- Application ID を `DISCORD_CLIENT_ID` に設定
- 開発用 server の guild id を `DISCORD_GUILD_ID` に設定
- Bot invite には `applications.commands` と `bot` scope を付ける
- MVP では `Guilds` intent のみ使用

## Gateway API

現在の Gateway API は次の範囲です。

```text
GET  /health
GET  /codex/health
GET  /workspace/tree
POST /workspace/projects
POST /tasks
GET  /tasks/:taskId
POST /tasks/:taskId/generate-proposal
POST /tasks/:taskId/proposals
POST /tasks/:taskId/approvals
POST /tasks/:taskId/proposals/:proposalId/apply
POST /tasks/:taskId/proposals/:proposalId/run-commands
POST /tasks/:taskId/proposals/:proposalId/revise
GET  /tasks/:taskId/logs
```

`/codex/health` は `codex app-server --listen stdio://` を起動し、`initialize` request/response を確認します。
`/tasks/:taskId/generate-proposal` は read-only sandbox の Codex turn を開始し、final message から diff code block を抽出して proposal として保存します。

## Planned Repository Structure

```text
apps/
  discord-bot/
  codex-gateway/
packages/
  shared/
設計メモ.md
```

## Notes

- 初期 workspace は 1 repo 固定です。
- shell command は承認制かつ allowlist 方式を想定します。
- command allowlist は `COMMAND_ALLOWLIST` で comma-separated string として上書きできます。
- `git push`, deploy, secret 表示は MVP 外です。
- 実装前の合意事項は `設計メモ.md` に集約します。
