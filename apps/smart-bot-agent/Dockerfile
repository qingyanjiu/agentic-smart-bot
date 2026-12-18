# syntax=docker/dockerfile:1
#
# smart-bot-agent 镜像（pi 仓库 apps/smart-bot-agent）
#
# 构建（上下文必须是 pi 仓库根目录）：
#   docker build -f apps/smart-bot-agent/Dockerfile -t qingyanjiu/aiagent-smartbot:latest /Users/louisliu/dev/AI_projects/pi
#
# 容器内包含打包后的 smart-bot-agent 单文件 JS、构建后的运行期 workspace packages 和生产依赖，以及 uv/uvx（free-search-mcp 依赖）。
# 模型 / MCP / 系统提示词不写进镜像，运行时由 agentic-app 配置接口下发。

FROM python:3.12-slim AS uv

# 固定 uv 版本，避免依赖 ghcr.io（部分 Docker 代理/镜像环境会拒绝该源）
RUN pip install --no-cache-dir uv==0.9.25

FROM node:26-bookworm-slim AS build

WORKDIR /workspace/pi

# 复制 pi workspace 源码与依赖清单（只取构建需要的文件，避免把本地 .env 等带进镜像）
COPY package.json package-lock.json .npmrc tsconfig.json tsconfig.base.json ./
COPY scripts ./scripts
COPY packages ./packages
COPY apps/smart-bot-agent/package.json ./apps/smart-bot-agent/package.json
COPY apps/smart-bot-agent/src ./apps/smart-bot-agent/src
# package-lock 里仍有 apps/p4 workspace 元数据，补 package.json 让 npm ci 校验通过
COPY apps/p4/package.json ./apps/p4/package.json

RUN npm ci --ignore-scripts --no-audit --no-fund && \
    if [ -f packages/ai/src/providers/data/.manifest.json ]; then \
      npm run build:offline; \
    else \
      npm run build; \
    fi && \
    npm run build --workspace=@smart-bot/agent-service

FROM node:26-bookworm-slim AS runtime

# 搜索 MCP（uvx free-search-mcp）需要 uv/uvx
COPY --from=uv /usr/local/bin/uv /usr/local/bin/uvx /bin/

WORKDIR /workspace/pi

# 运行期只保留 smart-bot 打包产物、依赖闭包涉及的 workspace packages 和生产依赖
COPY package.json package-lock.json .npmrc tsconfig.json tsconfig.base.json ./
COPY apps/smart-bot-agent/package.json ./apps/smart-bot-agent/package.json
COPY --from=build /workspace/pi/apps/smart-bot-agent/dist ./apps/smart-bot-agent/dist
COPY --from=build /workspace/pi/packages/agent ./packages/agent
COPY --from=build /workspace/pi/packages/ai ./packages/ai
COPY --from=build /workspace/pi/packages/codemode ./packages/codemode
COPY --from=build /workspace/pi/packages/coding-agent ./packages/coding-agent
COPY --from=build /workspace/pi/packages/mcp ./packages/mcp
COPY --from=build /workspace/pi/packages/schema ./packages/schema
COPY --from=build /workspace/pi/packages/telemetry ./packages/telemetry
COPY --from=build /workspace/pi/packages/tui ./packages/tui

# 安装生产依赖（--workspace 只解析 smart-bot 依赖闭包，排除 devDependencies、p4 UI 依赖和构建产物 source map）
RUN rm -rf packages/*/node_modules packages/*/test && \
    find packages -name '*.map' -delete && \
    npm ci --omit=dev --ignore-scripts --no-audit --no-fund \
      --workspace=@smart-bot/agent-service --include-workspace-root

# 运行期使用非 root 用户；可写数据目录只有 /data/smart-bot（由 compose 挂载覆盖）
RUN groupadd --system --gid 10001 smartbot && \
    useradd --system --uid 10001 --gid smartbot --home-dir /home/smartbot --create-home --shell /usr/sbin/nologin smartbot && \
    mkdir -p /data/smart-bot && \
    chown -R smartbot:smartbot /data/smart-bot /home/smartbot

ENV NODE_ENV=production \
    HOME=/home/smartbot \
    UV_CACHE_DIR=/tmp/uv-cache
USER smartbot
EXPOSE 8100

CMD ["node", "apps/smart-bot-agent/dist/main.mjs"]
