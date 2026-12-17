// Environment configuration, service directories and runtime files (models.json, mcp.json, prompt).

import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { AgentConfig } from "./protocol.ts";

/** Provider id written into models.json for the LLM endpoint. */
export const LLM_PROVIDER_ID = "smart-bot-llm";
/** Environment variable holding the pushed model key; models.json only stores `$NAME`. */
export const PUSHED_LLM_API_KEY_ENV = "SMART_BOT_AGENT_LLM_API_KEY";

const PROMPT_FILE_NAME = "system-prompt.md";
const MCP_HEADER_ENV_PREFIX = "SMART_BOT_AGENT_MCP_HEADER_";
const MCP_ENV_ENV_PREFIX = "SMART_BOT_AGENT_MCP_ENV_";
const APP_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

// Env vars that hold values for the active pushed mcp.json (cleared on the next push).
let pushedMcpEnvNames: string[] = [];

/** Where to poll agentic-app's `GET /internal/smart-bot/config` (single config source). */
export interface UpstreamConfigSource {
	readonly url: string;
	readonly token: string | undefined;
	readonly intervalMs: number;
}

/** Optional standalone configuration from env; ignored once an upstream config is pulled. */
export interface StandaloneConfig {
	readonly modelId: string;
	readonly baseUrl: string;
	readonly modelApiKeyEnv: string;
	readonly systemPromptFile: string | undefined;
	readonly mcpFile: string | undefined;
}

export interface ServiceConfig {
	readonly host: string;
	readonly port: number;
	readonly path: string;
	readonly home: string;
	readonly agentDir: string;
	readonly workspace: string;
	readonly modelContextWindow: number;
	readonly modelMaxTokens: number;
	readonly sessionTtlMs: number;
	readonly startupWaitMs: number;
	readonly upstreamConfig: UpstreamConfigSource | undefined;
	readonly standalone: StandaloneConfig | undefined;
}

export interface PreparedAgentDir {
	readonly modelsPath: string;
	readonly mcpPath: string;
	readonly mcpServers: number;
	readonly mcpSource: "file" | "existing" | "none" | "pushed";
	readonly modelsReady: boolean;
	readonly promptPath: string | undefined;
}

function env(name: string, fallback = ""): string {
	return (process.env[name] ?? "").trim() || fallback;
}

function envInt(name: string, fallback: number): number {
	const raw = env(name);
	if (!raw) return fallback;
	const value = Number.parseInt(raw, 10);
	return Number.isFinite(value) && value > 0 ? value : fallback;
}

function optionalPath(name: string, base: string): string | undefined {
	const raw = env(name);
	return raw ? resolve(base, raw) : undefined;
}

