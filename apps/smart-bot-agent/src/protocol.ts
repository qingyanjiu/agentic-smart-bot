// Wire protocol between agentic-app's agent/smart_bot_bridge.py and this service (JSON over WebSocket).
// See ../../../agentic-app/agent/smart_bot_bridge.py for the client side.

export type HistoryMessage = { readonly role: "user" | "assistant"; readonly content: string };

export interface LlmConfig {
	readonly base_url: string;
	readonly model: string;
	readonly api_key: string;
	readonly max_tokens?: number;
}

export type McpServerConfig =
	| {
			readonly kind: "http";
			readonly url: string;
			readonly headers: Readonly<Record<string, string>>;
			readonly timeout?: number;
	  }
	| {
			readonly kind: "stdio";
			readonly command: string;
			readonly args: readonly string[];
			readonly env: Readonly<Record<string, string>>;
			readonly timeout?: number;
	  };

/** Runtime configuration pushed by agentic-app before each turn (single source of truth). */
export interface AgentConfig {
	readonly llm: LlmConfig;
	readonly mcp_servers: Readonly<Record<string, McpServerConfig>>;
	readonly system_prompt?: string;
}

export type ClientFrame =
	| {
			readonly type: "turn";
			readonly user_id: string;
			readonly session_id: string;
			readonly query: string;
			readonly mode: string;
			readonly history: readonly HistoryMessage[];
	  }
	| { readonly type: "stop" };

export type StopReason = "answered" | "aborted" | "error" | "ask";

export type ServerEvent =
	| { readonly type: "delta"; readonly text: string }
	| { readonly type: "message"; readonly text: string }
	| { readonly type: "tool_start"; readonly name: string }
	| { readonly type: "tool_end"; readonly name: string; readonly is_error: boolean; readonly preview: string }
	| { readonly type: "list"; readonly list: Readonly<Record<string, unknown>> }
	| { readonly type: "ask"; readonly question: string }
	| { readonly type: "error"; readonly message: string }
	| {
			readonly type: "done";
			readonly stop_reason: StopReason;
			readonly text?: string;
			readonly level?: string;
			readonly domain?: string;
			readonly query_type?: string;
	  };

/** Parse one client frame; invalid frames return undefined (wire input, checked at the boundary). */
export function parseClientFrame(raw: string): ClientFrame | undefined {
	let parsed: unknown;
	try {
		parsed = JSON.parse(raw);
	} catch {
		return undefined;
	}
	if (!isRecord(parsed)) return undefined;
	if (parsed.type === "stop") return { type: "stop" };
	if (parsed.type !== "turn") return undefined;
	const user_id = nonEmptyString(parsed.user_id);
	const session_id = nonEmptyString(parsed.session_id);
	const query = nonEmptyString(parsed.query);
	if (user_id === undefined || session_id === undefined || query === undefined) return undefined;
	return {
		type: "turn",
		user_id,
		session_id,
		query,
		mode: typeof parsed.mode === "string" ? parsed.mode : "loop",
		history: parseHistory(parsed.history),
	};
}

/** Map key of one conversation's pi session. */
export function sessionKey(userId: string, sessionId: string): string {
	return `${userId}:${sessionId}`;
}

/** Validate one upstream config payload (HTTP response / wire input: check at the boundary). */
export function parseAgentConfig(value: unknown): AgentConfig | undefined {
	if (!isRecord(value)) return undefined;
	const raw = value;
	if (!isRecord(raw.llm) || !isRecord(raw.mcp_servers)) return undefined;
	const llm = parseLlmConfig(raw.llm);
	if (llm === undefined) return undefined;
	const servers: Record<string, McpServerConfig> = {};
	for (const [name, value] of Object.entries(raw.mcp_servers)) {
		const server = parseMcpServer(value);
		if (server === undefined) return undefined;
		servers[name] = server;
	}
	const prompt = typeof raw.system_prompt === "string" && raw.system_prompt.trim() !== "" ? raw.system_prompt : undefined;
	return { llm, mcp_servers: servers, ...(prompt === undefined ? {} : { system_prompt: prompt }) };
}

function parseLlmConfig(raw: Record<string, unknown>): LlmConfig | undefined {
	const base_url = nonEmptyString(raw.base_url);
	const model = nonEmptyString(raw.model);
	const api_key = nonEmptyString(raw.api_key);
	if (base_url === undefined || model === undefined || api_key === undefined) return undefined;
	if (!/^https?:\/\//i.test(base_url)) return undefined;
	const max_tokens = optionalPositiveNumber(raw.max_tokens);
	if (max_tokens === null) return undefined;
	return { base_url, model, api_key, ...(max_tokens === undefined ? {} : { max_tokens }) };
}

function parseMcpServer(raw: unknown): McpServerConfig | undefined {
	if (!isRecord(raw)) return undefined;
	const timeout = optionalPositiveNumber(raw.timeout);
	if (timeout === null) return undefined;
	const url = nonEmptyString(raw.url);
	const command = nonEmptyString(raw.command);
	if (url !== undefined && command !== undefined) return undefined;
	if (url !== undefined) {
		if (!/^https?:\/\//i.test(url)) return undefined;
		const headers = parseStringRecord(raw.headers);
		if (headers === undefined) return undefined;
		return { kind: "http", url, headers, ...(timeout === undefined ? {} : { timeout }) };
	}
	if (command !== undefined) {
		const args = parseStringArray(raw.args);
		const env = parseStringRecord(raw.env);
		if (args === undefined || env === undefined) return undefined;
		return { kind: "stdio", command, args, env, ...(timeout === undefined ? {} : { timeout }) };
	}
	return undefined;
}

function parseStringRecord(raw: unknown): Record<string, string> | undefined {
	if (raw === undefined) return {};
	if (!isRecord(raw)) return undefined;
	const result: Record<string, string> = {};
	for (const [key, value] of Object.entries(raw)) {
		if (typeof value !== "string") return undefined;
		result[key] = value;
	}
	return result;
}

function parseStringArray(raw: unknown): readonly string[] | undefined {
	if (raw === undefined) return [];
	if (!Array.isArray(raw)) return undefined;
	const result: string[] = [];
	for (const value of raw) {
		if (typeof value !== "string") return undefined;
		result.push(value);
	}
	return result;
}

/** undefined = absent, null = invalid, number = valid positive finite value. */
function optionalPositiveNumber(value: unknown): number | undefined | null {
	if (value === undefined) return undefined;
	if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
	return value;
}

function parseHistory(raw: unknown): readonly HistoryMessage[] {
	if (!Array.isArray(raw)) return [];
	const history: HistoryMessage[] = [];
	for (const item of raw) {
		if (!isRecord(item)) continue;
		const role = item.role;
		const content = item.content;
		if ((role !== "user" && role !== "assistant") || typeof content !== "string" || content.trim() === "") continue;
		history.push({ role, content });
	}
	return history;
}

function nonEmptyString(value: unknown): string | undefined {
	if (typeof value !== "string") return undefined;
	const trimmed = value.trim();
	return trimmed === "" ? undefined : trimmed;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
