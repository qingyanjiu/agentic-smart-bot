# SMART_BOT 依赖关系

记录 `packages/*`、`apps/*` 之间在 workspace 内部的 runtime 依赖（只看 `dependencies` 里的 `@earendil-works/*`，`devDependencies` 不计）。数据来自各 `package.json`，用于决定我们的客户端要带哪些包。

## 客户端主线（coding-agent 及其依赖）

```
packages/coding-agent   CLI · TUI · SDK(createAgentSession) · RPC(--mode rpc)
 ├─ packages/agent           agent 运行时：工具调用循环、状态、传输抽象
 │   ├─ packages/ai ────────► packages/schema
 │   │                └─────► packages/telemetry
 │   └─ packages/schema
 ├─ packages/ai              （同上）
 ├─ packages/codemode        沙箱 JS 执行（quickjs-wasi），无内部依赖
 ├─ packages/mcp             MCP 客户端，依赖 schema
 ├─ packages/tui             终端 UI 库，无内部依赖
 └─ packages/schema
```

```mermaid
graph TD
  CA["coding-agent<br/>(CLI/TUI/SDK/RPC)"]
  AG["agent"]
  AI["ai<br/>(多 provider LLM API)"]
  CM["codemode<br/>(沙箱 JS)"]
  MC["mcp<br/>(MCP 客户端)"]
  TU["tui<br/>(终端 UI 库)"]
  SC["schema<br/>(JSON Schema 校验)"]
  TE["telemetry"]

  CA --> AG
  CA --> AI
  CA --> CM
  CA --> MC
  CA --> TU
  CA --> SC
  AG --> AI
  AG --> SC
  AI --> SC
  AI --> TE
  MC --> SC
```

`coding-agent` 的 6 个内部依赖全是硬依赖（都在 `dependencies` 里，不是可选 peer）。带来 8 个包：`coding-agent`、`agent`、`ai`、`codemode`、`mcp`、`tui`、`schema`、`telemetry`。

## 服务端栈（p4 / p2 及其依赖）

```
packages/chord   跨进程对象运行时：契约、文档、存储、插件热加载、HTTP、worker
 │  └─ schema, telemetry
packages/durable 会话/任务/文档运行时（建在 chord 上）
 │  └─ chord, ai, codemode, schema, telemetry (+ 外部 pi-images、diff、photon)
packages/env     远程执行环境：daemon（Rust）+ @ 补全 / 持留终端 / 远端机器
 │  └─ chord, durable
packages/evals   评测，无内部依赖

apps/p2  原型（官方已标注废弃）：Node 服务器 + Web UI
apps/p4  新一代服务器 + 插件 + 页面：chord, ai, codemode, durable, env, mcp, schema + UI 外部包
apps/p2-mac / p4-mac / p4-windows  原生壳（macOS SwiftUI+WebView、Windows C#/.NET），不是 npm 包
```

```mermaid
graph TD
  P4["apps/p4<br/>(服务器 + 插件 + 页面)"]
  P2["apps/p2<br/>(原型, 将废弃)"]
  CH["chord"]
  DU["durable"]
  EN["env"]
  AI2["ai"]
  CM2["codemode"]
  MC2["mcp"]
  SC2["schema"]
  TE2["telemetry"]
  EV["evals"]

  P4 --> CH
  P4 --> AI2
  P4 --> CM2
  P4 --> DU
  P4 --> EN
  P4 --> MC2
  P4 --> SC2
  P2 --> CH
  P2 --> AI2
  P2 --> CM2
  P2 --> DU
  P2 --> EN
  P2 --> MC2
  P2 --> SC2
  P2 --> TE2
  DU --> CH
  DU --> AI2
  DU --> CM2
  DU --> SC2
  DU --> TE2
  EN --> CH
  EN --> DU
  CH --> SC2
  CH --> TE2
```

## 每个包的职责与依赖

| 包 | 一句话 | 内部 runtime 依赖 | 外部 runtime 依赖数 |
|---|---|---|---|
| `coding-agent` | `pi` 本尊：CLI、TUI、工具、会话、扩展；SDK 与 RPC | agent, ai, codemode, mcp, schema, tui | 17 |
| `agent` | agent 运行时：工具调用循环、状态、传输 | ai, schema | 0 |
| `ai` | 统一多 provider LLM API、模型目录、OAuth | schema, telemetry | 9 |
| `tui` | 终端 UI 库（差分渲染） | — | 3 |
| `schema` | JSON Schema 校验（无 eval） | — | 0 |
| `telemetry` | 与厂商无关的遥测契约 | — | 0 |
| `mcp` | MCP 客户端（OAuth、工具发现） | schema | 1 |
| `codemode` | 沙箱 JS 执行，只能调用工具 | — | 1 |
| `chord` | 跨进程对象运行时、插件、HTTP、worker | schema, telemetry | 0 |
| `durable` | 会话/任务/文档运行时（建在 chord 上） | chord, ai, codemode, schema, telemetry | 2 |
| `env` | 远程执行环境（Rust daemon） | chord, durable | 0 |
| `evals` | 评测 | — | 0 |

`apps/p2` 与 `apps/p4` 还依赖若干外部 UI 包（`@earendil-works/elanor-*`、`design-tokens`、`pi-images` 等），不在本仓库内。

## 对 SMART_BOT 的含义

- **最小客户端**（走 SDK 或 RPC，自写界面）：`coding-agent` 及其 7 个传递依赖，共 8 个包。
- **不需要**：`chord`、`durable`、`env`、`evals`，以及 `apps/` 下的 5 个应用。
- `codemode` 与 `mcp` 是 `coding-agent` 的硬依赖，不能只带 6 个包；它们各只有 1 个外部依赖（`quickjs-wasi`、`cross-spawn`）。
- `packages/ai/src/providers/data` 是构建期生成的模型数据（gitignored），打包客户端时要一起产出，见 `migration.md`。
