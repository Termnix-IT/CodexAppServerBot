# CodexAppServerBot

Discord から CodexAppServer を活用する、自分用の開発補助 Bot プロジェクトです。

出先で思いついた小さな開発アイデアを Discord 経由で Codex に渡し、実装方針の確認、承認後の実装依頼、状態確認までを扱うことを目指します。

## Status

現在は初期実装段階です。TypeScript monorepo の土台、共有 schema、Codex Gateway の task/proposal API から実装しています。

詳細な設計は [設計メモ.md](./設計メモ.md) を参照してください。

## MVP 方針

- Discord Bot と Codex Gateway はどちらも TypeScript で実装する
- package manager は `pnpm workspace` を使う予定
- Discord Bot は `discord.js` を使う予定
- Codex Gateway は `Fastify`, `better-sqlite3`, `zod` を使う予定
- local 開発では `codex-gateway` が `codex app-server --listen stdio://` を child process として起動する
- Docker 展開では `discord-bot`, `codex-gateway`, `codex app-server` を分離し、Gateway から `ws://` で接続する
- 実装作業は Discord 上の button 承認後に Codex へ元 prompt を渡して依頼する

## Architecture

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

Docker 展開では次の構成を使います。

```text
discord-bot container
  ↓ HTTP
codex-gateway container
  ↓ ws://
codex-app-server container
  ↓ bind mount
workspace
```

## Planned Commands

```text
/codex ask      質問・相談
/codex plan     実装方針の作成
/codex propose  変更差分の提案
/codex status   task 状態確認
/codex proposal proposal 詳細と保存済み patch 確認
/codex logs     task log 確認
/codex diff     task 対象 workspace の git diff 確認
/codex workspace workspace folder 状況確認
/codex workspace-create workspace 直下に作業用 folder 作成
/codex export-plan workspace project の取り込み計画表示
```

現在は `/codex ask`, `/codex plan`, `/codex propose`, `/codex status`, `/codex proposal`, `/codex logs`, `/codex diff`, `/codex workspace`, `/codex workspace-create`, `/codex export-plan` を実装済みです。
`/codex ask`, `/codex plan`, `/codex propose` は任意の `project` option で `WORKSPACE_PATH/<project>` を対象にできます。

## Approval Flow

```text
/codex propose <依頼内容>
  ↓
Codex が read-only で実装方針を作成
  ↓
Discord に summary を表示
  ↓
[実装を依頼] [却下] [修正依頼]
  ↓
承認後に Gateway が同じ prompt を Codex writable turn に渡して実装
```

通常フローでは `実装を依頼` で承認済み proposal の元 prompt を Codex に渡し、Codex が workspace 内で必要な編集と検証を行います。旧 patch proposal 用の patch apply / allowlist command API は互換用に残しています。

スマホ操作では `/codex propose` を起点にするのが基本です。通常は `実装を依頼`、実装後は `Diff 確認` / `追加修正` / `Export plan` の button だけで進めます。`/codex diff`, `/codex logs`, `/codex proposal`, `/codex export-plan` は必要な時だけ使う補助 command です。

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

`WORKSPACE_PATH` は固定 workspace root です。`project` option を未指定にした場合はこの root が Codex turn の作業ディレクトリになります。`project` option を指定した場合は `WORKSPACE_PATH/<project>` が対象になります。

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

## Docker Setup

Docker では `docker-compose.yml` が `discord-bot`, `codex-gateway`, `codex-app-server` を分離して起動します。Gateway は `CODEX_TRANSPORT=ws` で `codex-app-server` service に接続します。

1. `.env.docker.example` を参考に `.env.docker` を作成します。

```text
DISCORD_TOKEN=
DISCORD_CLIENT_ID=
DISCORD_GUILD_ID=
WORKSPACE_HOST_PATH=C:/path/to/workspace
EXPORT_TARGETS=main=/exports/main
DEFAULT_EXPORT_TARGET=main
```

2. host 側に mount される directory を用意します。

```text
<WORKSPACE_HOST_PATH の directory>
data/
exports/main/
```

3. image を build して起動します。

