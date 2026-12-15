import type { ClientIdentity } from "@earendil-works/pi-ai";
import { VERSION } from "../config.ts";

/**
 * How SMART_BOT's requests identify it to providers: a detailed `User-Agent` with our version and no provider
 * attribution. Add an attribution here when we want one.
 */
export function getClientIdentity(): ClientIdentity {
	return {
		userAgent: "detailed",
		version: VERSION,
		attribution: null,
	};
}
