# syntax=docker/dockerfile:1
#
# smart-bot-agent 镜像（pi 仓库 apps/smart-bot-agent）
#
# 构建（上下文必须是 pi 仓库根目录）：
#   docker build -f apps/smart-bot-agent/Dockerfile -t smart-bot-agent:latest /Users/louisliu/dev/AI_projects/pi
#
# 容器内已包含 Node 源码、构建后的 workspace packages 和 uv/uvx（free-search-mcp 依赖）。
# 模型 / MCP / 系统提示词不写进镜像，运行时由 agentic-app 配置接口下发。

FROM node:26-bookworm-slim

# 搜索 MCP（uvx free-search-mcp）需要 uv/uvx
COPY --from=ghcr.io/astral-sh/uv:latest /uv /uvx /bin/

WORKDIR /workspace/pi

# 复制 pi workspace 源码与依赖清单
COPY package.json package-lock.json .npmrc tsconfig.json tsconfig.base.json ./
COPY scripts ./scripts
COPY packages ./packages
COPY apps/smart-bot-agent ./apps/smart-bot-agent
# package-lock 里仍有 apps/p4 workspace 元数据，补 package.json 让 npm ci 校验通过
COPY apps/p4/package.json ./apps/p4/package.json

RUN npm ci --ignore-scripts && npm run build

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

CMD ["node", "apps/smart-bot-agent/src/main.ts"]
