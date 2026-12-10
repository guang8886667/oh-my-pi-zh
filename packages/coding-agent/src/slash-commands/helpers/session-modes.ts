import type { AgentSession } from "../../session/agent-session";
import {
	cfgComputerDisplay,
	cfgComputerEnabled,
	cfgComputerMaxHeight,
	cfgComputerMaxWidth,
	cfgComputerTakeover,
} from "../../tools/settings";
import { t } from "../../i18n";

/** Slow-mode value: the flex tier, or the Anthropic low-priority window state. */
function describeSlowMode(session: AgentSession): string {
	if (!session.isSlowModeEnabled()) return t("off");
	if (session.model?.provider !== "anthropic") return t("flex tier");
	return session.getAnthropicSlowModeLabel() ?? t("low priority at the Claude session limit");
}

/** Speed-tier selection and effective computer-use settings shown by `/session info`. */
export function sessionModeRows(session: AgentSession): [label: string, value: string][] {
	const settings = session.settings;
	const fast = session.isUltrafastModeEnabled()
		? t("Ultrafast")
		: session.isFastModeEnabled()
			? t("Fast (priority)")
			: t("off");
	const slow = describeSlowMode(session);
	const computerEnabled = cfgComputerEnabled.get(settings);
	const computerActive = session.getEvalPreludes().some(definition => definition.name === "computer");
	return [
		[t("Fast tier"), fast],
		[t("Slow mode"), slow],
		[t("Computer use"), computerEnabled ? t("enabled") : t("disabled")],
		[t("Computer prelude"), computerActive ? t("active") : t("inactive")],
		[
			t("Computer settings"),
			`display=${cfgComputerDisplay.get(settings)}, maxWidth=${cfgComputerMaxWidth.get(settings)}, maxHeight=${cfgComputerMaxHeight.get(settings)}, takeover=${cfgComputerTakeover.get(settings)}`,
		],
	];
}
