// German catalog for pi.home.

import type { MessagesOf, Translation } from "@smart-bot/p4/v1";
import type { messages } from "@smart-bot/p4/v1/home";

export const catalog = {
	namespace: "pi.home",
	locale: "de",
	messages: {
		plugin: "Startseite",
		app: "Startseite",
		apps: "Apps",
		machinesTitle: "Rechner",
		machinesWhy:
			"Wo deine Agenten arbeiten: dieser Computer und andere, die du über SSH erreichst. Weitere fügst du später in den Einstellungen hinzu.",
		machineReady: "Bereit",
		machineUnavailable: "Nicht erreichbar",
		addMachine: "Rechner hinzufügen",
	} satisfies Partial<MessagesOf<typeof messages>>,
} satisfies Translation;
