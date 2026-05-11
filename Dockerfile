# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS workspace-deps

WORKDIR /app

ENV PNPM_HOME=/pnpm
ENV PATH="${PNPM_HOME}:${PATH}"

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates git python3 make g++ \
  && rm -rf /var/lib/apt/lists/* \
  && corepack enable

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/shared/package.json packages/shared/package.json
COPY apps/codex-gateway/package.json apps/codex-gateway/package.json
COPY apps/discord-bot/package.json apps/discord-bot/package.json

RUN corepack pnpm install --frozen-lockfile

FROM workspace-deps AS workspace-build

COPY . .
RUN corepack pnpm build

FROM node:22-bookworm-slim AS app-runtime

WORKDIR /app

ENV NODE_ENV=production
ENV PNPM_HOME=/pnpm
ENV PATH="${PNPM_HOME}:${PATH}"

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates git curl python3 make g++ \
  && rm -rf /var/lib/apt/lists/* \
  && corepack enable

COPY --from=workspace-build /app /app

FROM app-runtime AS codex-gateway

EXPOSE 3000
CMD ["node", "apps/codex-gateway/dist/index.js"]

FROM app-runtime AS discord-bot

CMD ["node", "apps/discord-bot/dist/index.js"]

FROM node:22-bookworm-slim AS codex-app-server

ARG CODEX_CLI_PACKAGE=@openai/codex

WORKDIR /workspace

ENV CODEX_HOME=/codex-home

RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates git bubblewrap \
  && rm -rf /var/lib/apt/lists/* \
  && npm install -g "${CODEX_CLI_PACKAGE}"

EXPOSE 3001
CMD ["codex", "app-server", "--listen", "ws://0.0.0.0:3001"]
