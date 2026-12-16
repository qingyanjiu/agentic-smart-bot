// The session marks probe's server facet: its Selection registered (`views.ts`).

import { defineFacet } from "@smart-bot/p4/v1";
import { serveSelections } from "@smart-bot/p4/v1/server";
import { AllSessions } from "./views.ts";

export default defineFacet((host) => serveSelections(host, [AllSessions]));
