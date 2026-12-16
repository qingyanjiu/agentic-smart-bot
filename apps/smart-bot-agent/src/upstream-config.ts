// Pulls the runtime config (model, MCP servers, system prompt) from agentic-app over HTTP.

import type { UpstreamConfigSource } from "./config.ts";
import { type AgentConfig, parseAgentConfig } from "./protocol.ts";

/** Shared token header expected by agentic-app when SMART_BOT_CONFIG_TOKEN is set. */
export const CONFIG_TOKEN_HEADER = "X-Smart-Bot-Token";
/** Per-attempt HTTP timeout. */
export const CONFIG_FETCH_TIMEOUT_MS = 5_000;
/** Retry delay while pulling fails (capped by the configured poll interval). */
export const CONFIG_RETRY_MS = 5_000;

/** Fetch and validate one config payload from agentic-app. */
export async function fetchUpstreamConfig(source: UpstreamConfigSource): Promise<AgentConfig> {
	const headers: Record<string, string> = { accept: "application/json" };
	if (source.token !== undefined) headers[CONFIG_TOKEN_HEADER] = source.token;

	let response: Response;
	try {
		response = await fetch(source.url, { headers, signal: AbortSignal.timeout(CONFIG_FETCH_TIMEOUT_MS) });
	} catch (error) {
		throw new Error(`request failed: ${errorMessage(error)}`);
	}
	if (!response.ok) {
		const body = (await response.text().catch(() => "")).trim();
		throw new Error(`HTTP ${response.status}${body === "" ? "" : `: ${body.slice(0, 200)}`}`);
	}
	let payload: unknown;
	try {
		payload = await response.json();
	} catch {
		throw new Error("response is not valid JSON");
	}
	const config = parseAgentConfig(payload);
	if (config === undefined) throw new Error("response is not a valid smart-bot config");
	return config;
}

export interface ConfigPoller {
	stop(): void;
}

/**
 * Start polling `source.url`. The first attempt runs after `initialDelayMs`; after a successful
 * pull the next one runs after `source.intervalMs`, after a failure after min(interval, 5s).
 */
export function startConfigPoller(
	source: UpstreamConfigSource,
	apply: (config: AgentConfig) => Promise<void>,
	initialDelayMs: number,
): ConfigPoller {
	let stopped = false;
	let timer: NodeJS.Timeout | undefined;

	const schedule = (delayMs: number): void => {
		if (stopped) return;
		timer = setTimeout(() => {
			void tick();
		}, delayMs);
	};

	const tick = async (): Promise<void> => {
		let delayMs = source.intervalMs;
		try {
			const config = await fetchUpstreamConfig(source);
			await apply(config);
		} catch (error) {
			console.warn(`[smart-bot-agent] config pull failed: ${errorMessage(error)}`);
			delayMs = Math.min(source.intervalMs, CONFIG_RETRY_MS);
		}
		schedule(delayMs);
	};

	schedule(initialDelayMs);
	return {
		stop(): void {
			stopped = true;
			if (timer !== undefined) clearTimeout(timer);
		},
	};
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
