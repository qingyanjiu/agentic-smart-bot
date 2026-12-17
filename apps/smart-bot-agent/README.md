# smart-bot-agent

Standalone SMART_BOT agent WebSocket service for external business apps. It wraps `createAgentSession` from
`@smart-bot/pi-coding-agent` and speaks the protocol of agentic-app's `agent/smart_bot_bridge.py`
(`AGENT_BACKEND=smart-bot`), so the business app keeps its own WebSocket API and session storage while pi runs
the agent loop, the model calls, and the MCP tools.

## Configuration ownership

When used with agentic-app, agentic-app is the **single source of truth** (model, business MCP servers, system
prompt). This service polls agentic-app's `GET /internal/smart-bot/config`:

- first pull runs at startup; failures retry every 5s (capped by the poll interval);
- after a successful pull, polls again every `SMART_BOT_AGENT_CONFIG_POLL_SECONDS` (default **30s**);
- an unchanged config is skipped field by field — no file writes, no model/MCP rebuild, sessions untouched;
- a changed config rewrites `<SMART_BOT_AGENT_DIR>/models.json`, `mcp.json`, `system-prompt.md` (secrets are
  env references, files mode 0600), swaps the model runtime, disposes idle sessions and retires running ones
  after their turn. agentic-app resends history, so the next turn continues the conversation.

Do not configure LLM/MCP/prompt here for the integrated setup; only process-level settings (listen address,
directories, session TTL, `SMART_BOT_AGENT_CONFIG_URL`, poll interval, token) live in this service's `.env`.
Standalone debugging (no agentic-app) still works through optional `LLM_*` / `SMART_BOT_AGENT_MCP_FILE` /
`SMART_BOT_AGENT_SYSTEM_PROMPT_FILE` env vars; a pulled upstream config overrides them.

## What it runs

- One pi `AgentSession` per `user_id:session_id` (in memory, `SessionManager.inMemory()`; idle sessions are
  disposed after `SMART_BOT_AGENT_SESSION_TTL_SECONDS`, default 1800).
- Tools: `read`, `ls`, `grep`, `find` (read-only file tools) plus every MCP tool (`mcp__*`).
  `bash`, `edit`, and `write` stay disabled.
- Working directory `SMART_BOT_AGENT_WORKSPACE` (default `<SMART_BOT_AGENT_HOME>/knowledge`): put business rules,
  field dictionaries, examples, or skills there; pi reads them with the read-only tools and discovers
  `AGENTS.md`/skills from it.
- Own agent directory `SMART_BOT_AGENT_DIR` (default `<SMART_BOT_AGENT_HOME>/agent`): the service writes the
  runtime files there and sets `SMART_BOT_CODING_AGENT_DIR` to it so pi never touches `~/.smart-bot`.
- HTTP `GET /health` answers `ok`; WebSocket on `SMART_BOT_AGENT_PATH` (default `/agent`).

## Protocol (one turn per WebSocket connection)

Client → service:

```json
{"type":"turn","user_id":"u1","session_id":"s1","query":"现在园区有多少人","mode":"loop","history":[]}
{"type":"stop"}
```

Service → client:

```json
{"type":"delta","text":"实时在园"}
{"type":"tool_start","name":"mcp__local__getTodayPersonnelAffairs"}
{"type":"tool_end","name":"mcp__local__getTodayPersonnelAffairs","is_error":false,"preview":"..."}
{"type":"error","message":"..."}
{"type":"done","stop_reason":"answered","text":"实时在园 12 人"}
```

`stop_reason` is `answered`, `aborted`, or `error`. `list` and `ask` are in the protocol shape but not
emitted yet. Configuration is pulled out of band over HTTP, never sent in the chat WebSocket.

`history` seeds a cold session: when there is no live session for the conversation (first turn after
the service starts or restarts, a config change, or a turn routed to another instance), the service appends
the `history` user/assistant messages to a new pi session before running the turn (newest 40 messages and
20,000 characters; oldest turns are dropped first, and leading assistant entries are skipped). A live
session ignores `history` because it already holds its transcript. Persistence is agentic-app's
`chat_messages` (SQLite/MySQL): the app sends the stored history on every turn, so the conversation
continues after a service restart. The service itself keeps sessions in memory only; only final answer
text is in that history (tool calls are not replayed).

