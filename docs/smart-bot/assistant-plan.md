# SMART_BOT 对话助手改造方案

本文件记录目标形态、已定决策、对接流程和分阶段计划；实现进展写进 `migration.md` 的日志。

## 目标与已定决策

目标：把 p4 从"本机 coding 工作台"改成一个可嵌入业务系统的**对话智能体页面服务**，客户通过业务系统的页面（iframe 浮层）使用，管理员在独立后台配置模型和接入。

| 主题 | 决策 |
| --- | --- |
| 形态 | 一个服务实例；不做 SaaS、不做租户；面向多个业务系统嵌入；后台管理页独立 |
| 客户端用户 | 身份来自业务系统 JWT（只带 `userId`）；业务系统已有鉴权接口校验是否已登录；助手服务端拿 JWT 调该接口确认并取 `userId` |
| 业务系统（接入方） | 后台每条配置：名称、公开 `appKey`、鉴权接口地址、允许嵌入的 origin、MCP 地址与 token、系统提示词、默认模型；不是租户 |
| 用户唯一性 | `(业务系统 appKey, userId)`；用户的会话/历史按它归属 |
| 管理员 | SMART_BOT 自带账号密码（哈希存储）+ 独立 `/admin` 页面登录，与业务系统解耦 |
| 模型 | 后台统一配置（provider、key、默认模型、可选模型），所有用户共用 |
| MCP | 业务系统已有 MCP，后台只需配地址和 token；token 是业务系统级（防未授权连接），MCP 不按用户区分数据 |
| 嵌入 | iframe 浮层 + 我们提供的 embed 小脚本；业务系统前端放一个按钮即可 |
| 鉴权拦截 | 打开助手时鉴权；对话中每轮/连接检查；失效返回 `auth_required`，前端拦截并提示重新登录业务系统 |
| 文案 | 先改可见的 Pi 文案；`pi.*` 命名空间、`pi.sign-in` 存储键、`~/.config/pi` 数据目录等深层命名后置 |

## 嵌入与鉴权流程

```text
业务系统页面                      SMART_BOT 页面(iframe)              SMART_BOT 后端                 业务系统后端
  │ 点"助手"按钮                        │                                  │                              │
  ├─ embed.js 挂 iframe ────────────────►│                                  │                              │
  │                                      │ iframe 就绪                      │                              │
  ├─ postMessage {appKey, jwt} ─────────►│                                  │                              │
  │                                      ├─ POST /x/pi.access/session ─────►│                              │
  │                                      │    {appKey, jwt}                 │                              │
  │                                      │                                  ├─ 按 appKey 查业务系统配置    │
  │                                      │                                  ├─ 调鉴权接口 (Bearer jwt) ───►│
  │                                      │                                  │◄──── {userId} ───────────────┤
  │                                      │                                  ├─ person = (appKey, userId)  │
  │                                      │                                  ├─ 签发助手会话 token          │
  │                                      │◄──── {token} ────────────────────┤                              │
  │                                      │ 连 WS /chord，进入对话            │                              │
  │                                      │                                  │                              │
  │                                      │ 每轮/连接检查：会话过期或复检未通过 → auth_required           │
  │                                      │◄── embed.js 提示/重新取 JWT 再走一遍                             │
```

- 业务系统前端改动：一个按钮 + `embed.js`（iframe 浮层、postMessage 握手、`auth_required` 处理）。
- 业务系统后端改动：鉴权接口需可被助手服务端调用并返回 `userId`（现有接口若只返回布尔，加一个返回 `userId` 的字段即可）。
- JWT 不进 URL 查询参数（首次握手可用 `postMessage`），不进服务端访问日志。
- 助手自己的会话 token 与 `(appKey, userId)` 绑定，有自己的有效期；业务 JWT 过期或复检失败即拦截。

## 技术落点

复用 p4 已有的：会话/worker（Durable）、transcript、harness、MCP 插件、secrets、frame-ancestors 机制、sign-in 的 provider/flow 机制（`SignInProviders`、`SignInFlow`）。

