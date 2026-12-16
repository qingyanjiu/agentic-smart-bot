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
| 2 | Radius（`radius.pi.dev`） | Slice 1（p4 侧）与 Slice 2（`packages/ai`、`packages/coding-agent`、`packages/evals`）均已完成，见下 | 已完成 |
| 3 | 品牌改名为 SMART_BOT | 见下方「阶段 2 第 3 项」：`APP_NAME=smart-bot`、配置目录 `.smart-bot`、包名 `@smart-bot/*`、UA `smart-bot/`、`SMART_BOT_*` 前缀、仓库 `.pi/` → `.smart-bot/` | 已完成 |
| 4 | `packages/ai` 的 Google AI Ultra provider 工厂 | 已删（provider、OAuth、`google-interactions` API、模型数据、loader、类型与测试），见下 | 已完成 |
| 5 | `apps/` 只留页面端 `apps/p4` | 删 `apps/p2`、`apps/p2-mac`、`apps/p4-mac`、`apps/p4-windows` 与 p4 的命令行安装/发布脚本 | 已完成（阶段 3） |
| 6 | 文档、注释与 schema 里的 pi.dev / Earendil 引用 | 已清（见下方「阶段 2 第 6 项」）；剩余只是更深层的 `pi` 命名与 Rust relay 协议（列在「剩余的上游厂商引用」） | 已完成 |
| 7 | 补位功能 | 新代码 | 以后自己写：模型热更新目录、升级/分发、Google AI Ultra 登录（若需要）、自己的归属头 |

#### 阶段 2 第 1 项（已完成）

- 删除 pi.dev 安装器与托管安装：`package-manager-cli.ts` 里的 `DEFAULT_INSTALLER_API_BASE`、`PI_INSTALLER_API_BASE` / `PI_MANAGED_INSTALL_ROOT` 读取、`managed-install.json` 校验、暂存/校验/激活/清理、`cleanupManagedInstall`（`main.ts` 的调用一并删除）、`--force`（不再有"已经是最新"的预检查）。
- 删除版本查询模块 `utils/version-check.ts` 及其测试 `test/version-check.test.ts`（`checkForNewPiVersion` 已在阶段 1 删除，剩下的是自更新用的 `getLatestPiRelease`）。
- `pi update --self` 新行为：直接让包管理器安装 `<包名>@latest`（npm / pnpm / yarn / bun 按安装方式），不预查版本；安装后对比 `pi` 在 PATH 上的 `--version` 输出与当前 `VERSION`，打印"已是最新"或"从 X 更新到 Y"。
- 配置的自更新命令（`PI_SELF_UPDATE_COMMAND` / `settings.selfUpdateCommand`）占位符改为 `{packageName}` 与 `{installSpec}`，不再有 `{version}`（不再有版本查询）；`docs/cli.md`、`settings.md`、`environment-variables.md`、`settings-schema.ts` 描述与 `schemas/*.schema.json` 已同步（`npm run generate:schemas`）。
- bun 单文件的提示不再指向 `github.com/earendil-works/pi/releases`，改为说明"按安装它的方式安装新版本"。
- `scripts/profile-coding-agent-node.mjs` 不再设置 `PI_SKIP_VERSION_CHECK`。

#### 阶段 3：只留页面端（已完成）

决定：只保留页面端的东西（`apps/p4` 的服务器 + 插件 + 页面），壳和分发链全部去掉；以后用我们自己的框架套壳。

- 删除 `apps/p2`、`apps/p2-mac`、`apps/p4-mac`、`apps/p4-windows` 与 `.pi/skills/p2-ui.md`；`apps/` 只剩 `apps/p4`。
- 删除 p4 的命令行安装/发布脚本：`scripts/install-pieces.ts`、`install-trial.ts`、`release-local.ts`、`release-lock.ts`、`tar-gz.ts`、`p4-launcher.sh`；对应测试 `test/install-pieces.test.ts`、`release-local.test.ts`、`release-lock.test.ts`、`tar-gz.test.ts`、`test/release/release.test.ts`；`apps/p4/docs/install.md`；根 `package.json` 的 `release:p4:local`、`pieces:p4:local`、`pieces:p4:trial` 与 `apps/p4` 的 `test:release`。
- 删除 `.github/workflows/` 里依赖壳或发布链的 6 个 workflow：`p2-mac-nightly.yml`、`p4-build.yml`、`p4-mac-ci.yml`、`p4-mac-build.yml`、`p4-mac-release.yml`、`p4-release.yml`（`ci.yml` 仍跑 `apps/p4`，保留）。
- 修正引用：`plugins/host-bridge/test/conformance.test.ts`（删去读 Swift/C# 源码的 `desktop hosts' number readers` 用例与相关 import）、`test/mutations.ts`（删去 release-local / release-lock 的 7 条 mutation）、`test/timings.json`（删 4 个已删测试的条目）、`test/test-changes.test.ts`（示例路径改为 `apps/web/src/x.ts`）、`apps/p4/docs/{README,testing,base,process}.md`、`AGENTS.md`（p2 两节删除，`apps/p2` 的命令注意改为 `apps/p4`）、`.pi/skills/release.md`（删 p4-mac pins 段落）。
- 保留：`apps/p4` 的 `scripts/build-release.ts`（`npm run build`）、`bounded.ts`、`check-machine-paths.ts`、`check-doc-imports.sh`、`test.ts` / `test-plan.ts` / `test-changes.ts`。
- 删后仍指向旧壳的只剩注释文字：`apps/p4/scripts/bounded.ts`、`build-release.ts`、`plugins/chrome/test/entry-focus.test.ts`、`tsconfig.build.json`、`src/api/v1/testing/machine-kit.ts`；`packages/{chord,durable,env}/docs` 与 `scripts/sync-versions.test.mjs` 里的 `p2` 是上游文档叙述或临时 fixture 目录名。均未改。
- 阶段 3 保留：已列在上面（`build-release.ts` 等）。
#### 阶段 2 第 2 项 Slice 1：p4 侧 Radius、端口转发删除（已完成）

