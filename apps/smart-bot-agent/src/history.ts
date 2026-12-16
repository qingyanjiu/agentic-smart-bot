// Seed messages for a cold session from the turn frame's history (agentic-app's chat_messages).

import type { HistoryMessage } from "./protocol.ts";

/** Newest history messages kept when seeding a cold session. */
export const MAX_HISTORY_MESSAGES = 40;
/** Total character budget of kept history text; oldest exchanges are dropped first. */
export const MAX_HISTORY_CHARS = 20_000;

/** Model identity stamped on seeded assistant messages (pi requires it on AssistantMessage). */
export interface SeedModel {
	readonly api: string;
	readonly provider: string;
	readonly id: string;
}

export type SeedMessage =
	| { readonly role: "user"; readonly content: string; readonly timestamp: number }
	| {
			readonly role: "assistant";
			readonly content: { readonly type: "text"; readonly text: string }[];
			readonly api: string;
			readonly provider: string;
			readonly model: string;
			readonly usage: {
				readonly input: number;
				readonly output: number;
				readonly cacheRead: number;
				readonly cacheWrite: number;
				readonly totalTokens: number;
				readonly cost: { readonly input: number; readonly output: number; readonly cacheRead: number; readonly cacheWrite: number; readonly total: number };
			};
			readonly stopReason: "stop";
			readonly timestamp: number;
	  };

/**
 * Convert wire history (roles user/assistant) into pi messages for `SessionManager.appendMessage`.
 * Keeps the newest exchanges within the count and character budgets, then drops leading assistant
 * entries so the seeded transcript starts with a user turn.
 */
export function historyToSeedMessages(history: readonly HistoryMessage[], model: SeedModel): SeedMessage[] {
	const kept = trimHistory(history);
	const baseTime = Date.now() - kept.length * 1000;
	return kept.map((item, index) => {
		const timestamp = baseTime + index * 1000;
		if (item.role === "user") return { role: "user", content: item.content, timestamp };
		return {
			role: "assistant",
			content: [{ type: "text", text: item.content }],
			api: model.api,
			provider: model.provider,
			model: model.id,
			usage: {
				input: 0,
				output: 0,
				cacheRead: 0,
				cacheWrite: 0,
				totalTokens: 0,
				cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
			},
			stopReason: "stop",
			timestamp,
		};
	});
}

function trimHistory(history: readonly HistoryMessage[]): HistoryMessage[] {
	if (history.length === 0) return [];
	let start = Math.max(0, history.length - MAX_HISTORY_MESSAGES);
	let chars = 0;
	for (let index = start; index < history.length; index++) {
		chars += history[index]!.content.length;
	}
	while (start < history.length - 1 && chars > MAX_HISTORY_CHARS) {
		chars -= history[start]!.content.length;
		start += 1;
	}
	let kept = history.slice(start);
	while (kept.length > 0 && kept[0]!.role !== "user") kept = kept.slice(1);
	return kept;
}
