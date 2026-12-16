// The home app (target §21, "Home"): a global app, the install's default, drawing home as a launcher.
// Its tiles are the chrome's `AppTiles`, the app switcher's own entries, so new apps show up by themselves and the set
// and order are the switcher's. It reads no path or focus: at home both are empty, and named on a workspace it draws
// the same launcher.

import { Container, Heading, Stack } from "@earendil-works/elanor-react";
import { SMART_BOT_WORKSPACE } from "@smart-bot/p4/v1";
import { type AppProps, useComponent, useMessages, useWorkspace } from "@smart-bot/p4/v1/web";
import { RestoreBackup } from "@smart-bot/p4/v1/web/backup";
import { AppTiles } from "@smart-bot/p4/v1/web/chrome";
import { ImportLogins } from "@smart-bot/p4/v1/web/login-import";
import { FirstLogin } from "@smart-bot/p4/v1/web/sessions";
import type { ReactNode } from "react";
import styles from "./home.module.css";
import { MachinesCard } from "./machines-card.tsx";
import { messages } from "./messages.ts";

/** Home: the setup cards while they apply, then the app tiles. */
export function HomeAppView(_props: AppProps) {
	const { t } = useMessages(messages);
	const Tiles = useComponent(AppTiles);
	const Import = useComponent(ImportLogins);
	const Restore = useComponent(RestoreBackup);
	return (
		<Container className={styles.home} data-home-app="">
			<Stack align="stretch" direction="column" gap="large">
				<PiFirstLogin importCard={Import === undefined ? undefined : <Import />} />
				<MachinesCard />
				{Restore === undefined ? null : <Restore />}
				<Stack align="stretch" direction="column" gap="small">
					<Heading level={2} size={4}>
						{t("apps")}
					</Heading>
					{Tiles === undefined ? null : <Tiles />}
				</Stack>
			</Stack>
		</Container>
	);
}

/** What home reads of Pi: whether the reader is present there. */
const INFO = ["info"] as const;

/**
 * The first-login ask at Pi with the login import's card as its second way in, for a reader present there (a guest of
 * a workspace below has none: Pi isn't theirs).
 */
function PiFirstLogin({ importCard }: { readonly importCard: ReactNode }) {
	const held = useWorkspace(SMART_BOT_WORKSPACE, INFO);
	const info = held.kind === "ready" ? held.held.data.info : undefined;
	return info?.present === true ? <FirstLogin importCard={importCard} workspace={info.workspace} /> : null;
}