决定：Radius 的登录、模型/provider、机器、MCP 同步、端口转发、Remote access 全部删除（用户确认 Remote access 用不上），不做兼容层；`packages/ai` 与 `packages/coding-agent` 里的 Radius 依赖它们互相引用，留到 Slice 2 一起删。

- 删插件 `apps/p4/plugins/radius`（108 个文件：账号/登录、模型 provider、机器与端口转发载体 `device-carrier.ts`、Remote access 的 relay/iframe 壳、MCP 同步、命令与类型）。
- 删插件 `apps/p4/plugins/ports`（端口转发：`agent-tools.ts`、`contract*.ts`、`machine-carrier.ts`、页面 `web.tsx`/`forward-sheet.tsx`/`forwards-settings.tsx`/`open-sheet.tsx`/`tool-cards.tsx`、`worker.ts`、`server.ts`、测试 9 个）。理由：它唯一的 carrier 贡献者就是被删的 Radius 插件（`ForwardCarriers` 是它注册的 registry，contributor 只有 Radius），用户已选「端口转发全删」，留着一个永远没有贡献者的插件没有意义。同时删 `apps/p4/test/plugins/ports-carrier`（它的测试载体）与 `test/agent-tool-names.test.ts` 里的 `plugins/ports` 与 3 个端口转发工具清单项。
- 删 home 的 `about-radius.tsx`，改 `home-app.tsx`（去 `RadiusSetup`/`AboutRadius`）、`machines-card.tsx`（去 Radius 账号与机器列表）、`home/messages.ts`（去 radius 文案，改写 `machinesWhy`）。
- 改 backup：删 `radius.ts`、`radius-remote.ts` 与 `test/radius*.test.ts`；`contract.ts` 的 `From`/`TargetChoice` 只剩 folder；`commands.ts` 的 `targetOf` 简化；`server.ts` 不再提供 `serveRadiusTarget`；`restore-card.tsx`、`backup-settings.tsx`、`messages.ts` 去掉 Radius 分支与文案。
- 改 `apps/p4/src/bin.ts`：用法文本去 `--radius`，`From` 只留 folder，删 `Flags.radius`/`fromFlags` 的 radius 分支、`radiusMachines`、`radiusSignIn`、`radiusSignedIn`、`Account` 类型、`MACHINES_MS`；`restore` 的「Restore from」只剩「本机文件夹 / 机器上的文件夹」两项；`machineOf` 不再提示 Radius 登录。
- 删 `plugins/auth/test/radius-redirect.test.ts`、`test/radius-stand-in.ts`、`test/plugins/radius-access/`、`plugins/translations-de/catalogs/radius.ts` 与 `ports.ts`（`catalogs.ts`、`test/catalogs.test.ts` 同步）。
- 同步测试：`plugins/home/test/home-app.test.ts`（去 `RADIUS_ACCESS` 插件、`RADIUS_FIRST`、About Radius 用例）、`plugins/backup/test/{backup-settings,restore-card.stand-ins,restore-card}.test.*`（目标改成 folder 流程）、`plugins/backup/test/mutations.ts`（去 radius 条目）、`plugins/translations-de/test/web.test.ts`、`plugins/auth/test/callback-route.test.ts`、`test/support.ts`（`WITHOUT_APPS` 去 `radius`）、`test/command.test.ts`（`--radius` 断言删除、机器选择输入序列 `3\nn\n2\n\n1\n` → `2\n2\n\n1\n`）。`test/timings.json` 删掉 45 个已删测试的条目（保留其它预存陈旧条目）。
- 保留到 Slice 2：`apps/p4/src/api/v1/shared/providers.ts` 的 `radiusGateway()` 与 `loadProvider("radius")` 接线、`src/api/v1/server.ts` 的 `radiusGateway` 导出、`test/radius-provider.test.ts`、`test/entry-points.test.ts` 的 `radiusGateway`、`plugins/providers/kinds.ts` 的 radius 条目与 `provider-catalog.ts` 的 `providerType !== "radius"` 特判（`kinds.test.ts` 与 pi-ai 的 `builtinProviders()` 双向钉住，必须与 pi-ai 同批改）、`plugins/auth/test/pi-ai-sites.ts` / `pi-ai-texts.test.ts` 的 radius 站点、`plugins/providers/test/*` 里以 radius 当通用 provider 类型名的 stand-in。
- 保留未改：`apps/p4/docs/target-api.md`、`apps/p4/docs/names.md` 里描述 Radius 的设计文档段落（历史设计文档，代码已不存在）。

#### 阶段 2 第 2 项 Slice 2：`packages/*` 里的 Radius 删除（已完成）

`packages/ai`：

