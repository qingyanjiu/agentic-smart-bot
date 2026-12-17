// Per-conversation pi AgentSession registry: creates sessions, runs one turn, maps pi events
// (text deltas, tool calls) to the WebSocket protocol, applies pulled config and aborts on "stop".

import { join } from "node:path";
import {
	type AgentSession,
	type AgentSessionEvent,
	createAgentSession,
	createMcpExtension,
	type CreateAgentSessionOptions,
	DefaultResourceLoader,
	ModelRuntime,
	SessionManager,
	SettingsManager,
} from "@smart-bot/pi-coding-agent";
import {
	applyPushedConfigToDir,
	LLM_PROVIDER_ID,
	type PreparedAgentDir,
	type ServiceConfig,
	sameAgentConfig,
} from "./config.ts";
import { historyToSeedMessages } from "./history.ts";
import {
	type AgentConfig,
	type HistoryMessage,
	type ServerEvent,
	sessionKey,
	type TurnRequest,
} from "./protocol.ts";

type SessionModel = NonNullable<CreateAgentSessionOptions["model"]>;
type SessionMessage = AgentSession["messages"][number];
type AssistantMessage = Extract<SessionMessage, { role: "assistant" }>;

// Read-only file tools plus all MCP tools; bash/edit/write stay disabled.
const TOOL_ALLOWLIST = ["read", "ls", "grep", "find", "mcp__*"];
const MAX_PREVIEW_CHARS = 200;

interface SessionEntry {
	readonly session: AgentSession;
	running: boolean;
	stopRequested: boolean;
	stale: boolean;
	lastUsed: number;
}

/** Session pool keyed by user_id:session_id; one turn at a time per conversation. */
export class SessionRegistry {
	private readonly config: ServiceConfig;
	private modelRuntime: ModelRuntime | undefined;
	private model: SessionModel | undefined;
	private promptPath: string | undefined;
	private pushedConfig: AgentConfig | undefined;
	private generation = 0;
	private readonly entries = new Map<string, SessionEntry>();
	private readonly pending = new Map<string, Promise<SessionEntry>>();

	private constructor(
		config: ServiceConfig,
		modelRuntime: ModelRuntime | undefined,
		model: SessionModel | undefined,
		promptPath: string | undefined,
	) {
		this.config = config;
		this.modelRuntime = modelRuntime;
		this.model = model;
		this.promptPath = promptPath;
	}

	/** Create the registry; resolves the standalone env model when one was configured. */
	static async create(config: ServiceConfig, prepared: PreparedAgentDir): Promise<SessionRegistry> {
		let modelRuntime: ModelRuntime | undefined;
		let model: SessionModel | undefined;
		if (prepared.modelsReady && config.standalone !== undefined) {
			const loaded = await loadModel(config, config.standalone.modelId);
			modelRuntime = loaded.modelRuntime;
			model = loaded.model;
		}
		return new SessionRegistry(config, modelRuntime, model, prepared.promptPath);
	}

	/**
	 * Apply config pulled from agentic-app. Rewrites models.json / mcp.json / system prompt,
	 * swaps the model runtime, disposes idle sessions and retires running ones after their turn.
	 * Returns false when the pulled config is identical to the active one.
	 */
	async applyPushedConfig(config: AgentConfig): Promise<boolean> {
		if (sameAgentConfig(this.pushedConfig, config)) return false;
		const prepared = applyPushedConfigToDir(this.config, config);
		const loaded = await loadModel(this.config, config.llm.model);
		this.modelRuntime = loaded.modelRuntime;
		this.model = loaded.model;
		this.promptPath = prepared.promptPath;
		this.pushedConfig = config;
		this.generation += 1;
		let kept = 0;
		for (const [key, entry] of this.entries) {
			if (entry.running) {
				entry.stale = true;
				kept += 1;
				continue;
			}
			entry.session.dispose();
			this.entries.delete(key);
		}
		const serverNames = Object.keys(config.mcp_servers).sort().join(",") || "-";
		const source = this.config.upstreamConfig?.url ?? "standalone";
		console.info(
			`[smart-bot-agent] config applied -- source=${source} model=${config.llm.model} mcp=${prepared.mcpServers} [${serverNames}] prompt=${prepared.promptPath === undefined ? "no" : "yes"} staleSessions=${kept} at=${new Date().toISOString()}`,
		);
		return true;
	}

