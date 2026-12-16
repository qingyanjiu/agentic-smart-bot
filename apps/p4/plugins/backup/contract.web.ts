// The backup plugin's web contract (`@smart-bot/p4/v1/web/backup`, target §18): the component it offers others.
// A token only: its implementation comes with the plugin's web facet.

import { plugin } from "@smart-bot/p4/v1/web";

/** The plugin's names on the page: its component token. */
const backupWeb = plugin("pi.backup");

/** The owner's restore of a new Pi from a backup; nothing for anyone else, or once the Pi is in use. */
export const RestoreBackup = backupWeb.component<Record<never, never>>("restore-backup");