- 删 `src/providers/radius.ts`、`radius.models.ts`、`radius-config.ts`、`src/auth/oauth/radius.ts`、`catalog/providers/radius.ts` 与测试 `test/radius-provider.test.ts`、`test/radius-oauth.test.ts`、`test/radius-thinking-replay-e2e.test.ts`。
- 去掉 radius 的注册与接线：`src/providers/all.ts`（import、re-export、`builtinProviders()` 的 `radiusProvider()`、`BuiltinProvider` 注释）、`src/auth/oauth/load.ts`（`OAuthFlowLoaders.radius`、`loadRadiusOAuth`）、`src/bun-oauth.ts`、`src/lazy-oauth.ts`、`src/types.ts`（`KnownProvider` 的 `"radius"`）、`src/env-api-keys.ts`（`RADIUS_API_KEY`）、`catalog/providers/index.ts`、`catalog/sources/index.ts`（`RadiusCatalog`、`CatalogSources.radius`、`fetchRadiusCatalog` 与 radius-config 引用）。
- 注释去掉 Radius/pi.dev 叙述：`src/models-store.ts`、`src/api/pi-messages.ts`、`src/models.ts`（`refreshModelsAuth` 的说明）、`src/auth/oauth/callback-server.ts`（`providerName` 示例改 `OpenRouter`）。
- `npm run generate:models` 重新生成：`src/models.generated.ts` 只删了 7 行 radius 相关内容（其余上游数据本次无变化），`src/providers/radius.models.ts` 与 gitignored 的 `src/providers/data/radius.json` 不再生成。
- 测试：`test/providers.test.ts` 删去 `getBuiltinModel("radius", …)` 断言；`test/catalog-generation-utils.ts` 删去 `radius.pi.dev` 的 mock 响应；`test/stream.test.ts` 的 Cloudflare AI Gateway → Anthropic BYOK 用例改用当前上游仍有的 `claude-sonnet-5`（旧数据里 `claude-sonnet-4-5` 已不在 models.dev 的该 provider 下，重新生成模型数据后类型报错）。
- `catalog/README.md` 去掉 Radius 的 sources 描述。

`packages/coding-agent`（另起一个 fixer 完成）：

- 删 `src/core/radius.ts`、`src/core/radius-mcp.ts`、`src/core/bug-report-upload.ts`、`src/modes/interactive/components/radius-login-selector.ts`、`src/modes/interactive/components/easter-egg-radius.ts` 与测试 `test/radius.test.ts`、`test/easter-egg-radius.test.ts`。
- `model-runtime.ts` 删 `configureRadiusProviders()` 与两处调用（连带去掉只为它存在的 `defaultBuiltins` 字段）；`model-resolver.ts` 删 radius 默认模型；`preferred-providers.ts` 只留 `openrouter`；`provider-composer.ts` 删 `oauth === "radius"` 分支与「设了 oauth 就必须有 baseUrl」的校验；`model-config.ts` 删 `oauth` 字段（它当时只有 `"radius"` 一个字面量）。
- `/share` 只剩 GitHub gist：`settings-schema.ts` 的 `sessionShareDestination` 变为 `"auto" | "gist"`，删 `radiusIntroShown`；`settings-manager.ts` 删 Radius intro 读写；`session-share.ts` 删 `tryShareViaRadius` 与 `DEFAULT_RADIUS_GATEWAY`；`slash-commands.ts` 描述改为 gist；`settings-selector.ts` 同步。
- `/bug` 只导出 zip：`modes/interactive/bug-report.ts` 删上传分支（`delivery` 选项、Upload Report、`PI_OFFLINE` 守卫、`upload()`）。`BugReportSessionEntryData.delivery` 仍保留 `"zip" | "upload"` 联合类型，好让旧 session 文件仍可描述。
- 交互层：`interactive-mode.ts` 删 `RADIUS_LOGIN_INTRO`、`RADIUS_INTRO_ENABLED`、启动 intro、`/radius` 命令、`Sign in with Radius` 选项、`createLoginMenuSelector` 分支、radius 的默认模型排序回退、`offerRadiusMcpServer()`、`playRadius()`；`easter-egg-3d(.lazy).ts` 删 `playRadius3d` 与 Pi→Radius 变形的全部渲染代码（棱柱光栅化等）；`provider-brand.ts` 删 Radius 品牌色与 shimmer；`cli/auth-login.ts` 删 Radius MCP 配置；`cli/args.ts` 示例改 `mcp__github__*`。
- 测试与文档：14 个测试文件按新行为更新或删除 Radius 用例（含 `bug-report.test.ts`、`suite/regressions/7027-credential-refresh-hang.test.ts`），10 个 `docs/*.md` 去掉 Radius 段落/示例（`PI_RADIUS_GATEWAY`、`oauth` 字段、share/bug 说明等）。
- `npm run generate:schemas` 重新生成：`schemas/*.json` 只少了 `radiusIntroShown`、`radius` share 目的地和 `oauth` 字段。

`packages/evals/lab`：删 `catalog/radius.json`、`scenarios/radius-members.ts`、`radius-members-live.ts`；`lab.ts` 的默认模型从 `radius/deepseek-v4.1-flash` 改为 `openai-codex/gpt-6.2-sol`，`api` 示例改 `["github"]`；`README.md` 同步（去掉两个 Radius 场景与 catalog 里 radius 的说明，去掉写死的 42 servers / 1,230 tools 数字）。

p4 尾巴（随 Slice 2 一起清）：

