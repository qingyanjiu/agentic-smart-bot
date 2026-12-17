// Config and agent-directory preparation tests (apps/smart-bot-agent/src/config.ts).
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import {
	applyPushedConfigToDir,
	LLM_PROVIDER_ID,
	loadServiceConfig,
	PUSHED_LLM_API_KEY_ENV,
	prepareAgentDir,
	sameAgentConfig,
} from "../src/config.ts";
import type { AgentConfig } from "../src/protocol.ts";

const ENV_KEYS = [
	"LLM_BASE_URL",
	"LLM_MODEL",
	"LLM_API_KEY",
	"OPENAI_API_KEY",
	PUSHED_LLM_API_KEY_ENV,
	"SMART_BOT_AGENT_HOME",
	"SMART_BOT_AGENT_DIR",
	"SMART_BOT_AGENT_WORKSPACE",
	"SMART_BOT_AGENT_MCP_FILE",
	"SMART_BOT_AGENT_SYSTEM_PROMPT_FILE",
	"SMART_BOT_AGENT_CONFIG_URL",
	"SMART_BOT_AGENT_CONFIG_TOKEN",
	"SMART_BOT_AGENT_CONFIG_POLL_SECONDS",
	"SMART_BOT_CODING_AGENT_DIR",
] as const;

let saved: Record<string, string | undefined>;
let dir: string;

beforeEach(() => {
	saved = {};
	for (const key of ENV_KEYS) {
		saved[key] = process.env[key];
		delete process.env[key];
	}
	dir = mkdtempSync(join(tmpdir(), "smart-bot-agent-test-"));
});

afterEach(() => {
	for (const key of ENV_KEYS) {
		const value = saved[key];
		if (value === undefined) delete process.env[key];
		else process.env[key] = value;
	}
	for (const key of Object.keys(process.env)) {
		if (key.startsWith("SMART_BOT_AGENT_MCP_HEADER_") || key.startsWith("SMART_BOT_AGENT_MCP_ENV_")) {
			delete process.env[key];
		}
	}
	rmSync(dir, { recursive: true, force: true });
});

describe("loadServiceConfig", () => {
	it("starts without LLM_* env and leaves the standalone config empty", () => {
		process.env.SMART_BOT_AGENT_HOME = dir;
		const config = loadServiceConfig();
		assert.equal(config.standalone, undefined);
		assert.equal(config.port, 8100);
		assert.equal(config.path, "/agent");
		assert.equal(config.agentDir, join(dir, "agent"));
		assert.equal(config.workspace, join(dir, "knowledge"));
		assert.equal(config.sessionTtlMs, 1800 * 1000);
	});

	it("falls back to OPENAI_API_KEY and reads standalone defaults", () => {
		process.env.LLM_BASE_URL = "https://api.deepseek.com/v1";
		process.env.LLM_MODEL = "deepseek-flash";
		process.env.OPENAI_API_KEY = "sk-test";
		process.env.SMART_BOT_AGENT_HOME = dir;
		const config = loadServiceConfig();
		assert.equal(config.standalone?.modelApiKeyEnv, "OPENAI_API_KEY");
		assert.equal(config.standalone?.modelId, "deepseek-flash");
	});

	it("reads the upstream config pull source with default 30s interval", () => {
		process.env.SMART_BOT_AGENT_HOME = dir;
		process.env.SMART_BOT_AGENT_CONFIG_URL = "http://127.0.0.1:8001/internal/smart-bot/config";
		process.env.SMART_BOT_AGENT_CONFIG_TOKEN = "shared";
		const config = loadServiceConfig();
		assert.deepEqual(config.upstreamConfig, {
			url: "http://127.0.0.1:8001/internal/smart-bot/config",
			token: "shared",
			intervalMs: 30_000,
		});
		assert.equal(config.standalone, undefined);
	});

	it("reads a custom poll interval and rejects non-http config URLs", () => {
		process.env.SMART_BOT_AGENT_HOME = dir;
		process.env.SMART_BOT_AGENT_CONFIG_URL = "http://127.0.0.1:8001/internal/smart-bot/config";
		process.env.SMART_BOT_AGENT_CONFIG_POLL_SECONDS = "15";
		const config = loadServiceConfig();
		assert.equal(config.upstreamConfig?.intervalMs, 15_000);
		assert.equal(config.upstreamConfig?.token, undefined);

		process.env.SMART_BOT_AGENT_CONFIG_URL = "ftp://127.0.0.1/config";
		assert.throws(() => loadServiceConfig(), /must be an http\(s\) URL/);
	});
});