	/** Run one turn for `request`, emitting protocol events as they happen. Never throws. */
	async runTurn(request: TurnRequest, emit: (event: ServerEvent) => void): Promise<void> {
		const key = sessionKey(request.user_id, request.session_id);
		let entry: SessionEntry;
		try {
			entry = await this.entryFor(key, request.history);
		} catch (error) {
			const message = errorMessage(error);
			console.error(`[smart-bot-agent] cannot create session ${key}: ${message}`);
			emit({ type: "error", message });
			emit({ type: "done", stop_reason: "error", text: message });
			return;
		}
		if (entry.running) {
			const message = "该会话上一条提问仍在处理中，请稍后再试。";
			emit({ type: "error", message });
			emit({ type: "done", stop_reason: "error", text: message });
			return;
		}

		entry.running = true;
		entry.stopRequested = false;
		entry.lastUsed = Date.now();
		const unsubscribe = entry.session.subscribe((event) => forwardEvent(event, emit));
		console.info(`[smart-bot-agent] turn start -- ${key}`);
		try {
			await entry.session.prompt(request.query, { expandPromptTemplates: false, source: "rpc" });
			const last = lastAssistantMessage(entry.session);
			const text = last === undefined ? "" : assistantText(last);

			if (entry.stopRequested || last?.stopReason === "aborted") {
				emit({ type: "done", stop_reason: "aborted", text: "已取消本轮查询。" });
				return;
			}
			if (last?.stopReason === "error") {
				const message = last.errorMessage ?? (text || "模型调用失败");
				console.warn(`[smart-bot-agent] model error -- ${key}: ${message}`);
				emit({ type: "error", message });
				emit({ type: "done", stop_reason: "error", text: message });
				return;
			}
			emit({ type: "done", stop_reason: "answered", text });
		} catch (error) {
			const message = errorMessage(error);
			if (entry.stopRequested) {
				emit({ type: "done", stop_reason: "aborted", text: "已取消本轮查询。" });
			} else {
				console.error(`[smart-bot-agent] turn failed -- ${key}: ${message}`);
				emit({ type: "error", message });
				emit({ type: "done", stop_reason: "error", text: message });
			}
		} finally {
			unsubscribe();
			entry.running = false;
			entry.stopRequested = false;
			entry.lastUsed = Date.now();
			console.info(`[smart-bot-agent] turn end -- ${key}`);
			if (entry.stale && this.entries.get(key) === entry) {
				entry.session.dispose();
				this.entries.delete(key);
			}
		}
	}

	/** Abort the conversation's running turn; returns whether one was running. */
	async abortSession(key: string): Promise<boolean> {
		const entry = this.entries.get(key);
		if (entry === undefined || !entry.running) return false;
		entry.stopRequested = true;
		console.info(`[smart-bot-agent] stop requested -- ${key}`);
		await entry.session.abort();
		return true;
	}

	/** Drop idle sessions past the TTL and dispose their pi sessions. */
	private cleanupIdle(): void {
		const now = Date.now();
		for (const [key, entry] of this.entries) {
			if (entry.running || now - entry.lastUsed <= this.config.sessionTtlMs) continue;
			entry.session.dispose();
			this.entries.delete(key);
			console.info(`[smart-bot-agent] session expired -- ${key}`);
		}
	}

	private async entryFor(key: string, history: readonly HistoryMessage[]): Promise<SessionEntry> {
		this.cleanupIdle();
		const existing = this.entries.get(key);
		if (existing !== undefined) return existing;
		const pending = this.pending.get(key);
		if (pending !== undefined) return pending;
		const creating = this.createEntry(key, history);
		this.pending.set(key, creating);
		try {
			return await creating;
		} finally {
			this.pending.delete(key);
		}
	}

	private async createEntry(key: string, history: readonly HistoryMessage[]): Promise<SessionEntry> {
		for (;;) {
			const generation = this.generation;
			const { session, seeded } = await this.createSession(history);
			if (generation !== this.generation) {
				session.dispose();
				continue;
			}
			const entry: SessionEntry = {
				session,
				running: false,
				stopRequested: false,
				stale: false,
				lastUsed: Date.now(),
			};
			this.entries.set(key, entry);
			console.info(`[smart-bot-agent] session created -- ${key}${seeded > 0 ? ` history=${seeded}` : ""}`);
			return entry;
		}
	}

