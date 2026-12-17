// Entry point of the SMART_BOT agent WebSocket service: HTTP /health, the `/agent` WebSocket
// endpoint spoken by agentic-app's agent/smart_bot_bridge.py, and polling of agentic-app's config.

import { createServer } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import { loadServiceConfig, prepareAgentDir } from "./config.ts";
import { type ClientFrame, parseClientFrame, type ServerEvent, sessionKey } from "./protocol.ts";
import { SessionRegistry } from "./sessions.ts";
import { CONFIG_RETRY_MS, type ConfigPoller, fetchUpstreamConfig, startConfigPoller } from "./upstream-config.ts";
import { isAuthorizedWsToken, wsAuthTokenFromEnv } from "./ws-auth.ts";

type RawData = Buffer | ArrayBuffer | Buffer[];

interface ActiveTurn {
	readonly key: string;
	readonly running: Promise<void>;
}

function frameText(data: RawData): string {
	if (Array.isArray(data)) return Buffer.concat(data).toString("utf8");
	return Buffer.from(data).toString("utf8");
}

function sendEvent(ws: WebSocket, event: ServerEvent): void {
	if (ws.readyState !== WebSocket.OPEN) return;
	try {
		ws.send(JSON.stringify(event));
	} catch (error) {
		console.warn(`[smart-bot-agent] send failed: ${errorMessage(error)}`);
	}
}

function serveConnection(ws: WebSocket, registry: SessionRegistry): void {
	let active: ActiveTurn | undefined;

	ws.on("message", (data) => {
		const frame = parseClientFrame(frameText(data));
		if (frame === undefined) {
			console.warn("[smart-bot-agent] ignored invalid frame");
			return;
		}
		if (frame.type === "stop") {
			if (active === undefined) {
				console.info("[smart-bot-agent] stop ignored: no active turn on this connection");
				return;
			}
			void registry.abortSession(active.key).catch((error: unknown) => {
				console.warn(`[smart-bot-agent] abort failed: ${errorMessage(error)}`);
			});
			return;
		}
		if (active !== undefined) {
			sendEvent(ws, { type: "error", message: "一条连接同时只处理一轮提问。" });
			return;
		}
		startTurn(ws, frame, registry, (next) => {
			active = next;
		}, () => active);
	});

	ws.on("close", () => {
		if (active === undefined) return;
		void registry.abortSession(active.key).catch((error: unknown) => {
			console.warn(`[smart-bot-agent] abort on close failed: ${errorMessage(error)}`);
		});
	});
	ws.on("error", (error) => {
		console.warn(`[smart-bot-agent] connection error: ${error.message}`);
	});
}

function startTurn(
	ws: WebSocket,
	frame: Extract<ClientFrame, { type: "turn" }>,
	registry: SessionRegistry,
	setActive: (active: ActiveTurn | undefined) => void,
	getActive: () => ActiveTurn | undefined,
): void {
	const key = sessionKey(frame.user_id, frame.session_id);
	console.info(`[smart-bot-agent] turn request -- ${key} query=${JSON.stringify(frame.query.slice(0, 120))}`);
	const running = registry.runTurn(frame, (event) => sendEvent(ws, event));
	const turn: ActiveTurn = { key, running };
	setActive(turn);
	void running.finally(() => {
		if (getActive() === turn) setActive(undefined);
	});
}

async function main(): Promise<void> {
	const config = loadServiceConfig();
	const prepared = prepareAgentDir(config);
	const registry = await SessionRegistry.create(config, prepared);

	let poller: ConfigPoller | undefined;
	const upstream = config.upstreamConfig;
	if (upstream !== undefined) {
		let initialPulled = false;
		try {
			const pulled = await fetchUpstreamConfig(upstream);
			await registry.applyPushedConfig(pulled);
			initialPulled = true;
		} catch (error) {
			console.warn(`[smart-bot-agent] initial config pull failed: ${errorMessage(error)}`);
		}
		poller = startConfigPoller(
			upstream,
			async (next) => {
				await registry.applyPushedConfig(next);
			},
			initialPulled ? upstream.intervalMs : Math.min(upstream.intervalMs, CONFIG_RETRY_MS),
		);
	}

	const server = createServer((request, response) => {
		if (request.url === "/health") {
			response.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
			response.end("ok");
			return;
		}
		response.writeHead(404, { "content-type": "text/plain; charset=utf-8" });
		response.end("not found");
	});
	const wsAuthToken = wsAuthTokenFromEnv();
	if (wsAuthToken === undefined) {
		console.warn(
			"[smart-bot-agent] WS auth disabled: set SMART_BOT_AGENT_WS_TOKEN or SMART_BOT_AGENT_CONFIG_TOKEN",
		);
	}
	const wss = new WebSocketServer({
		server,
		path: config.path,
		verifyClient: (info, callback) => {
			const header = info.req.headers["x-smart-bot-token"];
			const provided = Array.isArray(header) ? header[0] : header;
			if (isAuthorizedWsToken(provided, wsAuthToken)) {
				callback(true);
				return;
			}
			console.warn("[smart-bot-agent] rejected WebSocket upgrade: invalid or missing token");
			callback(false, 401, "Unauthorized");
		},
	});
	wss.on("connection", (ws) => serveConnection(ws, registry));

	const shutdown = (): void => {
		console.info("[smart-bot-agent] shutting down");
		poller?.stop();
		for (const client of wss.clients) client.close();
		wss.close();
		registry.disposeAll();
		server.close(() => process.exit(0));
		setTimeout(() => process.exit(0), 2000).unref();
	};
	process.on("SIGINT", shutdown);
	process.on("SIGTERM", shutdown);

	server.listen(config.port, config.host, () => {
		console.info(`[smart-bot-agent] listening on ws://${config.host}:${config.port}${config.path}`);
		if (upstream !== undefined) {
			console.info(
				`[smart-bot-agent] config source: poll ${upstream.url} every ${Math.round(upstream.intervalMs / 1000)}s`,
			);
		} else if (config.standalone !== undefined) {
			console.info(`[smart-bot-agent] model=${config.standalone.modelId} (standalone env)`);
		} else {
			console.info("[smart-bot-agent] no config source: set SMART_BOT_AGENT_CONFIG_URL or standalone LLM_*");
		}
		console.info(`[smart-bot-agent] workspace=${config.workspace} agentDir=${config.agentDir}`);
		console.info(
			`[smart-bot-agent] mcp: servers=${prepared.mcpServers} source=${prepared.mcpSource} file=${prepared.mcpPath}`,
		);
	});
}

function errorMessage(error: unknown): string {
	return error instanceof Error ? error.message : String(error);
}

main().catch((error: unknown) => {
	console.error(`[smart-bot-agent] fatal: ${errorMessage(error)}`);
	process.exit(1);
});
