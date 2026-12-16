# SMART_BOT 改造记录

本文件是 SMART_BOT 改造的过程文档：范围、决策、每次改了什么、还剩什么。改动都在本地仓库，无远端。

本目录下另一份文档：[dependencies.md](dependencies.md)（各包职责与依赖关系图，用于决定客户端要带哪些包）。

## 背景与目标

- 以 pi 的 monorepo 为起点，做成我们自己的 agent 客户端（代号 SMART_BOT）。
- 去掉 pi 的厂商基础设施：
  - pi 专用的 Google AI Ultra OAuth client；
  - 运行时对 `pi.dev` 的依赖；
  - Earendil 的分发与更新链（`dl.earendil.com`、Sparkle、Developer ID 签名、pi-env daemon 的 sha256 固定清单、DMG 100 MB 上限）。
- 原则：只做"删除 + 改名 + 外部注入"；补位功能（模型目录更新、升级、分发、Google 登录等）以后我们自己写。

## 仓库状态

- 上游基线：`1e4c12da9`（`feat(p4): give agents conversation history in Code Mode (ERNDL-1634)`），本地 tag `upstream-baseline-1e4c12da9`。
- `origin` 远端已删除，仓库只在本地；不对任何远端 push。
- 工作分支：`smart-bot`（从基线切出）。
- 原始远端地址（仅备查）：`https://github.com/earendil-works/pi.git`。

## 改造清单

### 阶段 1（本轮）

| # | 项 | 位置 | 状态 |
|---|---|---|---|
| 1 | 删除 pi 的 Google AI Ultra OAuth client 与其注册 | `packages/coding-agent/src/core/client-identity.ts`（删 `PI_GOOGLE_AI_ULTRA_CLIENT`）、`core/model-runtime.ts`（不再注册该 provider） | 已改 |
| 2 | 客户端身份改为无厂商归属 | `coding-agent/src/core/client-identity.ts`：`attribution: null`，不再发 pi 的归属头 | 已改 |
| 3 | 去掉 pi.dev 远程模型目录 overlay | 删 `coding-agent/src/core/remote-catalog-provider.ts`、`core/model-runtime.ts` 的 `withRemoteCatalog`/`withPersonalizedCatalog` 接线和 `catalogBaseUrl` 选项；删对应测试 `test/remote-catalog-provider.test.ts`、`test/model-catalog-protocol.test.ts` | 已改 |
| 4 | 去掉启动时的版本检查 | `modes/interactive/interactive-mode.ts` 删启动检查与 `showNewVersionNotification`；`utils/version-check.ts` 删 `checkForNewPiVersion`；`main.ts` 不再设 `PI_SKIP_VERSION_CHECK`；同步测试与文档 | 已改 |
| 5 | `/share` 不再指向 pi.dev | `config.ts` 删 `getShareViewerUrl` / `DEFAULT_SHARE_VIEWER_URL`；`modes/interactive/session-share.ts` 只显示 Gist 地址；`cli/args.ts` 与 `docs/environment-variables.md` 删 `PI_SHARE_VIEWER_URL` | 已改 |
| 6 | MCP OAuth 不再用 pi.dev 的 Client ID Metadata Document | `extensions/mcp/oauth.ts`：去掉 `PI_CLIENT_METADATA_DOCUMENTS`，`auto` 一律走动态客户端注册（dcr） | 已改 |
| 7 | 删掉 pi.dev 的更新日志链接 | 随第 4 项的方法一起删除 | 已改 |

### 阶段 2