```text
docker compose --env-file .env.docker up -d --build
```

`WORKSPACE_HOST_PATH` は container 内の `/workspace` に mount され、`data/` は `/data` に mount されます。Windows path を指定する場合は `C:/Users/...` のように forward slash を使います。`codex-app-server` の `CODEX_HOME` は named volume `codex-home` に保存されます。Codex CLI の認証が必要な場合は、起動後に `codex-app-server` container 内で認証するか、運用環境に合わせて `CODEX_HOME` の volume 設定を調整してください。

export 承認フローを Docker で使う場合は、`EXPORT_TARGETS=main=/exports/main` のように container 内 path を指定し、対応する directory を host 側の `exports/` 配下に用意します。

### Docker Operation Notes

Codex 認証は `codex-home` volume に保存されます。初回起動後に `codex-app-server` container へ入り、利用する Codex CLI の認証手順を実行してください。認証済み volume を作り直すと再認証が必要になります。

```text
docker compose --env-file .env.docker exec codex-app-server sh
```

SQLite は host 側の `data/app.sqlite` に保存されます。Bot/Gateway を止めてから `data/` directory を backup するのが安全です。

```text
docker compose --env-file .env.docker stop discord-bot codex-gateway
```

`WORKSPACE_HOST_PATH`, `data/`, `exports/` は host bind mount です。Linux container から書き込むため、host 側で Docker Desktop が書き込める権限にしてください。Windows path と container path は一致しないため、`.env.docker` の `EXPORT_TARGETS` は `/exports/...` のような container 内 path を指定します。

## Smoke Checks

Gateway 単体の確認:

```text
curl http://127.0.0.1:3000/health
curl http://127.0.0.1:3000/codex/health
```

Discord からの確認:

```text
/codex ask prompt:この repo の構成を短く説明して
/codex plan prompt:README の構成を整理する実装方針を作って
/codex propose prompt:README に短い説明を追加して
/codex workspace-create name:my-project
/codex propose project:my-project prompt:README に短い説明を追加して
/codex status task_id:<Task ID>
/codex proposal proposal_id:<Proposal ID> patch_part:1
/codex logs task_id:<Task ID> part:1
/codex diff task_id:<Task ID> part:1
/codex workspace depth:2
/codex export-plan project:my-project target:main-repo
```

期待する流れ:

```text
proposal 表示
→ 実装を依頼 / 却下 / 修正依頼 button 表示
→ 承認後に Gateway が Codex へ実装を依頼
→ 実装完了後に Diff 確認 / 追加修正 button 表示
→ 必要に応じて `/codex status`, `/codex logs`, `/codex workspace` で状態確認
→ 新規作業場所が必要なら `/codex workspace-create` で固定 workspace 直下に folder 作成
```