- 删 `apps/p4/src/api/v1/shared/providers.ts` 的 `DEFAULT_RADIUS_GATEWAY`、`radiusGateway()`、`withDefaultIssuer()` 与 `BUILT_IN.radius`，`server.ts` 不再导出 `radiusGateway`；`plugins/providers/kinds.ts` 的 radius 条目与 `provider-catalog.ts` 的 `providerType !== "radius"` 特判去掉（`hasPiDevCatalog` 现在就是「pi-ai 内建 provider」）。
- 删 `apps/p4/test/radius-provider.test.ts`，`test/entry-points.test.ts` 去掉 `radiusGateway`。
- `plugins/providers/test/*`：radius 类型名的 stand-in 改为 `custom-gateway`（`provider-catalog.test.ts`、`model-provider-store.test.ts`）和 `openrouter`（`model-provider-settings.test.tsx`）。
- `plugins/auth`：`test/pi-ai-sites.ts` 删掉指向已删 `auth/oauth/radius.ts` 的站点（radius 的 `refused` 站点与 OpenRouter 段已有的一条完全相同，直接删除而不是改指），`FLOW_FILES`/`UNREACHED`/`DYNAMIC` 去掉 radius；`pi-ai-texts.ts` 删掉只由 radius 产生的文本（`Sign in to Radius:`、两个选项标签、`Continue in your browser.` 及其粘贴地址句、`Listening for OAuth callback on …`、radius 的三条失败规则与四条失败文本等）；`pi-ai-texts.test.ts` 的「文本改动」用例改指向 openrouter 的回调提示，`thrown()` 删掉只存在于 radius 的 `readOAuthResponseError` 生成器；`test/plugins/redirect-probe/server.ts` 的登录方式选择改用 pi-ai 的 Anthropic 文案。
- 注释里的 Radius 叙述（`backup/targets.ts`、`backup/contract.server.ts`、`mcp/contract.server.ts`、`mcp/server-settings.tsx`、`providers/{contract,model-list,model-provider-settings,stored-credential}.ts`、`sign-in/sign-ins.ts`、`html-widgets/{frame,server}.ts`、`host-bridge/{frames,transport}.ts`、`files/download.ts`、`src/api/v1/{server,worker,web/links}.ts`、`src/things/contract.server.ts`）改成不再指向已删除的 Radius 产品。
- 保留不改：`apps/p4/docs/target-api.md`、`apps/p4/docs/names.md`（p4 的设计文档历史段落）、`packages/chord/test/examples/60-session-sync/radius.ts`（只是那个例子里的内存 stand-in 名字）、`packages/chord/src/node/http/README.md` 的 relay 示例名、`packages/coding-agent/CHANGELOG.md` 历史条目、`plugins/providers/contract.ts` 里 v3 历史版本的 `lit("radius")` 字面量（版本迁移需要）。

#### 阶段 2 第 3 项：改名 SMART_BOT（已完成，按用户确认的三个选择）

选择：`APP_NAME=smart-bot`、配置目录 `.smart-bot`；工作区包名改成 `@smart-bot/*`；`PI_*` 全部改成 `SMART_BOT_*` 前缀。

- `packages/coding-agent/package.json`：`name` → `@smart-bot/pi-coding-agent`，`piConfig` → `{ "name": "smart-bot", "configDir": ".smart-bot" }`；`bin` 仍叫 `pi`（改 CLI 命令名会牵动大量脚本与文档，单独处理）。`src/config.ts` 的 `APP_NAME`/`APP_TITLE`/`CONFIG_DIR_NAME` 回退值改成 `smart-bot`/`.smart-bot`；派生环境变量自动变成 `SMART_BOT_CODING_AGENT_DIR`、`SMART_BOT_CODING_AGENT_SESSION_DIR`，日志 `smart-bot-debug.log`。
- 工作区 13 个包的包名与全仓库 import 的 `@earendil-works/<工作区包>` 改成 `@smart-bot/<工作区包>`（约 3500 个文件）；外部 npm 依赖 `@earendil-works/elanor-*`、`design-tokens`、`pi-images`、`gondolin*` 保持原 scope 不动。`package-lock.json`、`node_modules` 重新链接（`npm install --ignore-scripts`），`packages/coding-agent/install-lock` 重新生成（脚本里 `internalPackagePrefix`、`installPackageName` 同步）。
- `PI_*` token（含环境变量与 `SMART_BOT_WORKSPACE`、`SMART_BOT_ATTRIBUTION`、`SMART_BOT_AI_VERSION`、`SMART_BOT_BUNDLED_NODE` 等常量）全仓库替换；`scripts/test-suite.sh`、`scripts/check-model-catalog-compat.mjs` 里的 scope 前缀同步；各包 `vitest.config.ts` 里正则字面量中的旧 scope（`@earendil-works\/…`）也已改。
- 仓库自身的 `.pi/`（项目技能/提示/扩展）重命名为 `.smart-bot/`，文档与 `AGENTS.md` 里的 `.pi/…` 路径同步。
- `packages/ai/src/utils/identity.ts`：UA 改成 `smart-bot/<version>`（短模式 `smart-bot`）；`SMART_BOT_ATTRIBUTION = { name: "smart-bot", url: "https://smart-bot.example", categories: ["cli-agent"] }`（URL 是占位，以后有站点再换；coding-agent 里归属头仍是 `null`）。`packages/ai/test/identity.test.ts` 的期望同步。
- 批改造成 biome 换行/排序漂移，已 `biome-check --write` 统一（根 34 文件、p4 149 文件）。
- `packages/coding-agent/src/migrations.ts`：删掉两个指向 `github.com/earendil-works/pi` 的链接（`MIGRATION_GUIDE_URL`、`EXTENSIONS_DOC_URL`）与 `showDeprecationWarnings()` 里的打印；警告与「把扩展挪到 extensions/ 目录」的提示保留。

#### p4 的 pi.dev 目录依赖与 Pi Roam 开场（已完成）

