// Shared-token gate for the /agent WebSocket upgrade.

import { timingSafeEqual } from "node:crypto";

/** Return whether a WebSocket upgrade is authorized; an empty expected token keeps local dev open. */
export function isAuthorizedWsToken(provided: string | undefined, expected: string | undefined): boolean {
	const expectedToken = (expected ?? "").trim();
	if (!expectedToken) return true;
	const providedToken = (provided ?? "").trim();
	if (!providedToken) return false;
	const expectedBytes = Buffer.from(expectedToken);
	const providedBytes = Buffer.from(providedToken);
	return expectedBytes.length === providedBytes.length && timingSafeEqual(expectedBytes, providedBytes);
}

/** Token for /agent WS auth: SMART_BOT_AGENT_WS_TOKEN, falling back to the config-pull token. */
export function wsAuthTokenFromEnv(env: NodeJS.ProcessEnv = process.env): string | undefined {
	const explicit = (env.SMART_BOT_AGENT_WS_TOKEN ?? "").trim();
	if (explicit) return explicit;
	const fallback = (env.SMART_BOT_AGENT_CONFIG_TOKEN ?? "").trim();
	return fallback || undefined;
}