| # | 项 | 位置 | 状态 |
|---|---|---|---|
| 1 | 自更新 / 安装器不再访问 pi.dev | 见下方"阶段 2 第 1 项" | 已完成 |
| 2 | Radius（`radius.pi.dev`） | `packages/ai/src/providers/radius-config.ts`、`coding-agent/src/core/model-runtime.ts` 的 `configureRadiusProviders`、coding-agent 内 radius 相关逻辑 | 待做 |
| 3 | 品牌改名为 SMART_BOT | `coding-agent/package.json` 的 `piConfig`（`APP_NAME`、`CONFIG_DIR_NAME`）、`packages/*` 的包名 `@earendil-works/*`、`packages/ai` 的 User-Agent 前缀 `pi/` 与 `PI_ATTRIBUTION`、环境变量前缀 `PI_*` | 待做 |
| 4 | `packages/ai` 的 Google AI Ultra provider 工厂 | `providers/google-ai-ultra.ts`、`providers/all.ts`、`auth/oauth/load.ts` 的 loader、`bun-oauth.ts`、`lazy-oauth.ts`、`types.ts`、相关测试 | 待定（阶段 1 已不注册） |
| 5 | `apps/p2*`、`apps/p4*` | 整个目录 | 待定（不 fork 就不带走） |
| 6 | 文档、注释与 schema 里的 pi.dev / Earendil 引用 | `core/mcp-config-schema.ts` 的注释、`docs/*.md` 的 `$schema` URL、`migrations.ts` 的 docs/CHANGELOG 链接、`README.md`、`AGENTS.md` | 待做 |
| 7 | 补位功能 | 新代码 | 以后自己写：模型热更新目录、升级/分发、Google AI Ultra 登录（若需要）、自己的归属头 |

#### 阶段 2 第 1 项（已完成）

- 删除 pi.dev 安装器与托管安装：`package-manager-cli.ts` 里的 `DEFAULT_INSTALLER_API_BASE`、`PI_INSTALLER_API_BASE` / `PI_MANAGED_INSTALL_ROOT` 读取、`managed-install.json` 校验、暂存/校验/激活/清理、`cleanupManagedInstall`（`main.ts` 的调用一并删除）、`--force`（不再有"已经是最新"的预检查）。
- 删除版本查询模块 `utils/version-check.ts` 及其测试 `test/version-check.test.ts`（`checkForNewPiVersion` 已在阶段 1 删除，剩下的是自更新用的 `getLatestPiRelease`）。
- `pi update --self` 新行为：直接让包管理器安装 `<包名>@latest`（npm / pnpm / yarn / bun 按安装方式），不预查版本；安装后对比 `pi` 在 PATH 上的 `--version` 输出与当前 `VERSION`，打印"已是最新"或"从 X 更新到 Y"。
- 配置的自更新命令（`PI_SELF_UPDATE_COMMAND` / `settings.selfUpdateCommand`）占位符改为 `{packageName}` 与 `{installSpec}`，不再有 `{version}`（不再有版本查询）；`docs/cli.md`、`settings.md`、`environment-variables.md`、`settings-schema.ts` 描述与 `schemas/*.schema.json` 已同步（`npm run generate:schemas`）。
- bun 单文件的提示不再指向 `github.com/earendil-works/pi/releases`，改为说明"按安装它的方式安装新版本"。
- `scripts/profile-coding-agent-node.mjs` 不再设置 `PI_SKIP_VERSION_CHECK`。

## 决策与说明

- 为什么先不做改名：`APP_NAME` 决定 `ENV_AGENT_DIR`（`<APP_NAME>_CODING_AGENT_DIR`）与配置目录，改名会牵动测试与用户路径，单独作为阶段 2 的一步。
- 为什么保留 `version-check.ts`：阶段 2 第 1 项已删除（自更新不再查版本）。
- 自更新为什么改成装 `@latest`：pi.dev 的版本接口是上游基础设施，删掉后最省事的替代是让 npm/pnpm/yarn/bun 自己解析 `latest`；代价是 `pi update` 不再有"已是最新，无需重装"的短路，也不再接受 `--force`。以后要更精细的升级策略（查我们自己的版本接口、灰度等）自己写。
- 模型数据来源：去掉远程 overlay 后，模型数据只来自构建期生成的 `packages/ai/src/providers/data`（`npm run generate:models` 从 models.dev 等上游抓，不经 pi.dev）；该目录被 gitignore，需要在构建镜像里生成。
- `scripts/check-model-catalog-compat.mjs` 里还有一句提到 `remote-catalog-provider.ts` 的注释，属于注释文字，未改。