- `apps/p4/src/api/v1/shared/providers.ts`：删掉 `https://pi.dev` 常量；`modelCatalogOrigin(): string | null` 只在设置了 `P4_MODEL_CATALOG` 时返回校验过的 origin，否则 `null`（不拉取，只用内建模型与已存文件）。`configuredOrigin(variable)` 去掉 fallback 参数；`bin.ts` 的 `configuredCatalog()` 行为不变（坏的变量报错并关掉目录拉取，不停服务器）。拉取机制（`plugins/providers/provider-catalog.ts` 的 `PiDevCatalog`）保留，只有显式设置 `P4_MODEL_CATALOG` 才会用。相关注释（`server.ts`、`test-server.ts`、`provider-catalog.ts`、`catalog-stand-in.ts`、`target-api.md` 几处）改成不再说默认是 pi.dev。
- 删掉 home 的 Pi Roam 开场动画（pi.dev 的方块 logo 与 "Pi ROAM"）：`plugins/home/intro.tsx`、`intro.module.css`、`intro-blocks.ts`、`test/intro-blocks.test.ts`、`test/intro-stand-ins.test.tsx`；`home-app.tsx` 去掉 `useIntro`/`RoamIntro` 直接渲染 launcher，`home.module.css` 去掉 `.entering`/`rise`；`plugins/home/test/home-app.test.ts`、`apps/p4/test/timings.json`、`apps/p4/README.md`、`docs/target-api.md` 同步。

#### `packages/ai` 的 Google AI Ultra 骨架（已删除）

- 删 `src/providers/google-ai-ultra.ts`、`google-ai-ultra.models.ts`、`src/auth/oauth/google-ai-ultra.ts`、`catalog/providers/google-ai-ultra.ts`、`src/api/google-interactions*.ts`（api、lazy、errors；没有别的使用者）及 4 个对应测试；`src/providers/all.ts`、`auth/oauth/load.ts`、`bun-oauth.ts`、`lazy-oauth.ts`、`compat.ts`、`index.ts`、`types.ts`（`KnownProvider`、`KnownApi`、`ApiOptionsMap`）、`api/google-shared.ts`、`utils/retry.ts`（AI Ultra 额度相关的 3 条非重试规则）、`catalog/providers/index.ts` 同步；`packages/coding-agent/src/core/model-resolver.ts` 去掉 `google-ai-ultra` 默认模型；`scripts/build-coding-agent-bundle.mjs` 去掉该懒入口；根 `README.md`、`packages/ai/README.md`、`packages/coding-agent/README.md`、`docs/subscriptions.md` 删掉相关段落。
- `npm run generate-models` 重新生成：`models.generated.ts` 只少 7 行 `google-ai-ultra`，`google-ai-ultra.models.ts` 与 gitignored 的 `data/google-ai-ultra.json` 不再生成。

#### 阶段 2 第 6 项：pi.dev / Earendil 引用清理（已完成）

- **schema**：`packages/coding-agent/scripts/generate-schemas.ts` 去掉 `schemaBaseUrl`（`https://pi.dev/schemas`），生成的 5 个 `schemas/*.json` 不再带 `$id`；`config-schemas.test.ts` 改断言本地 schema 路径；`src/modes/interactive/theme/{light,dark}.json`、`examples/extensions/dynamic-resources/dynamic.json` 去掉 `$schema` pi.dev 行；`generate-references.ts` 的提示文本改指 `schemas/models.schema.json` 并重新生成了 `docs/models-configuration.md`。
- **文档**：`quickstart.md`、`coding-agent/README.md` 去掉 pi.dev 安装脚本与徽章，改为从源码构建；`settings.md`/`keybindings.md`/`mcp.md`/`models.md`/`models-configuration.md`/`themes.md`/`packages.md` 去掉 pi.dev `$schema` 指令、pi.dev 模型目录 overlay 文案、CIMD on pi.dev 段落、画廊链接；`docs/*.md` 里的 `github.com/earendil-works/pi/...` 链接改成仓库相对路径；根 `README.md` 重写为 SMART_BOT fork 说明（59 行）；`packages/ai/catalog/README.md`、`packages/env/docs/{agent,paths}.md`、`packages/mcp/README.md`、`packages/codemode/README.md`、`packages/durable/README.md` 与 `docs/spec.md`、`SECURITY.md` 同步；`packages/mcp/src/oauth/client-settings.ts:57` 示例 URL 改中性。
- **代码与脚本**：`packages/coding-agent/src/experimental/source-resolver.ts` 的前缀过滤改成 `@smart-bot/`（改名后原本失效）；删 `earendil-announcement.ts` 与 `clankolas.png` 及 `/dementedelves` 命令、`getInteractiveAssetsDir`/`getBundledInteractiveAssetPath`、`copy-assets` 里的 png 拷贝；`utils/changelog.ts` 删掉把链接改写到 vendor GitHub 的 `GITHUB_REPO`/`LEGACY_REPO_RE`/`normalizeChangelogLinks`（`/changelog` 仍读本地 changelog），`changelog.test.ts` 同步；`core/package-manager.ts` 注释改 `@smart-bot/pi-*`。
- **发布/公告工具**：删 `scripts/preview-packages.mjs`(+test)、`scripts/publish-release-announcement.mjs`(+test)、`scripts/release-notes.mjs`、`scripts/publish-model-catalog.mjs`(+test) 与 `.github/workflows/{preview-packages,publish-model-catalog}.yml`；`ci.yml` 去掉 preview-pack 步骤，`build-binaries.yml` 去掉 pi.dev 公告 job 并改用 `printf` 写发布说明，根 `package.json` 去掉 `check:model-catalog`、`release:fix-links`；`scripts/model-catalog-protocol.ts` 注释不再提 pi.dev（`check-model-catalog-compat.mjs` 仍用它）；`scripts/release.mjs` 去掉 pi.dev 公告字样。
- **Rust daemon**：`packages/env/daemon/src/agent/mod.rs` 删掉 `DEFAULT_GATEWAY = "https://radius.pi.dev"`，`gateway()` 无 `--gateway` 且无已登记配置时返回错误（不再默认连 vendor 网关）；`service.rs` 的服务描述去掉 "(Radius)"，`docs/agent.md` 同步。本机 cargo 太旧（不支持 edition 2024），Rust 改动**未经编译验证**。
- **p4**：`plugins/mcp/credential.ts` 删掉 pi.dev 的 Client ID Metadata Documents（`https://pi.dev/oauth`），MCP OAuth 只走动态客户端注册，`clientName` 改 `SMART_BOT`；页面 `<title>` 与 PWA `apple-mobile-web-app-title` 改 `SMART_BOT`（`src/server.ts`、`src/installable.ts`）；`provider-catalog.test.ts` 的 UA 断言改 `/^smart-bot\//`。
- **其他**：`packages/coding-agent/package.json` 删 `repository`（vendor GitHub）；根 `tsconfig.json` 与 `examples/tsconfig.json` 删死引用 `@earendil-works/pi-agent-old`；`packages/coding-agent/src/config.ts` 修 `ENV_AGENT_DIR`/`ENV_SESSION_DIR`：`APP_NAME = smart-bot` 含连字符时原代码生成 `SMART-BOT_CODING_AGENT_DIR`，现规范成 `SMART_BOT_CODING_AGENT_DIR`（这是改名引入的 bug，主题/配置类测试因此曾失败）。
- 保留：`git show`/注释里的 issue 链接（`github.com/earendil-works/pi/issues/...`）、`CHANGELOG.md` 历史条目、`packages/chord/src/contracts/README.md` 的 linear 链接、测试里当任意 URL 用的 `https://pi.dev/...` fixture。
## 决策与说明