describe("prepareAgentDir", () => {
	it("only prepares directories when no standalone LLM_* is set", () => {
		process.env.SMART_BOT_AGENT_HOME = dir;
		const config = loadServiceConfig();
		const prepared = prepareAgentDir(config);
		assert.equal(prepared.modelsReady, false);
		assert.equal(prepared.mcpSource, "none");
		assert.equal(prepared.promptPath, undefined);
		assert.equal(process.env.SMART_BOT_CODING_AGENT_DIR, config.agentDir);
		assert.equal(existsSync(prepared.modelsPath), false);
	});

	it("writes models.json with an env reference and mcp.json from SMART_BOT_AGENT_MCP_FILE", () => {
		const mcpSource = join(dir, "mcp.source.json");
		writeFileSync(
			mcpSource,
			JSON.stringify({
				mcpServers: {
					person: { url: "http://127.0.0.1:2223/mcp/personStatus", headers: { Authorization: "Bearer ${MCP_API_KEY}" } },
				},
			}),
		);
		process.env.LLM_BASE_URL = "https://api.deepseek.com/v1";
		process.env.LLM_MODEL = "deepseek-flash";
		process.env.LLM_API_KEY = "sk-test";
		process.env.SMART_BOT_AGENT_HOME = dir;
		process.env.SMART_BOT_AGENT_MCP_FILE = mcpSource;

		const config = loadServiceConfig();
		const prepared = prepareAgentDir(config);
		assert.equal(prepared.modelsReady, true);
		assert.equal(prepared.mcpSource, "file");
		assert.equal(prepared.mcpServers, 1);
		assert.equal(process.env.SMART_BOT_CODING_AGENT_DIR, config.agentDir);

		const models = JSON.parse(readFileSync(prepared.modelsPath, "utf8"));
		const provider = models.providers[LLM_PROVIDER_ID];
		assert.equal(provider.baseUrl, "https://api.deepseek.com/v1");
		assert.equal(provider.apiKey, "$LLM_API_KEY");
		assert.equal(provider.api, "openai-completions");
		assert.equal(provider.models[0].id, "deepseek-flash");

		const mcp = JSON.parse(readFileSync(prepared.mcpPath, "utf8"));
		assert.deepEqual(Object.keys(mcp.mcpServers), ["person"]);
	});

	it("keeps an existing mcp.json when SMART_BOT_AGENT_MCP_FILE is unset", () => {
		process.env.LLM_BASE_URL = "https://api.deepseek.com/v1";
		process.env.LLM_MODEL = "deepseek-flash";
		process.env.LLM_API_KEY = "sk-test";
		process.env.SMART_BOT_AGENT_HOME = dir;
		const config = loadServiceConfig();
		prepareAgentDir(config);
		const mcpPath = join(config.agentDir, "mcp.json");
		writeFileSync(mcpPath, JSON.stringify({ mcpServers: { a: { url: "http://127.0.0.1:1/mcp" }, b: { url: "http://127.0.0.1:2/mcp" } } }));

		const prepared = prepareAgentDir(config);
		assert.equal(prepared.mcpSource, "existing");
		assert.equal(prepared.mcpServers, 2);
		assert.equal(existsSync(prepared.mcpPath), true);
	});

	it("rejects an mcp file without mcpServers", () => {
		const bad = join(dir, "bad.json");
		writeFileSync(bad, JSON.stringify({ servers: {} }));
		process.env.LLM_BASE_URL = "https://api.deepseek.com/v1";
		process.env.LLM_MODEL = "deepseek-flash";
		process.env.LLM_API_KEY = "sk-test";
		process.env.SMART_BOT_AGENT_HOME = dir;
		process.env.SMART_BOT_AGENT_MCP_FILE = bad;
		assert.throws(() => prepareAgentDir(loadServiceConfig()), /missing "mcpServers"/);
	});
});

