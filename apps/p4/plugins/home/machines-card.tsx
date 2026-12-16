// The first start's Machines card (`MachinesCard`): where the owner's agents work.
// For the owner while the Pi is new (the backup thing's `isNew`, as the restore card asks), so it goes with the restore
// once the Pi is in use.

import { Button, Card, Heading, Stack, Text } from "@earendil-works/elanor-react";
import { idOf, PI_WORKSPACE, type WorkspaceId } from "@earendil-works/p4/v1";
import { BackupKind } from "@earendil-works/p4/v1/backup";
import { MachineV1 } from "@earendil-works/p4/v1/environments";
import {
	AddThing,
	ErrorLine,
	RowList,
	useAction,
	useMe,
	useMessages,
	useThing,
	useThings,
	useWorkspace,
	ValueRow,
} from "@earendil-works/p4/v1/web";
import { useMachines } from "@earendil-works/p4/v1/web/environments";
import { useEffect, useState } from "react";
import { messages } from "./messages.ts";

/** What the card reads of Pi: its info (its id, once present). */
const INFO = ["info"] as const;

/** What the card reads of the backup thing: nothing (its `isNew` is a call). */
const NO_READ = [] as const;

/** The card, for Pi's owner while Pi is new; nothing for anyone else or while it loads. */
export function MachinesCard() {
	const me = useMe();
	const owner = me?.kind === "person" && me.owner;
	const hold = useWorkspace(owner ? PI_WORKSPACE : undefined, INFO);
	if (!owner || hold.kind !== "ready" || !hold.held.data.info.present) return null;
	return <WhileNew pi={hold.held.data.info.workspace} />;
}

/** The card for Pi `pi` while it is new (its backup thing's `isNew`, asked once per grant). */
function WhileNew({ pi }: { readonly pi: WorkspaceId }) {
	const listed = useThings(pi, { kind: BackupKind });
	const backup = listed.kind === "ready" ? listed.rows.map((row) => idOf(BackupKind, row)).find(Boolean) : undefined;
	const hold = useThing(BackupKind, pi, backup, NO_READ);
	const held = hold.kind === "ready" ? hold.held : undefined;
	const manage = held?.can.manage;
	const { run } = useAction(held);
	const [isNew, setIsNew] = useState<boolean>();
	useEffect(() => {
		if (manage === undefined) return;
		void run((ctx) => manage.isNew({}, ctx)).then((asked) => {
			if (asked.kind === "done") setIsNew(asked.value);
		});
	}, [manage, run]);
	return isNew === true ? <Machines pi={pi} /> : null;
}

/** The card for the owner of Pi `pi`. */
function Machines({ pi }: { readonly pi: WorkspaceId }) {
	const { t } = useMessages(messages);
	const machines = useMachines(pi);
	const rows = machines.kind === "ready" ? machines.rows : undefined;
	const [adding, setAdding] = useState(false);
	return (
		<Card data-home-machines="">
			<Stack gap="medium">
				<Stack gap="small">
					<Heading level={2} size={4}>
						{t("machinesTitle")}
					</Heading>
					<Text>{t("machinesWhy")}</Text>
				</Stack>
				{machines.kind === "failed" ? <ErrorLine text={machines.error} /> : null}
				{rows === undefined || rows.length === 0 ? null : (
					<RowList>
						{rows.map((machine) => (
							<ValueRow
								data={{ "data-home-machine": machine.machine }}
								key={machine.machine}
								label={machine.name}
								value={machine.status === "ready" ? t("machineReady") : t("machineUnavailable")}
							/>
						))}
					</RowList>
				)}
				<Stack align="start" direction="row" gap="small">
					<Button data-home-add-machine="" onClick={() => setAdding(true)}>
						{t("addMachine")}
					</Button>
				</Stack>
			</Stack>
			{adding ? (
				<AddThing
					kind={MachineV1}
					onAdded={() => setAdding(false)}
					onClose={() => setAdding(false)}
					workspace={pi}
				/>
			) : null}
		</Card>
	);
}