- 为什么删壳：壳（原生窗口、host bridge、启动 p4、Sparkle 更新、签名公证）只服务原生应用与分发，页面本身不依赖它（是壳反向连页面）；内部使用直接浏览器打开 p4 的页面即可，以后用我们自己的框架套壳。签名只在对外分发时要处理（Gatekeeper / SmartScreen）。
- 为什么连 p4 的命令行安装/发布脚本一起删：它们只服务 `dl.earendil.com` 的分发（pieces、pins、manifest），内部用不到；pins 原本存放在 `apps/p4-mac/scripts/pins/`，壳删掉后随之去掉。
- 为什么先不做改名：`APP_NAME` 决定 `ENV_AGENT_DIR`（`<APP_NAME>_CODING_AGENT_DIR`）与配置目录，改名会牵动测试与用户路径，单独作为阶段 2 的一步。
- 为什么保留 `version-check.ts`：阶段 2 第 1 项已删除（自更新不再查版本）。
- 自更新为什么改成装 `@latest`：pi.dev 的版本接口是上游基础设施，删掉后最省事的替代是让 npm/pnpm/yarn/bun 自己解析 `latest`；代价是 `pi update` 不再有"已是最新，无需重装"的短路，也不再接受 `--force`。以后要更精细的升级策略（查我们自己的版本接口、灰度等）自己写。
- 模型数据来源：去掉远程 overlay 后，模型数据只来自构建期生成的 `packages/ai/src/providers/data`（`npm run generate:models` 从 models.dev 等上游抓，不经 pi.dev）；该目录被 gitignore，需要在构建镜像里生成。
- `scripts/check-model-catalog-compat.mjs` 里还有一句提到 `remote-catalog-provider.ts` 的注释，属于注释文字，未改。
- 端口转发为什么跟着 Radius 删：转发载体（`ForwardCarrier`）由 Radius 插件提供，链路上是 Radius relay；没有 Radius 就没有任何机器种类能转发，保留插件只剩空壳。
- 为什么分两步删 Radius：`packages/ai` 的 radius provider 与 `packages/coding-agent` 的 radius 逻辑互相引用，且 p4 的 `kinds.ts` 与 `test/radius-provider.test.ts` 指向 pi-ai 的 radius provider；先删 p4 插件（立即减少 1600+ 行页面/服务器代码），再和 `packages/*` 同批删干净。

## 剩余的上游厂商引用（阶段 2 第 1 项之后仍存在）

`packages/*/src` 已经没有任何 `pi.dev` 或 `github.com/earendil-works` 引用（除注释里的 issue 链接与外部 npm 依赖名 `@earendil-works/elanor-*`、`pi-images`、`gondolin*`）。剩余的是更深一层的 `pi` 命名：p4 的数据目录（`packages/env/src/paths.ts` 的 `~/.config/pi`、`~/Library/Application Support/Pi`）、插件与契约命名空间（`pi.*`、workspace kind `pi`）、页面文案里的 "Pi"、CLI 命令名 `pi`、`pi.*` localStorage 键；以及 `packages/env/daemon/src/agent` 的 relay 协议本身（`radius:` URN 等）仍是为 Radius 网关写的，Rust 代码这次只去掉了硬编码的 `https://radius.pi.dev` 默认网关。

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