describe("applyPushedConfigToDir", () => {
	const config: AgentConfig = {
		llm: {
			base_url: "https://token.sensenova.cn/v1",
			model: "sensenova-6.8-flash-lite",
			api_key: "pushed-key",
			max_tokens: 8192,
		},
		mcp_servers: {
			personStatus: {
				kind: "http",
				url: "http://localhost:2223/mcp/personStatus",
				headers: { Authorization: "Bearer mcp-token" },
				timeout: 15,
			},
			search: {
				kind: "stdio",
				command: "uvx",
				args: ["free-search-mcp"],
				env: { SEARCH_KEY: "search-secret" },
				timeout: 15,
			},
		},
		system_prompt: "你是智慧园区的数据查询助手。",
	};

	it("writes models.json, mcp.json and system-prompt.md from an upstream config", () => {
		process.env.SMART_BOT_AGENT_HOME = dir;
		const service = loadServiceConfig();
		const prepared = applyPushedConfigToDir(service, config);

		assert.equal(prepared.mcpSource, "pushed");
		assert.equal(prepared.mcpServers, 2);
		assert.equal(process.env[PUSHED_LLM_API_KEY_ENV], "pushed-key");
		assert.equal(prepared.promptPath, join(service.agentDir, "system-prompt.md"));
		assert.equal(readFileSync(prepared.promptPath!, "utf8"), "你是智慧园区的数据查询助手。");

		const models = JSON.parse(readFileSync(prepared.modelsPath, "utf8"));
		const provider = models.providers[LLM_PROVIDER_ID];
		assert.equal(provider.baseUrl, "https://token.sensenova.cn/v1");
		assert.equal(provider.apiKey, `$${PUSHED_LLM_API_KEY_ENV}`);
		assert.equal(provider.models[0].id, "sensenova-6.8-flash-lite");
		assert.equal(provider.models[0].maxTokens, 8192);

		const mcp = JSON.parse(readFileSync(prepared.mcpPath, "utf8"));
		assert.deepEqual(mcp.mcpServers, {
			personStatus: {
				url: "http://localhost:2223/mcp/personStatus",
				headers: { Authorization: "${SMART_BOT_AGENT_MCP_HEADER_0}" },
				exposure: "direct",
				timeout: 15,
			},
			search: {
				command: "uvx",
				args: ["free-search-mcp"],
				env: { SEARCH_KEY: "${SMART_BOT_AGENT_MCP_ENV_0}" },
				exposure: "direct",
				timeout: 15,
			},
		});
		assert.equal(process.env.SMART_BOT_AGENT_MCP_HEADER_0, "Bearer mcp-token");
		assert.equal(process.env.SMART_BOT_AGENT_MCP_ENV_0, "search-secret");
	});

	it("removes the pushed prompt file when the config has no system_prompt", () => {
		process.env.SMART_BOT_AGENT_HOME = dir;
		const service = loadServiceConfig();
		applyPushedConfigToDir(service, config);
		const prepared = applyPushedConfigToDir(service, {
			...config,
			system_prompt: undefined,
		});
		assert.equal(prepared.promptPath, undefined);
		assert.equal(existsSync(join(service.agentDir, "system-prompt.md")), false);
	});
});

describe("sameAgentConfig", () => {
	const base: AgentConfig = {
		llm: { base_url: "https://a/v1", model: "m1", api_key: "k1", max_tokens: 8192 },
		mcp_servers: {
			a: { kind: "http", url: "http://localhost:1/mcp/a", headers: { Authorization: "Bearer t" }, timeout: 15 },
		},
		system_prompt: "prompt",
	};

	it("treats an equal config as unchanged", () => {
		assert.equal(
			sameAgentConfig(base, {
				llm: { ...base.llm },
				mcp_servers: {
					a: { ...base.mcp_servers.a!, headers: { ...base.mcp_servers.a!.headers }, timeout: 15 },
				},
				system_prompt: "prompt",
			}),
			true,
		);
	});

	it("detects changes in llm, headers, timeout, servers and prompt", () => {
		assert.equal(sameAgentConfig(base, { ...base, llm: { ...base.llm, model: "m2" } }), false);
		assert.equal(sameAgentConfig(base, { ...base, system_prompt: "other" }), false);
		assert.equal(
			sameAgentConfig(base, {
				...base,
				mcp_servers: {
					a: { ...base.mcp_servers.a!, headers: { Authorization: "Bearer other" } },
				},
			}),
			false,
		);
		assert.equal(sameAgentConfig(base, { ...base, mcp_servers: {} }), false);
		assert.equal(sameAgentConfig(undefined, base), false);
	});
});