## Environment

Process-level settings (used in both integrated and standalone modes):

| Variable | Default | Purpose |
| --- | --- | --- |
| `SMART_BOT_AGENT_HOST` | `127.0.0.1` | Listen host |
| `SMART_BOT_AGENT_PORT` | `8100` | Listen port |
| `SMART_BOT_AGENT_PATH` | `/agent` | WebSocket path (must match the path of agentic-app's `SMART_BOT_AGENT_URL`) |
| `SMART_BOT_AGENT_CONFIG_URL` | — | agentic-app's `GET /internal/smart-bot/config` URL; enables periodic config pulling |
| `SMART_BOT_AGENT_CONFIG_TOKEN` | — | Shared token (`X-Smart-Bot-Token`) when agentic-app sets `SMART_BOT_CONFIG_TOKEN` |
| `SMART_BOT_AGENT_WS_TOKEN` | — | Shared token for the `/agent` WebSocket upgrade (`X-Smart-Bot-Token`); falls back to `SMART_BOT_AGENT_CONFIG_TOKEN`; empty keeps local dev open |
| `SMART_BOT_AGENT_CONFIG_POLL_SECONDS` | `30` | Poll interval after a successful pull; failures retry every 5s |
| `SMART_BOT_AGENT_HOME` | `apps/smart-bot-agent/data` | Base directory |
| `SMART_BOT_AGENT_DIR` | `<home>/agent` | agent directory (models.json, mcp.json, system-prompt.md, settings) |
| `SMART_BOT_AGENT_WORKSPACE` | `<home>/knowledge` | Agent working directory (read-only knowledge files) |
| `SMART_BOT_AGENT_MODEL_CONTEXT_WINDOW` | `128000` | Model context window written to models.json (also for pulled config) |
| `SMART_BOT_AGENT_MODEL_MAX_TOKENS` | `16384` | Fallback max output tokens when the pulled config has no `max_tokens` |
| `SMART_BOT_AGENT_SESSION_TTL_SECONDS` | `1800` | Idle session lifetime |
| `SMART_BOT_AGENT_MCP_STARTUP_WAIT_MS` | `10000` | How long the first prompt waits for direct MCP servers to connect |

Optional standalone debugging only (ignored/overridden once an upstream config is pulled):

| Variable | Default | Purpose |
| --- | --- | --- |
| `LLM_BASE_URL` | — | OpenAI-compatible endpoint base URL; all three `LLM_*` must be set to enable standalone mode |
| `LLM_MODEL` | — | Model id |
| `LLM_API_KEY` | — | Key (falls back to `OPENAI_API_KEY` when empty); `models.json` only references the env var |
| `SMART_BOT_AGENT_MCP_FILE` | — | Path to an `mcpServers` JSON file; copied to `<agentDir>/mcp.json` on startup |
| `MCP_API_KEY` | — | Not read by the service; interpolated into standalone `mcp.json` headers like `Bearer ${MCP_API_KEY}` |
| `SMART_BOT_AGENT_SYSTEM_PROMPT_FILE` | — | Path to a system prompt file replacing pi's default coding prompt |

Every variable is documented in `.env.example` (defaults, path resolution, fallback rules).

## Run

The workspace packages must be built first (`npm run build` at the repo root), and Node >= 22.19
(Node 26 recommended) runs the TypeScript sources directly.

Put the configuration in `apps/smart-bot-agent/.env` (copy `.env.example`, edit; `.env` is
gitignored) — no shell exports needed:

```bash
cp apps/smart-bot-agent/.env.example apps/smart-bot-agent/.env
# set SMART_BOT_AGENT_CONFIG_URL (and token if agentic-app sets SMART_BOT_CONFIG_TOKEN);
# only check HOST / PORT / PATH, directories and tuning; no LLM/MCP/prompt here

cd /Users/louisliu/dev/AI_projects/pi
node --env-file=apps/smart-bot-agent/.env apps/smart-bot-agent/src/main.ts
# or, from the repo root with npm (reads apps/smart-bot-agent/.env):
npm run start --workspace=@smart-bot/agent-service
```

Shell variables already exported override the `.env` values. A one-off run can also use
`--env-file-if-exists=.env` from inside `apps/smart-bot-agent/`.

Then point agentic-app at it by adding to its `.env`:

```bash
AGENT_BACKEND=smart-bot
SMART_BOT_AGENT_URL=ws://127.0.0.1:8100/agent
```

Model (`LLM_*`), business MCP (`config/mcp_servers.yaml` or `MCP_SERVERS_JSON`, `MCP_BASE_URL`,
`MCP_API_KEY`, `MCP_CALL_TIMEOUT`) and the system prompt (`SMART_BOT_SYSTEM_PROMPT_FILE`, default
`config/smart_bot_prompt.md`) stay configured in agentic-app and are pulled automatically from
`http://<agentic-app>/internal/smart-bot/config`.

## MCP configuration

In integrated mode there is no `mcp.json` to maintain here: agentic-app reads `config/mcp_servers.yaml`
(or `MCP_SERVERS_JSON`) and converts every non-`direct_client` server into the config payload:

- HTTP servers become `url` + `headers` (complete URL, `Authorization: Bearer <MCP_API_KEY>`, timeout
  `MCP_CALL_TIMEOUT`); headers are written as env references.
- stdio servers become `command` + `args` + `env` (plus timeout); env values are written as env references,
  not plaintext, into `<agentDir>/mcp.json`.

The service writes `<agentDir>/mcp.json` with `exposure: "direct"` and skips `direct_client` entries
(scene / knowledge). Use agentic-app's `SMART_BOT_MCP_SERVERS=local,devicequery,search` to limit which
server keys are exposed. The template includes `search` (`uvx --from free-search-mcp==1.0.1 free-search-mcp`,
pinned version, free and keyless; requires `uv`/`uvx` in the service PATH). **This service currently loads only the MCP extension** (no codemode and no
tool_search), so `direct` is required; `codemode` / `deferred` stay unreachable until `createCodemodeExtension`
/ `createToolSearchExtension` are added to `extensionFactories` in `src/sessions.ts`.

Standalone `mcp.example.json` shows the `mcpServers` shape pi accepts (`url`, `headers`, or `command`,
`args`, `env`; `exposure`, `timeout`, `enabled`, `toolExposure`); JSON has no comments, so the fields are
listed in `.env.example`.

## Skills

pi skill discovery is enabled through `DefaultResourceLoader`; no skill is bundled by default. Each skill
is a directory containing `SKILL.md`, discovered from:

- agent-level: `<SMART_BOT_AGENT_DIR>/skills/<name>/SKILL.md` (default `data/agent/skills/`)
- project-level: `<SMART_BOT_AGENT_WORKSPACE>/.smart-bot/skills/<name>/SKILL.md` (default
  `data/knowledge/.smart-bot/skills/`)

Available skills are injected into the system prompt at session creation; the model reads `SKILL.md` with
the `read` tool. Skills are loaded only when a pi session is created, so after adding or editing a skill
use a new session (`session_id`), restart the service, or wait for a config update to dispose old sessions.
There is no dedicated skill env var, management API, or agentic-app config delivery yet; skills are
filesystem-managed on the smart-bot-agent host. Only `read`, `ls`, `grep`, `find`, and `mcp__*` tools are
enabled (`bash`, `edit`, `write` are disabled), so skills that need shell execution or file writes do not
work; use instruction-only skills or MCP-backed skills.

## Security notes

- The config endpoint carries the model key and MCP tokens over HTTP. Keep both services on loopback or a
  trusted network; set `SMART_BOT_CONFIG_TOKEN` in agentic-app and the same value in
  `SMART_BOT_AGENT_CONFIG_TOKEN` here when not on loopback. The `/agent` WebSocket requires the same
  shared token in `X-Smart-Bot-Token` when `SMART_BOT_AGENT_WS_TOKEN` (or `SMART_BOT_AGENT_CONFIG_TOKEN`)
  is set; it has no per-user auth, so never expose it to untrusted clients.
- Only read-only file tools are enabled, but `read`/`grep` can still read every file the service user
  can read. Run the service as a dedicated low-privilege user/container and keep secrets outside the
  workspace; for hard isolation use a read-only mount or container.
- Every business system sharing one service shares its workspace files; split deployments (one service
  per business system) or per-system workspaces if their files must not mix.