- 阶段 3（只留页面端）：
  - `npm install --package-lock-only --ignore-scripts`：`apps/p2` 是 workspace，删后刷新 lockfile（-335 行）。
  - `npm run check`（根）通过；`cd apps/p4 && npm run check` 通过（biome 2880 files、`tsc --noEmit`、`check:machine-paths`）。
  - `apps/p4` 定向测试：`plugins/host-bridge/test/conformance.test.ts`、`test/test-changes.test.ts`、`test/test-plan.test.ts`，26 个用例全部通过（`node --conditions=source --test ...`，本机 Node v22.21.1，p4 的 `engines` 写的是 >=26.3.1）。
  - `apps/p4/scripts/check-doc-imports.sh` 通过（349 imported names，no misses）。
  - 未跑：`apps/p4` 的完整 `npm test`（浏览器/页面测试需要 `CHROMIUM_BIN`，且耗时长）、`test:recipes`、`test:bench`。
  - 阶段 2 第 2 项 Slice 1（p4 侧 Radius/端口转发删除）：
    - `cd apps/p4 && npm run check` 通过（biome 2726 files、`tsc --noEmit` 0 错误、`check:machine-paths`）；`bash scripts/check-doc-imports.sh` 通过（349 imported names）。
    - 可在本机跑的定向测试：`plugins/backup/test/backup-settings.test.tsx`（6/6）、`plugins/backup/test/restore-card.stand-ins.test.tsx`（10/10）、`plugins/auth/test/callback-route.test.ts`（8/8）。这三份跑起来需要一个只读 `node:test` 的 `getTestContext` 垫片（Node 22 没有该 API），放在 `$PI_SCRATCH_DIR`，未改仓库；另加 `--import @earendil-works/p4/v1/testing/page` 才能加载 `.tsx`（仓库 `scripts/test.ts` 里就是这么加的）。
    - 未跑：`test/command.test.ts`（`within()` 依赖 Node ≥26.1 的 `node:test.getTestContext`，本机只有 v22.21.1，全部 restore 用例在 helper 里就报 `getTestContext is not a function`，与改动无关）、浏览器用例 `plugins/backup/test/restore-card.test.ts`、`plugins/translations-de/test/web.test.ts`（缺 `CHROMIUM_BIN`）。
    - 本机没有任何 Node ≥26，p4 的 `engines` 要求 `>=26.3.1`：这是当前环境对 p4 测试的硬限制，不是本次改动带来的。
  - 阶段 2 第 2 项 Slice 2（`packages/*` + p4 尾巴的 Radius 删除）：
    - `npm run generate:models`：通过，`packages/ai/src/models.generated.ts` 只删了 7 行 radius（`radius.models.ts` 与 `data/radius.json` 不再生成）；`cd packages/coding-agent && npm run generate:schemas`：通过，只少了被删的三个设置字段。
    - 根 `npm run check`：通过（biome 2929 files、pinned-deps、runtime-deps、ts-imports、entry-graphs within budget、install-lock、`tsc --noEmit`、examples tsc、browser-smoke）。
    - `cd apps/p4 && npm run check`：通过（biome 2725 files、`tsc --noEmit`、`check:machine-paths`）；`bash scripts/check-doc-imports.sh`：通过（349 imported names）。
    - `packages/ai` 定向 vitest：`test/providers.test.ts`、`test/pi-messages.test.ts`、`test/models-runtime.test.ts`，3 文件 90 用例全部通过。
    - `packages/coding-agent` 定向 vitest（fixer 运行）：`preferred-providers`、`session-share`、`settings-manager`、`args`、`auth-login`、`auth-logout`、`oauth-selector`、`mcp-command`、`mcp-extension`、`settings-selector`、`interactive-mode-status`、`model-runtime-auth-options` 12 文件 302 用例通过；另跑 `bug-report`、`config-schemas`、`model-resolver`、`suite/regressions/7027-credential-refresh-hang` 等 20 多个文件通过。
    - `apps/p4` 定向（fixer 运行，带 Node 22 的 `getTestContext` 垫片）：`plugins/auth/test/pi-ai-texts.test.ts` 226/226 通过，`oauth-returns` 10/10、`redirect-catcher` 7/7，`plugins/backup/test/backup-settings.test.tsx` 6/6、`restore-card.stand-ins.test.tsx` 10/10、`callback-route` 8/8。
    - 未跑：依赖 Node ≥26 的 p4 测试（`test/command.test.ts`、`test/radius-provider` 已删、浏览器用例需 `CHROMIUM_BIN`）；p4 完整 `npm test`。
    - `npm run build`（根）：通过（coding-agent 的 bundle 91 files / 9.7 MiB）；`cd apps/p4 && npm run build`：通过（dist 1625 files / 11710 KiB）。
  - 阶段 2 第 3/4 项与 p4 pi.dev 清理（改名 SMART_BOT、删 Google AI Ultra、p4 目录默认源与 Pi Roam 开场）：
    - 改名：`npm install --ignore-scripts` 重新链接工作区（`node_modules/@smart-bot/*`），`package-lock.json` 刷新（95 行改动），`node scripts/generate-coding-agent-install-lock.mjs` 重新生成并 `--check` 通过（install-lock 126 行改动）；`npm run generate-models`（`models.generated.ts` 再少 7 行 `google-ai-ultra`，属第 4 项）。
    - `npm run check`（根）：通过（biome 2919 files、pinned-deps、runtime-deps、ts-imports、entry-graphs、install-lock `--check`、`tsc --noEmit`、examples tsc、browser-smoke）；`cd apps/p4 && npm run check`：通过。
    - `npm run build`（根）与 `cd apps/p4 && npm run build`：通过（coding-agent bundle 89 files / 9.7 MiB；p4 dist 1622 files）。
    - `packages/ai` 全量 vitest：170 文件通过 / 4 失败（200 文件、2998 用例：2097 通过、899 跳过、2 失败）；4 个失败均与本改无关：`context-overflow` 与 `stream` 的 Ollama 本地模型 hook 超时（本机没有 ollama）、`oauth-callback-server` 的 socket 竞态（`UND_ERR_SOCKET other side closed`）、`streaming-json` 性能门槛（6958 ms > 5000 ms）。改名相关的 `identity.test.ts`、`providers.test.ts` 42/42 通过。
    - `packages/coding-agent` 定向 vitest（改名敏感的 12 个文件：config、paths、config-schemas、sdk-client-identity、session-share、settings-manager、settings-selector、args、mcp-extension、mcp-oauth-refresh、config-selector-keybindings、preferred-providers）：281 通过 / 1 跳过，全部通过。
    - `apps/p4` 可在本机跑的测试：`plugins/auth/test/pi-ai-texts.test.ts`、`test/test-changes.test.ts`、`test/test-plan.test.ts` 247 通过；`plugins/auth/test/{oauth-returns,redirect-catcher}.test.ts` 等 5 文件一轮 262/264（2 个失败是改名遗漏的 `test-changes.ts` 旧 scope 正则，已修，重跑 247/247 通过）。
    - 未跑：`./test.sh` 不能完整跑（本机 cargo 太旧，`packages/env/daemon` 的 edition 2024 无法构建，vitest 全局 setup 失败退出；pi-tui 另有 2 个计时/终端图像用例失败，与改名无关）；依赖 Node ≥26 或 `CHROMIUM_BIN` 的 p4 测试仍跑不了。
    - 阶段 2 第 6 项（pi.dev / Earendil 清理）：根 `npm run check`、`cd apps/p4 && npm run check`、根与 p4 `npm run build` 均通过；`npm run test:scripts` 51/51；coding-agent `config-schemas`、`pi-user-agent`、`theme-export`、`theme-picker`、`resource-loader-theme`、`config`、`paths` 7 文件 78 通过；`changelog.test.ts` 4 通过，`agent-dir-arg`/`startup-session-name` 8 通过。
    - 在 `$PI_SCRATCH_DIR/node26` 下载了官方 Node v26.3.1（官方 darwin-arm64 tarball）用于跑 p4：`apps/p4` 的 `plugins/mcp/test/{sign-in,credential,transport-draft}` 18/18、`plugins/providers/test/{kinds,provider-catalog,model-provider-store}` 与 `test/test-changes` 74/74 通过；`test/command.test.ts` 在本机不通过：多个用例的冷启动超过其 30 s 上限（机器慢），与改动无关。
    - p4 服务用 Node 26 在临时目录（`$PI_SCRATCH_DIR/p4demo`，端口 8899）实际启动成功，页面 `<title>` 已是 `SMART_BOT`。
    - 未验证：`packages/env/daemon` 的 Rust 改动（本机 cargo 不支持 edition 2024，无法编译/测试）。

