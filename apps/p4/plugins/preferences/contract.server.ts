// Preferences' server contract (`@smart-bot/p4/v1/server/preferences`): the registry plugins declare them in.

import type { Preference, TableItem } from "@smart-bot/p4/v1";
import { preferencesPlugin } from "./plugin.ts";

/** Preferences contributed by the server facets that own their meaning. */
export const Preferences = preferencesPlugin.registry<
	readonly Preference[],
	ReadonlyMap<string, TableItem<Preference>>
>("declarations", { version: 1 });