新增/改造：

1. **新插件 `apps/p4/plugins/access/`（`pi.access`）** —— 接入与管理员基座
   - 表：管理员账号（用户名 + 密码哈希）、管理员会话、业务系统配置（`appKey`、名称、鉴权接口地址、允许 origin、MCP 地址与 token 引用、提示词、默认模型）。
   - 管理员登录/登出与 admin API（后台页面调用）。
   - 业务系统配置 CRUD。
   - 业务 JWT 换登录：`POST /x/pi.access/session`（或复用 sign-in provider `business`）：校验 JWT → person 键 `(appKey, userId)` → 签发助手 token；对话复检与 `auth_required`。
   - 密码哈希用 `node:crypto` 的 scrypt；MCP token 等密钥走 secrets 插件。
2. **客户端对话页 `apps/p4/plugins/assistant/`** —— 精简 chat
   - 会话列表（只列自己的）、消息流、工具调用展示、停止/重试、流式输出。
   - 只注册对话入口；客户视图不出现 coding / terminals / files / notes 等应用。
   - `embed.js` + iframe 握手；页面 CSP `frame-ancestors` 允许该业务系统配置的 origin。
3. **管理后台页 `/admin`**（独立于客户端页）
   - 管理员登录；模型配置（provider、key、默认/可选模型）；业务系统列表与配置（含允许 origin、MCP 地址与 token、提示词）；可用英文/中文界面，先用简单静态页面 + JSON API。
4. **统一模型配置**
   - 平台级模型配置（key 存 secrets），会话按它选模型；用户在对话里只能选后台允许的模型。
5. **工具与 MCP**
   - 客户会话的 agent 工具只开放该业务系统配置的 MCP 工具；系统提示词来自业务系统配置。
   - harness 需支持对主智能体做工具裁剪（现有 `tool-allowlist.ts` 只给子智能体）。
   - MCP 连接按业务系统配置（地址 + token），一个业务系统内的会话共用。
6. **文案**
   - 客户端页面和助手可见的 Pi 文案改 SMART_BOT。

## 分阶段

- **S1 接入与管理员基座**：`access` 插件（管理员账号/登录、业务系统配置、业务 JWT 换登录接口/登录 provider、复检），含单测；`cd apps/p4 && npm run check` 通过。
- **S2 客户端对话页 + 嵌入**：`assistant` 页面插件（chat-only 入口）、会话列表与消息流、`embed.js`、iframe CSP 允许 origin、`auth_required` 处理。
- **S3 管理后台 + 统一模型 + 业务系统 MCP 接入 + 工具裁剪**：`/admin` 页面、模型配置、业务系统 MCP 连接、主智能体工具只保留 MCP、提示词注入。
- **S4 部署与收尾**：Node 26.3.1 部署（HTTPS/反向代理）、数据目录与备份、审计日志、可见文案。

## 风险与待定

- **MCP 单 token 的边界**：MCP 不按用户区分数据，同一业务系统的所有客户在助手里能看到该 token 范围内同样的数据。若以后需要“每个客户只看自己的数据”，要在 MCP 工具参数里带用户上下文，或业务系统 MCP 接受每用户 token。
- **iframe 第三方存储**：助手与业务系统不同站点时，iframe 内的 cookie/localStorage 受浏览器第三方存储限制；初始方案把助手会话 token 放内存/sessionStorage，每次打开用业务 JWT 换；需要长期登录时可同域反代。
- **业务鉴权接口契约**：需服务端可调用、返回 `userId`（以及可选姓名）；JWT 的 `exp` 用来决定复检时机。
- **现有 p4 的单 Pi 登录模型**：owner/invite 链接登录继续保留给管理员/开发；客户端用户走业务 JWT 登录（新建 person，按 `(appKey, userId)` 唯一）。已有会话/things/harness/MCP 复用，需要让会话归属到该 person。
- **深层命名未改**：`pi.*` 插件与契约名、`pi.sign-in` 等存储键、`~/.config/pi` 数据目录、CLI 名 `pi`。