/** Read process-level env and optional standalone LLM/MCP/prompt env; never throws for missing LLM_*. */
export function loadServiceConfig(): ServiceConfig {
	const home = resolve(env("SMART_BOT_AGENT_HOME", join(APP_ROOT, "data")));
	const agentDir = resolve(env("SMART_BOT_AGENT_DIR", join(home, "agent")));
	const workspace = resolve(env("SMART_BOT_AGENT_WORKSPACE", join(home, "knowledge")));

	const baseUrl = env("LLM_BASE_URL");
	const modelId = env("LLM_MODEL");
	const modelApiKeyEnv = env("LLM_API_KEY") ? "LLM_API_KEY" : env("OPENAI_API_KEY") ? "OPENAI_API_KEY" : "";

	const systemPromptFile = optionalPath("SMART_BOT_AGENT_SYSTEM_PROMPT_FILE", APP_ROOT);
	if (systemPromptFile !== undefined && !existsSync(systemPromptFile)) {
		throw new Error(`SMART_BOT_AGENT_SYSTEM_PROMPT_FILE does not exist: ${systemPromptFile}`);
	}
	const mcpFile = optionalPath("SMART_BOT_AGENT_MCP_FILE", APP_ROOT);
	if (mcpFile !== undefined && !existsSync(mcpFile)) {
		throw new Error(`SMART_BOT_AGENT_MCP_FILE does not exist: ${mcpFile}`);
	}

	let standalone: StandaloneConfig | undefined;
	if (baseUrl && modelId && modelApiKeyEnv) {
		standalone = { modelId, baseUrl, modelApiKeyEnv, systemPromptFile, mcpFile };
	} else if (baseUrl || modelId || modelApiKeyEnv) {
		console.warn("[smart-bot-agent] incomplete standalone LLM_* env; ignored without upstream config");
	}

	const upstreamUrl = env("SMART_BOT_AGENT_CONFIG_URL");
	if (upstreamUrl && !/^https?:\/\//i.test(upstreamUrl)) {
		throw new Error(`SMART_BOT_AGENT_CONFIG_URL must be an http(s) URL: ${upstreamUrl}`);
	}
	const upstreamConfig: UpstreamConfigSource | undefined = upstreamUrl
		? {
				url: upstreamUrl,
				token: env("SMART_BOT_AGENT_CONFIG_TOKEN") || undefined,
				intervalMs: envInt("SMART_BOT_AGENT_CONFIG_POLL_SECONDS", 30) * 1000,
			}
		: undefined;

	return {
		host: env("SMART_BOT_AGENT_HOST", "127.0.0.1"),
		port: envInt("SMART_BOT_AGENT_PORT", 8100),
		path: env("SMART_BOT_AGENT_PATH", "/agent"),
		home,
		agentDir,
		workspace,
		modelContextWindow: envInt("SMART_BOT_AGENT_MODEL_CONTEXT_WINDOW", 128_000),
		modelMaxTokens: envInt("SMART_BOT_AGENT_MODEL_MAX_TOKENS", 16_384),
		sessionTtlMs: envInt("SMART_BOT_AGENT_SESSION_TTL_SECONDS", 1800) * 1000,
		startupWaitMs: envInt("SMART_BOT_AGENT_MCP_STARTUP_WAIT_MS", 10_000),
		upstreamConfig,
		standalone,
	};
}

/**
 * Create service directories, point pi at the service agent dir and write initial files for
 * standalone env config (when present). Without standalone LLM_* it only prepares directories;
 * models.json / mcp.json / system-prompt.md are written by `applyPushedConfigToDir`.
 */
export function prepareAgentDir(config: ServiceConfig): PreparedAgentDir {
	mkdirSync(config.agentDir, { recursive: true });
	mkdirSync(config.workspace, { recursive: true });
	process.env.SMART_BOT_CODING_AGENT_DIR = config.agentDir;

	const modelsPath = join(config.agentDir, "models.json");
	const mcpPath = join(config.agentDir, "mcp.json");
	const standalone = config.standalone;
	if (standalone === undefined) {
		const existing = existsSync(mcpPath);
		return {
			modelsPath,
			mcpPath,
			mcpServers: existing ? countMcpServers(mcpPath) : 0,
			mcpSource: existing ? "existing" : "none",
			modelsReady: false,
			promptPath: undefined,
		};
	}

	writeModelsFile(config, {
		modelId: standalone.modelId,
		baseUrl: standalone.baseUrl,
		apiKeyEnv: standalone.modelApiKeyEnv,
		maxTokens: config.modelMaxTokens,
	});

	let mcpServers = 0;
	let mcpSource: PreparedAgentDir["mcpSource"] = "none";
	if (standalone.mcpFile !== undefined) {
		const parsed = parseMcpFile(standalone.mcpFile);
		mcpServers = Object.keys(parsed.mcpServers).length;
		writeFileSync(mcpPath, `${JSON.stringify(parsed, null, "\t")}\n`, "utf8");
		mcpSource = "file";
	} else if (existsSync(mcpPath)) {
		mcpServers = countMcpServers(mcpPath);
		mcpSource = "existing";
	}
	return { modelsPath, mcpPath, mcpServers, mcpSource, modelsReady: true, promptPath: standalone.systemPromptFile };
}