## 剩余的上游厂商引用（阶段 2 第 1 项之后仍存在）

`packages/*/src` 里还有 6 处 `pi.dev`，都在阶段 2 的清单里：`packages/ai/src/providers/radius-config.ts`（2 处，radius 网关）、`packages/ai/src/utils/identity.ts`（`PI_ATTRIBUTION`，随改名为 SMART_BOT 处理）、`packages/ai/src/models.ts`（注释）、`packages/coding-agent/src/core/mcp-config-schema.ts`（注释里的 schema 地址）、`packages/mcp/src/oauth/client-settings.ts`（注释）。
另有非 pi.dev 的 Earendil 引用待阶段 2 第 6 项处理：`packages/coding-agent/src/migrations.ts` 的 docs/CHANGELOG 链接（`https://github.com/earendil-works/pi/...`）。其余 `github.com/earendil-works/pi/issues/...` 都是代码注释里的 issue 链接。

## 验证记录

- `npm ci --ignore-scripts`：本地原本没有 `node_modules`，已安装（431 包）。
- `npm run hydrate:model-data`：`packages/ai/src/providers/data` 被 gitignore，本地缺失会导致 `ModelId` 联合类型为空（大量 `never` 类型报错），已生成。
- `npm run build`：通过。
- `npm run check`：阶段 1 与阶段 2 第 1 项之后均通过（biome、pinned-deps、runtime-deps、ts-imports、entry-graphs、install-lock、`tsc --noEmit`、examples tsc、browser-smoke）。
- `npm run generate:schemas`：阶段 2 第 1 项改了 `settings-schema.ts` 的描述后重新生成，`schemas/settings.schema.json` 与 `schemas/mcp.schema.json` 更新。
- 定向测试（vitest，阶段 1）：`test/version-check.test.ts`、`test/sdk-client-identity.test.ts`、`test/session-share.test.ts`、`test/mcp-oauth-refresh.test.ts`、`test/mcp-oauth-store.test.ts`、`test/mcp-extension.test.ts`、`test/model-catalog-refresh.test.ts`，7 个文件 66 个用例全部通过（`version-check.test.ts` 随后在阶段 2 第 1 项删除）。
  - 其中 `test/mcp-oauth-refresh.test.ts` 的 "client ID metadata documents" 组按新行为重写为 "client registration"：默认动态注册，`cimd` 因本构建没有文档在被拒绝；删除了 3 个只验证 pi 文档路径的用例，以及 `accepts the authorization response only on the server-specific redirect URI`（只对文档流程成立）。
  - `test/sdk-client-identity.test.ts` 改为断言无归属头；`test/session-share.test.ts` 改为断言 Gist 地址。
- 定向测试（vitest，阶段 2 第 1 项）：`test/config.test.ts`、`test/config-schemas.test.ts` 全部通过（40 个用例）；`test/package-command-paths.test.ts` 33 个用例中 31 个通过。
  - 2 个失败用例是 `toggles built-in extensions in config global mode` 与 `cycles project built-in extension overrides in config local mode`。这两个用例在阶段 1 提交 `baa49e50b` 的干净 worktree 上同样失败（同样缺 dist 时用同机 Node 22 运行），与本次改动无关，属于该环境的预存问题；未修改它们。
  - 删除了依赖 pi.dev 版本查询与托管安装的用例（版本检查重试/跳过、托管暂存与并发、`--force` 拒绝、WSL 托管安装、按版本查询切换包名、重命名包安装失败等），并把保留的自更新用例改为无版本查询的行为（`@latest`、按 PATH 上的 `pi` 报告版本、配置命令占位符 `{installSpec}`/`{packageName}`）。

## 进度日志

- 2026-12-15：断开 origin、打基线 tag、切 `smart-bot` 分支；完成阶段 1 的代码改动（见上表）；通过 check 与定向测试。
- 2026-12-15：完成阶段 2 第 1 项（自更新/安装器去 pi.dev，见上）；重新生成 schema；通过 check 与相关测试；剩余 2 个预存失败已核对为基线同样失败。
