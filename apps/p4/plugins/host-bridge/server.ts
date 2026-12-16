// The host bridge's server facet: contributes the signed-out page's script (`signed-out.ts`, built into
// `signed-out.generated.ts`) to every page's HTML (`spec/README.md`, "Signed out").

import { contribute, defineFacet } from "@smart-bot/p4/v1";
import { SignedOutPageScripts } from "@smart-bot/p4/v1/server";
import { hostBridgePlugin } from "./plugin.ts";
import { SIGNED_OUT_SCRIPT } from "./signed-out.generated.ts";

export default defineFacet((host) => {
	contribute(host, hostBridgePlugin.id("signed-out"), (self) => {
		self.contribute(SignedOutPageScripts, { source: SIGNED_OUT_SCRIPT });
	});
});