/**
 * Write the runtime files requested by the config pulled from agentic-app (models.json with an env key
 * reference, mcp.json with exposure direct, optional system-prompt.md) and return their paths.
 */
export function applyPushedConfigToDir(config: ServiceConfig, agentConfig: AgentConfig): PreparedAgentDir {
	mkdirSync(config.agentDir, { recursive: true });
	mkdirSync(config.workspace, { recursive: true });
	process.env.SMART_BOT_CODING_AGENT_DIR = config.agentDir;
	process.env[PUSHED_LLM_API_KEY_ENV] = agentConfig.llm.api_key;

	writeModelsFile(config, {
		modelId: agentConfig.llm.model,
		baseUrl: agentConfig.llm.base_url,
		apiKeyEnv: PUSHED_LLM_API_KEY_ENV,
		maxTokens: agentConfig.llm.max_tokens ?? config.modelMaxTokens,
	});

	for (const name of pushedMcpEnvNames) delete process.env[name];
	pushedMcpEnvNames = [];
	let headerIndex = 0;
	let envIndex = 0;
	const mcpServers: Record<string, unknown> = {};
	for (const [name, server] of Object.entries(agentConfig.mcp_servers)) {
		if (server.kind === "http") {
			const headers: Record<string, string> = {};
			for (const [headerName, headerValue] of Object.entries(server.headers)) {
				const envName = `${MCP_HEADER_ENV_PREFIX}${headerIndex}`;
				headerIndex += 1;
				process.env[envName] = headerValue;
				pushedMcpEnvNames.push(envName);
				headers[headerName] = `\${${envName}}`;
			}
			mcpServers[name] = {
				url: server.url,
				headers,
				exposure: "direct",
				...(server.timeout === undefined ? {} : { timeout: server.timeout }),
			};
			continue;
		}
		const env: Record<string, string> = {};
		for (const [envKey, envValue] of Object.entries(server.env)) {
			const envName = `${MCP_ENV_ENV_PREFIX}${envIndex}`;
			envIndex += 1;
			process.env[envName] = envValue;
			pushedMcpEnvNames.push(envName);
			env[envKey] = `\${${envName}}`;
		}
		mcpServers[name] = {
			command: server.command,
			args: [...server.args],
			env,
			exposure: "direct",
			...(server.timeout === undefined ? {} : { timeout: server.timeout }),
		};
	}
	const mcpPath = join(config.agentDir, "mcp.json");
	writePrivateFile(mcpPath, `${JSON.stringify({ mcpServers }, null, String.fromCharCode(9))}${String.fromCharCode(10)}`);

	const promptCandidate = join(config.agentDir, PROMPT_FILE_NAME);
	let promptPath: string | undefined;
	if (agentConfig.system_prompt !== undefined) {
		writePrivateFile(promptCandidate, agentConfig.system_prompt);
		promptPath = promptCandidate;
	} else if (existsSync(promptCandidate)) {
		rmSync(promptCandidate);
	}

	return {
		modelsPath: join(config.agentDir, "models.json"),
		mcpPath,
		mcpServers: Object.keys(mcpServers).length,
		mcpSource: "pushed",
		modelsReady: true,
		promptPath,
	};
}

/** Compare a previously applied upstream config with a new one field by field. */
export function sameAgentConfig(previous: AgentConfig | undefined, next: AgentConfig): boolean {
	if (previous === undefined) return false;
	const prevLlm = previous.llm;
	const nextLlm = next.llm;
	if (
		prevLlm.base_url !== nextLlm.base_url ||
		prevLlm.model !== nextLlm.model ||
		prevLlm.api_key !== nextLlm.api_key ||
		(prevLlm.max_tokens ?? 0) !== (nextLlm.max_tokens ?? 0)
	) {
		return false;
	}
	if ((previous.system_prompt ?? "") !== (next.system_prompt ?? "")) return false;
	return sameMcpServers(previous.mcp_servers, next.mcp_servers);
}

