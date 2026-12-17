// Upstream config pull tests (apps/smart-bot-agent/src/upstream-config.ts).
import assert from "node:assert/strict";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { afterEach, describe, it } from "node:test";
import { CONFIG_TOKEN_HEADER, fetchUpstreamConfig } from "../src/upstream-config.ts";

const CONFIG = {
	llm: { base_url: "https://llm.test/v1", model: "m1", api_key: "k1", max_tokens: 4096 },
	mcp_servers: {
		local: { url: "http://127.0.0.1:2223/mcp/personStatus", headers: { Authorization: "Bearer t" }, timeout: 15 },
	},
	system_prompt: "你是智慧园区的数据查询助手。",
};

const servers: ReturnType<typeof createServer>[] = [];

afterEach(async () => {
	for (const current of servers.splice(0)) {
		current.closeAllConnections();
		await new Promise<void>((resolve) => current.close(() => resolve()));
	}
});

async function startServer(
	handler: (request: IncomingMessage, response: ServerResponse) => void,
): Promise<string> {
	const current = createServer(handler);
	servers.push(current);
	await new Promise<void>((resolve) => current.listen(0, "127.0.0.1", () => resolve()));
	const address = current.address();
	if (address === null || typeof address === "string") throw new Error("no server address");
	return `http://127.0.0.1:${address.port}/internal/smart-bot/config`;
}

describe("fetchUpstreamConfig", () => {
	it("fetches a valid config and sends the shared token header", async () => {
		let seenToken: string | undefined;
		const url = await startServer((request, response) => {
			seenToken = request.headers[CONFIG_TOKEN_HEADER.toLowerCase()] as string | undefined;
			response.writeHead(200, { "content-type": "application/json" });
			response.end(JSON.stringify(CONFIG));
		});
		const config = await fetchUpstreamConfig({ url, token: "shared-secret", intervalMs: 30_000 });
		assert.equal(seenToken, "shared-secret");
		assert.deepEqual(config, {
			llm: CONFIG.llm,
			mcp_servers: {
				local: { kind: "http", ...CONFIG.mcp_servers.local },
			},
			system_prompt: CONFIG.system_prompt,
		});
	});

	it("omits the token header when no token is configured", async () => {
		let seenToken: string | undefined = "unset";
		const url = await startServer((request, response) => {
			seenToken = request.headers[CONFIG_TOKEN_HEADER.toLowerCase()] as string | undefined;
			response.writeHead(200, { "content-type": "application/json" });
			response.end(JSON.stringify(CONFIG));
		});
		await fetchUpstreamConfig({ url, token: undefined, intervalMs: 30_000 });
		assert.equal(seenToken, undefined);
	});

	it("reports non-2xx responses with status and body", async () => {
		const url = await startServer((_request, response) => {
			response.writeHead(403, { "content-type": "application/json" });
			response.end('{"detail":"forbidden"}');
		});
		await assert.rejects(
			() => fetchUpstreamConfig({ url, token: undefined, intervalMs: 30_000 }),
			/HTTP 403/,
		);
	});

	it("rejects invalid JSON and invalid config payloads", async () => {
		const badJsonUrl = await startServer((_request, response) => {
			response.writeHead(200, { "content-type": "application/json" });
			response.end("not json");
		});
		await assert.rejects(
			() => fetchUpstreamConfig({ url: badJsonUrl, token: undefined, intervalMs: 30_000 }),
			/not valid JSON/,
		);

		const badConfigUrl = await startServer((_request, response) => {
			response.writeHead(200, { "content-type": "application/json" });
			response.end(JSON.stringify({ llm: {}, mcp_servers: {} }));
		});
		await assert.rejects(
			() => fetchUpstreamConfig({ url: badConfigUrl, token: undefined, intervalMs: 30_000 }),
			/not a valid smart-bot config/,
		);
	});
});
