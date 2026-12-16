// History seeding tests (apps/smart-bot-agent/src/history.ts).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { historyToSeedMessages, MAX_HISTORY_CHARS, MAX_HISTORY_MESSAGES } from "../src/history.ts";

const MODEL = { api: "openai-completions", provider: "smart-bot-llm", id: "deepseek-flash" };

describe("historyToSeedMessages", () => {
	it("maps user and assistant history into pi messages", () => {
		const messages = historyToSeedMessages(
			[
				{ role: "user", content: "现在园区有多少人" },
				{ role: "assistant", content: "实时在园 12 人" },
			],
			MODEL,
		);
		assert.equal(messages.length, 2);
		assert.equal(messages[0]!.role, "user");
		assert.equal(messages[0]!.content, "现在园区有多少人");
		assert.equal(messages[1]!.role, "assistant");
		if (messages[1]!.role === "assistant") {
			assert.deepEqual(messages[1]!.content, [{ type: "text", text: "实时在园 12 人" }]);
			assert.equal(messages[1]!.api, MODEL.api);
			assert.equal(messages[1]!.provider, MODEL.provider);
			assert.equal(messages[1]!.model, MODEL.id);
			assert.equal(messages[1]!.stopReason, "stop");
			assert.equal(messages[1]!.usage.totalTokens, 0);
		}
		assert.ok(messages[0]!.timestamp < messages[1]!.timestamp);
	});

	it("drops leading assistant entries so the transcript starts with user", () => {
		const messages = historyToSeedMessages(
			[
				{ role: "assistant", content: "孤立回答" },
				{ role: "user", content: "问题" },
				{ role: "assistant", content: "回答" },
			],
			MODEL,
		);
		assert.deepEqual(
			messages.map((m) => m.role),
			["user", "assistant"],
		);
	});

	it("keeps only the newest MAX_HISTORY_MESSAGES", () => {
		const history = Array.from({ length: MAX_HISTORY_MESSAGES + 4 }, (_, index) => ({
			role: index % 2 === 0 ? ("user" as const) : ("assistant" as const),
			content: `m${index}`,
		}));
		const messages = historyToSeedMessages(history, MODEL);
		assert.equal(messages.length, MAX_HISTORY_MESSAGES);
		if (messages[0]!.role === "user") assert.equal(messages[0]!.content, "m4");
	});

	it("drops oldest entries over the character budget and still starts with a user turn", () => {
		const half = "a".repeat(MAX_HISTORY_CHARS);
		const history = [
			{ role: "user" as const, content: half },
			{ role: "assistant" as const, content: half },
			{ role: "user" as const, content: "最近的问题" },
			{ role: "assistant" as const, content: "最近的回答" },
		];
		const messages = historyToSeedMessages(history, MODEL);
		assert.deepEqual(
			messages.map((m) => (m.role === "user" ? m.content : "assistant")),
			["最近的问题", "assistant"],
		);
	});

	it("returns no messages for empty history", () => {
		assert.deepEqual(historyToSeedMessages([], MODEL), []);
	});
});