	private async createSession(history: readonly HistoryMessage[]): Promise<{ session: AgentSession; seeded: number }> {
		const modelRuntime = this.modelRuntime;
		const model = this.model;
		if (modelRuntime === undefined || model === undefined) {
			throw new Error("尚未拉到上游模型配置（检查 SMART_BOT_AGENT_CONFIG_URL 与 agentic-app 配置接口）");
		}
		const settingsManager = SettingsManager.create(this.config.workspace, this.config.agentDir);
		const promptPath = this.promptPath;
		const resourceLoader = new DefaultResourceLoader({
			cwd: this.config.workspace,
			agentDir: this.config.agentDir,
			settingsManager,
			extensionFactories: [
				{
					name: "mcp",
					factory: createMcpExtension({ startupWaitMs: this.config.startupWaitMs }),
					replaceable: true,
					builtin: true,
				},
			],
			...(promptPath === undefined ? {} : { systemPrompt: promptPath }),
		});
		await resourceLoader.reload();
		// Cold session: seed the transcript from agentic-app's persisted chat history so a restart (or
		// another instance) continues the conversation. Existing in-memory sessions ignore history.
		const sessionManager = SessionManager.inMemory(this.config.workspace);
		const seedMessages = historyToSeedMessages(history, model);
		for (const message of seedMessages) {
			sessionManager.appendMessage(message as Parameters<SessionManager["appendMessage"]>[0]);
		}
		const { session, modelFallbackMessage } = await createAgentSession({
			cwd: this.config.workspace,
			agentDir: this.config.agentDir,
			modelRuntime,
			model,
			thinkingLevel: "off",
			tools: [...TOOL_ALLOWLIST],
			settingsManager,
			resourceLoader,
			sessionManager,
		});
		if (modelFallbackMessage !== undefined) {
			console.warn(`[smart-bot-agent] model fallback: ${modelFallbackMessage}`);
		}
		// Emits session_start: connects the MCP servers from mcp.json and activates tool_search/codemode if needed.
		await session.bindExtensions({});
		return { session, seeded: seedMessages.length };
	}

	/** Dispose every pi session (shutdown). */
	disposeAll(): void {
		for (const entry of this.entries.values()) {
			entry.session.dispose();
		}
		this.entries.clear();
	}
}

async function loadModel(
	config: ServiceConfig,
	modelId: string,
): Promise<{ modelRuntime: ModelRuntime; model: SessionModel }> {
	const modelRuntime = await ModelRuntime.create({
		authPath: join(config.agentDir, "auth.json"),
		modelsPath: join(config.agentDir, "models.json"),
	});
	const model = modelRuntime.getModel(LLM_PROVIDER_ID, modelId);
	if (model === undefined) {
		throw new Error(`model ${LLM_PROVIDER_ID}/${modelId} was not found in ${config.agentDir}/models.json`);
	}
	return { modelRuntime, model };
}

function forwardEvent(event: AgentSessionEvent, emit: (event: ServerEvent) => void): void {
	switch (event.type) {
		case "message_update":
			if (event.assistantMessageEvent.type === "text_delta" && event.assistantMessageEvent.delta !== "") {
				emit({ type: "delta", text: event.assistantMessageEvent.delta });
			}
			return;
		case "tool_execution_start":
			emit({ type: "tool_start", name: event.toolName });
			return;
		case "tool_execution_end":
			emit({ type: "tool_end", name: event.toolName, is_error: event.isError, preview: previewOf(event.result) });
			return;
		default:
			return;
	}
}

function lastAssistantMessage(session: AgentSession): AssistantMessage | undefined {
	const messages = session.messages;
	for (let index = messages.length - 1; index >= 0; index--) {
		const message = messages[index];
		if (message !== undefined && message.role === "assistant") return message;
	}
	return undefined;
}

function assistantText(message: AssistantMessage): string {
	return message.content
		.filter((block) => block.type === "text")
		.map((block) => block.text)
		.join("");
}

/** Short single-line preview of a tool result for the tool_end event (never sent to the model). */
function previewOf(result: unknown): string {
	let text = "";
	if (typeof result === "string") {
		text = result;
	} else if (isRecord(result) && Array.isArray(result.content)) {
		text = result.content
			.map((block) => (isRecord(block) && typeof block.text === "string" ? block.text : ""))
			.filter((part) => part !== "")
			.join("\n");
	}
	if (text === "") {
		try {
			text = JSON.stringify(result) ?? "";
		} catch {
			text = String(result);
		}
	}
	const oneLine = text.replace(/\s+/g, " ").trim();
	return oneLine.length > MAX_PREVIEW_CHARS ? `${oneLine.slice(0, MAX_PREVIEW_CHARS)}…` : oneLine;
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}