`/codex ask` と `/codex plan` は read-only sandbox で Codex turn を開始し、patch proposal は作らず回答本文を Discord に返します。長文回答の全文は Gateway log に保存され、`/codex logs` で確認できます。
`/codex propose` は read-only sandbox で実装方針を作成します。承認後は同じ task prompt を Codex writable turn に渡し、Codex 側に編集と検証を任せます。
実装完了後の応答には変更ファイル一覧、`Diff 確認` button、`追加修正` button が表示されます。長い diff は `/codex diff task_id:<Task ID> part:<n>` で分割確認できます。
`/codex proposal` は保存済み proposal の summary / command / patch を表示します。旧 patch proposal の長い patch は `patch_part` で分割参照できます。`/codex logs` も `part` で長い log を分割参照できます。
`project` option は `/codex workspace-create` と同じ名前制約を使い、存在する directory のみ対象にできます。
`/codex export-plan` は workspace project の file manifest、合計サイズ、target との照合結果を表示するだけで、copy / merge は実行しません。`target` は取り込み先を表す label で、path としては扱いません。
`EXPORT_TARGETS` に `label=path` を設定すると、`/codex export-plan` の承認 button から export を適用できます。適用時は新規 file、同一 file、conflict file を分けて扱い、既存 file と内容が違う場合は conflict として停止し、上書きはしません。file manifest が上限で省略された truncated plan は file list が不完全なため承認・適用できません。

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
REQUIRE_WORKSPACE_PATH_EXISTS true にすると Gateway 起動時に WORKSPACE_PATH の存在と directory であることを検査
DATABASE_PATH                SQLite database path
EXPORT_TARGETS               comma-separated export targets, example: main=C:\path\to\repo
DEFAULT_EXPORT_TARGET        optional default target label used by the post-implementation Export plan button
CODEX_TRANSPORT              stdio or ws (default: stdio)
CODEX_COMMAND                codex command path/name
CODEX_APP_SERVER_WS_URL      CODEX_TRANSPORT=ws の接続先 URL
CODEX_REQUEST_TIMEOUT_MS     app-server request timeout (default: 60000)
CODEX_TURN_TIMEOUT_MS        Codex proposal turn timeout
COMMAND_TIMEOUT_MS           legacy proposed command timeout
COMMAND_ALLOWLIST            legacy comma-separated command allowlist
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
POST /workspace/export-plan
POST /tasks
GET  /tasks/:taskId
GET  /proposals/:proposalId
GET  /tasks/:taskId/diff
POST /tasks/:taskId/generate-answer
POST /tasks/:taskId/generate-proposal
POST /tasks/:taskId/proposals
POST /tasks/:taskId/approvals
POST /tasks/:taskId/proposals/:proposalId/run-implementation
POST /tasks/:taskId/proposals/:proposalId/apply
POST /tasks/:taskId/proposals/:proposalId/run-commands
POST /tasks/:taskId/proposals/:proposalId/revise
GET  /tasks/:taskId/logs
```

`/codex/health` は `codex app-server --listen stdio://` を起動し、`initialize` request/response を確認します。
`/proposals/:proposalId` は保存済み proposal と紐づく task を返し、Discord 側の `/codex proposal` で分割表示します。
`/workspace/export-plan` は `WORKSPACE_PATH/<project>` を読み取り、除外対象を除いた file manifest と target preview を保存します。`/workspace/export-plans/:exportPlanId/approvals` と `/workspace/export-plans/:exportPlanId/apply` は original requester の明示承認後に、設定済み `EXPORT_TARGETS` の target へ file copy を実行します。truncated plan は incomplete export を避けるため approval / apply の両方で拒否します。
`/tasks/:taskId/generate-answer` は ask/plan task 用に read-only sandbox の Codex turn を開始し、回答本文を task log に保存します。
`/tasks/:taskId/generate-proposal` は read-only sandbox の Codex turn を開始し、承認前の実装方針 proposal を保存します。
`/tasks/:taskId/proposals/:proposalId/run-implementation` は承認済み proposal の task prompt を Codex writable turn に渡して実装を依頼します。
Gateway が Discord に返す回答、proposal 表示、patch apply 出力、command output、task log、error message は token / secret らしき値を `[REDACTED]` に置換します。
`WORKSPACE_PATH` は Gateway 設定読み込み時に absolute path 化されます。`REQUIRE_WORKSPACE_PATH_EXISTS=true` を設定すると起動時に存在確認を行い、patch apply 前には unified diff 内の path が workspace 外へ出ないことを検査します。
task には `projectAlias` が保存されます。未指定時は workspace root、指定時は `WORKSPACE_PATH/<projectAlias>` を Codex turn / patch apply / command execution の cwd として使います。
`CODEX_TRANSPORT=stdio` では Gateway が `codex app-server --listen stdio://` を child process として起動します。`CODEX_TRANSPORT=ws` では `CODEX_APP_SERVER_WS_URL` に接続し、同じ Codex transport interface で initialize / request / notification を扱います。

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

- workspace root は固定ですが、`project` option で root 直下の project folder を作業対象にできます。
- 通常の実装フローでは command 候補を Gateway 側で個別管理せず、承認後に Codex へ元 prompt を渡します。
- legacy patch/test API の command allowlist は `COMMAND_ALLOWLIST` で comma-separated string として上書きできます。
- `git push`, deploy, secret 表示は MVP 外です。
- 実装前の合意事項は `設計メモ.md` に集約します。
