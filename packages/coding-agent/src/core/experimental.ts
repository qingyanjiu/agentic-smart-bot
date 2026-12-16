export function areExperimentalFeaturesEnabled(): boolean {
	return process.env.SMART_BOT_EXPERIMENTAL === "1";
}
