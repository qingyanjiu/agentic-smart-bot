// Wire-frame and upstream-config parsing tests (apps/smart-bot-agent/src/protocol.ts).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { parseAgentConfig, parseClientFrame, sessionKey } from "../src/protocol.ts";

describe("parseClientFrame", () => {
	it("parses a turn frame with mode and history", () => {
		const frame = parseClientFrame(
			JSON.stringify({
				type: "turn",
				user_id: "u1",
				session_id: "s1",
				query: "现在园区有多少人",
				mode: "loop",
				history: [
					{ role: "user", content: "你好" },
					{ role: "assistant", content: "你好" },
					{ role: "system", content: "忽略" },
				],
			}),
		);
		assert.deepEqual(frame, {
			type: "turn",
			user_id: "u1",
			session_id: "s1",
			query: "现在园区有多少人",
			mode: "loop",
			history: [
				{ role: "user", content: "你好" },
				{ role: "assistant", content: "你好" },
			],
		});
	});

	it("defaults mode to loop and history to empty", () => {
		const frame = parseClientFrame(JSON.stringify({ type: "turn", user_id: "u", session_id: "s", query: "q" }));
		assert.equal(frame?.type, "turn");
		if (frame?.type === "turn") {
			assert.equal(frame.mode, "loop");
			assert.deepEqual(frame.history, []);
		}
	});

	it("parses stop frames", () => {
		assert.deepEqual(parseClientFrame(JSON.stringify({ type: "stop" })), { type: "stop" });
	});

	it("rejects invalid json, missing fields, config frames and unknown types", () => {
		assert.equal(parseClientFrame("not json"), undefined);
		assert.equal(parseClientFrame("[]"), undefined);
		assert.equal(parseClientFrame(JSON.stringify({ type: "turn", user_id: "u", query: "q" })), undefined);
		assert.equal(parseClientFrame(JSON.stringify({ type: "turn", user_id: "u", session_id: "s", query: "  " })), undefined);
		assert.equal(parseClientFrame(JSON.stringify({ type: "config", llm: {}, mcp_servers: {} })), undefined);
		assert.equal(parseClientFrame(JSON.stringify({ type: "hello" })), undefined);
	});
});

describe("sessionKey", () => {
	it("joins user and session ids", () => {
		assert.equal(sessionKey("u1", "s1"), "u1:s1");
	});
});

describe("parseAgentConfig", () => {
	const config = {
		llm: { base_url: "https://token.sensenova.cn/v1", model: "m1", api_key: "k1", max_tokens: 8192 },
		mcp_servers: {
			local: {
				url: "http://localhost:2223/mcp/personStatus",
				headers: { Authorization: "Bearer t" },
				timeout: 15,
			},
		},
		system_prompt: "你是智慧园区的数据查询助手。",
	};

	it("parses a config payload with llm, mcp servers and prompt", () => {
		assert.deepEqual(parseAgentConfig(JSON.parse(JSON.stringify(config))), {
			llm: { base_url: "https://token.sensenova.cn/v1", model: "m1", api_key: "k1", max_tokens: 8192 },
			mcp_servers: {
				local: {
					kind: "http",
					url: "http://localhost:2223/mcp/personStatus",
					headers: { Authorization: "Bearer t" },
					timeout: 15,
				},
			},
			system_prompt: "你是智慧园区的数据查询助手。",
		});
	});

	it("accepts an empty mcp_servers object and no system_prompt", () => {
		const parsed = parseAgentConfig({
			llm: { base_url: "http://localhost:11434/v1", model: "m", api_key: "k" },
			mcp_servers: {},
			system_prompt: "   ",
		});
		assert.deepEqual(parsed, {
			llm: { base_url: "http://localhost:11434/v1", model: "m", api_key: "k" },
			mcp_servers: {},
		});
	});

	it("parses stdio mcp servers with command, args and env", () => {
		const parsed = parseAgentConfig({
			llm: { base_url: "http://localhost:11434/v1", model: "m", api_key: "k" },
			mcp_servers: {
				search: { command: "uvx", args: ["free-search-mcp"], env: { FOO: "bar" }, timeout: 15 },
			},
		});
		assert.deepEqual(parsed?.mcp_servers.search, {
			kind: "stdio",
			command: "uvx",
			args: ["free-search-mcp"],
			env: { FOO: "bar" },
			timeout: 15,
		});
	});

	it("rejects incomplete or invalid config payloads", () => {
		assert.equal(parseAgentConfig(null), undefined);
		assert.equal(parseAgentConfig({ mcp_servers: {} }), undefined);
		assert.equal(parseAgentConfig({ llm: { ...config.llm, api_key: "" }, mcp_servers: {} }), undefined);
		assert.equal(parseAgentConfig({ llm: config.llm }), undefined);
		const bad: unknown[] = [
			{ ...config, llm: { ...config.llm, base_url: "not-a-url" } },
			{ ...config, llm: { ...config.llm, max_tokens: 0 } },
			{ ...config, mcp_servers: { local: { url: "http://x/mcp", headers: { a: 1 } } } },
			{ ...config, mcp_servers: { local: { url: "http://x/mcp", timeout: -1 } } },
			{ ...config, mcp_servers: { local: { url: "ftp://x/mcp" } } },
			{ ...config, mcp_servers: { search: { command: "" } } },
			{ ...config, mcp_servers: { search: { command: "uvx", args: "free-search-mcp" } } },
			{ ...config, mcp_servers: { search: { command: "uvx", args: [1] } } },
			{ ...config, mcp_servers: { search: { command: "uvx", env: { FOO: 1 } } } },
			{ ...config, mcp_servers: { search: { url: "https://x/mcp", command: "uvx" } } },
		];
		for (const item of bad) assert.equal(parseAgentConfig(item), undefined);
	});
});