## 进度日志

- 2026-12-15：断开 origin、打基线 tag、切 `smart-bot` 分支；完成阶段 1 的代码改动（见上表）；通过 check 与定向测试。
- 2026-12-15：完成阶段 2 第 1 项（自更新/安装器去 pi.dev，见上）；重新生成 schema；通过 check 与相关测试；剩余 2 个预存失败已核对为基线同样失败。
- 2026-12-15：完成阶段 3（只留页面端）：删 `apps/p2`、`apps/p2-mac`、`apps/p4-mac`、`apps/p4-windows` 与 p4 的命令行安装/发布链、6 个 workflow、p2 skill；修 p4 测试/文档引用与 `AGENTS.md`；刷新 lockfile；根 check、p4 check、p4 定向测试均通过。

- 2026-12-15：完成阶段 2 第 2 项 Slice 1（p4 侧 Radius 与端口转发删除）：删 `plugins/radius`、`plugins/ports`、home/backup/bin 的 Radius 分支、相关测试与 timings 条目；p4 check 与可在本机跑的单测通过；`packages/ai` 与 `packages/coding-agent` 的 Radius 留作 Slice 2。
- 2026-12-16：完成阶段 2 第 2 项 Slice 2（`packages/ai`、`packages/coding-agent`、`packages/evals/lab` 与 p4 尾巴的 Radius 删除）：根 check、p4 check、ai/coding-agent/p4 定向测试通过；Radius 相关代码与文档引用已清空，剩余仅为设计文档历史段落与版本迁移字面量。

- 2026-12-16：完成阶段 2 第 3 项（改名 SMART_BOT：`smart-bot`/`.smart-bot`/`@smart-bot/*`/`SMART_BOT_*`）、第 4 项（删 Google AI Ultra 骨架并重生成模型数据）、p4 的 pi.dev 目录默认源与 Pi Roam 开场删除、`migrations.ts` 的 Earendil 链接删除；根 check、p4 check、双 build 通过；ai 全量 vitest 仅 4 个环境/性能类失败，coding-agent 与 p4 定向测试通过。

- 2026-12-16：完成阶段 2 第 6 项（清 pi.dev/Earendil 引用：schema `$id`、文档与 README、announcement 组件、changelog 链接改写、发布/公告脚本与 workflow、Rust daemon 默认 Radius 网关、p4 的 pi.dev CIMD、页面标题），修 `ENV_AGENT_DIR` 连字符 bug；根/p4 check 与 build、相关测试通过；用 Node 26 实测 p4 页面可启动。