function sameMcpServers(
	previous: AgentConfig["mcp_servers"],
	next: AgentConfig["mcp_servers"],
): boolean {
	const names = Object.keys(previous);
	if (names.length !== Object.keys(next).length) return false;
	for (const name of names) {
		const prevServer = previous[name];
		const nextServer = next[name];
		if (prevServer === undefined || nextServer === undefined) return false;
		if (prevServer.kind !== nextServer.kind) return false;
		if ((prevServer.timeout ?? 0) !== (nextServer.timeout ?? 0)) return false;
		if (prevServer.kind === "http") {
			if (nextServer.kind !== "http") return false;
			if (prevServer.url !== nextServer.url || !sameStringRecord(prevServer.headers, nextServer.headers)) return false;
			continue;
		}
		if (nextServer.kind !== "stdio") return false;
		if (
			prevServer.command !== nextServer.command ||
			!sameStringArray(prevServer.args, nextServer.args) ||
			!sameStringRecord(prevServer.env, nextServer.env)
		) {
			return false;
		}
	}
	return true;
}

function sameStringRecord(previous: Readonly<Record<string, string>>, next: Readonly<Record<string, string>>): boolean {
	const keys = Object.keys(previous);
	if (keys.length !== Object.keys(next).length) return false;
	for (const key of keys) {
		if (previous[key] !== next[key]) return false;
	}
	return true;
}

function sameStringArray(previous: readonly string[], next: readonly string[]): boolean {
	if (previous.length !== next.length) return false;
	for (let index = 0; index < previous.length; index++) {
		if (previous[index] !== next[index]) return false;
	}
	return true;
}

function writeModelsFile(
	config: ServiceConfig,
	input: { modelId: string; baseUrl: string; apiKeyEnv: string; maxTokens: number },
): void {
	mkdirSync(config.agentDir, { recursive: true });
	const modelsConfig = {
		providers: {
			[LLM_PROVIDER_ID]: {
				name: "SMART_BOT LLM",
				baseUrl: input.baseUrl,
				apiKey: `$${input.apiKeyEnv}`,
				api: "openai-completions",
				models: [
					{
						id: input.modelId,
						name: input.modelId,
						reasoning: false,
						contextWindow: config.modelContextWindow,
						maxTokens: input.maxTokens,
					},
				],
			},
		},
	};
	writePrivateFile(join(config.agentDir, "models.json"), `${JSON.stringify(modelsConfig, null, "\t")}\n`);
}

/** Write a runtime file readable only by the service user (contains env references / prompt, not keys). */
function writePrivateFile(path: string, content: string): void {
	writeFileSync(path, content, { encoding: "utf8", mode: 0o600 });
	chmodSync(path, 0o600);
}

/** Read and check an `mcpServers` shape file (wire/file input: validate before copying). */
function parseMcpFile(path: string): { mcpServers: Record<string, unknown> } & Record<string, unknown> {
	let parsed: unknown;
	try {
		parsed = JSON.parse(readFileSync(path, "utf8"));
	} catch (error) {
		throw new Error(`SMART_BOT_AGENT_MCP_FILE ${path}: ${errorMessage(error)}`);
	}
	if (!isRecord(parsed)) throw new Error(`SMART_BOT_AGENT_MCP_FILE ${path}: expected a JSON object`);
	const servers = parsed.mcpServers;
	if (servers === undefined) throw new Error(`SMART_BOT_AGENT_MCP_FILE ${path}: missing "mcpServers"`);
	if (!isRecord(servers)) throw new Error(`SMART_BOT_AGENT_MCP_FILE ${path}: "mcpServers" must be an object`);
	return parsed as { mcpServers: Record<string, unknown> } & Record<string, unknown>;
}

function countMcpServers(path: string): number {
	try {
		return Object.keys(parseMcpFile(path).mcpServers).length;
	} catch (error) {
		console.warn(`[smart-bot-agent] ignoring existing ${path}: ${errorMessage(error)}`);
		return 0;
	}
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
