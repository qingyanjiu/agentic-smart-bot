// /agent WebSocket shared-token gate tests (apps/smart-bot-agent/src/ws-auth.ts).
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isAuthorizedWsToken, wsAuthTokenFromEnv } from "../src/ws-auth.ts";

describe("isAuthorizedWsToken", () => {
	it("allows all upgrades when no token is configured", () => {
		assert.equal(isAuthorizedWsToken(undefined, undefined), true);
		assert.equal(isAuthorizedWsToken("anything", ""), true);
	});

	it("requires the exact token when configured", () => {
		assert.equal(isAuthorizedWsToken("shared-token", "shared-token"), true);
		assert.equal(isAuthorizedWsToken("wrong-token", "shared-token"), false);
		assert.equal(isAuthorizedWsToken(undefined, "shared-token"), false);
		assert.equal(isAuthorizedWsToken("", "shared-token"), false);
		assert.equal(isAuthorizedWsToken("short", "longer-token"), false);
	});
});

describe("wsAuthTokenFromEnv", () => {
	it("prefers SMART_BOT_AGENT_WS_TOKEN and falls back to config token", () => {
		assert.equal(
			wsAuthTokenFromEnv({
				SMART_BOT_AGENT_WS_TOKEN: "ws-token",
				SMART_BOT_AGENT_CONFIG_TOKEN: "config-token",
			} as NodeJS.ProcessEnv),
			"ws-token",
		);
		assert.equal(
			wsAuthTokenFromEnv({ SMART_BOT_AGENT_CONFIG_TOKEN: "config-token" } as NodeJS.ProcessEnv),
			"config-token",
		);
		assert.equal(wsAuthTokenFromEnv({} as NodeJS.ProcessEnv), undefined);
	});
});
