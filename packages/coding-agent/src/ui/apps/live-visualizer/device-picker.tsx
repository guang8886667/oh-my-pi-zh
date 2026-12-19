/** @jsxImportSource @oh-my-pi/pi-tui */
/**
 * The live bar's microphone / speaker picker: this machine's devices of that kind (the one in use
 * selected), then one `Remote: <viewer>` row per Tern viewer that can host the call's audio.
 */
import type { JSXNode } from "@oh-my-pi/pi-tui";
import type { TspPickerItem } from "@oh-my-pi/pi-wire";
import { t } from "../../../i18n";
import type { LiveDeviceKind } from "../../../live/routes";
import { confirmKbd } from "../../keys/hints";
import { closeAction, pickerAction, SelectSheet } from "../../overlays/pickers/select-sheet";
import { LIVE_DEVICE_ICONS } from "./model";

export interface LiveDevicePickerProps {
	readonly kind: LiveDeviceKind;
	readonly items: readonly TspPickerItem[];
	readonly current: readonly string[];
	onPick(id: string): void;
	onCancel(): void;
}

export function LiveDevicePicker(props: LiveDevicePickerProps): JSXNode {
	const input = props.kind === "input";
	const title = t(input ? "Microphone" : "Speaker");
	return (
		<SelectSheet
			title={title}
			icon={LIVE_DEVICE_ICONS[props.kind]}
			noun={t("devices")}
			items={props.items}
			current={props.current}
			empty={input ? "No microphones" : "No speakers"}
			subtitle={t("A remote viewer takes both microphone and speaker")}
			actions={[pickerAction("confirm", t("Select"), confirmKbd(), { primary: true }), closeAction(t("Close"))]}
			term={{ title, hint: null }}
			onPick={props.onPick}
			onCancel={props.onCancel}
		/>
	);
}
