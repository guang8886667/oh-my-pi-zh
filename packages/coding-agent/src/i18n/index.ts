/**
 * UI localization.
 *
 * The TUI renders whatever a node's text prop holds; this module decides what
 * that text is. A dictionary of exact English strings plus a short list of
 * count/format rules is installed as the TUI translator, so chrome — labels,
 * hints, status segments, dialog copy, help — renders in the selected language
 * while drafts, answers, code, and file paths pass through untouched.
 *
 * Locale resolution, highest priority first:
 *   1. `OMP_LANG` (`zh`, `zh-CN`, `cn` → Chinese; `en` → English)
 *   2. `tui.language` in the agent config (`~/.omp/config.yml`)
 *   3. `zh-CN` when the process locale starts with `zh`
 *   4. English
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { getAgentDir, logger } from "@oh-my-pi/pi-utils";
import { setTranslator } from "@oh-my-pi/pi-tui/i18n";
import { YAML } from "bun";
import ZH_CN from "./zh-CN.json" with { type: "json" };

/** Languages the UI ships copy for. */
export type UiLocale = "en" | "zh-CN";

/** Every supported locale, in menu order. */
export const UI_LOCALES: readonly UiLocale[] = ["zh-CN", "en"];

/** Human names for the language picker; each is written in its own language. */
export const UI_LOCALE_LABELS: Readonly<Record<UiLocale, string>> = {
	"zh-CN": "简体中文",
	en: "English",
};

const DICTIONARY: Readonly<Record<string, string>> = ZH_CN;
let exact: Map<string, string> | null = null;
let locale: UiLocale = "en";

/** Counts and status lines the dictionary cannot hold: one rule per shape. */
const RULES: readonly (readonly [RegExp, (m: RegExpMatchArray) => string])[] = [
	[/^(\d+) skills?$/, m => `${m[1]} 个技能`],
	[/^(\d+) files?$/, m => `${m[1]} 个文件`],
	[/^Reloaded (\d+) subagents?$/, m => `已重新加载 ${m[1]} 个子代理`],
	[/^(\d+) changed$/, m => `${m[1]} 个有变更`],
	[/^\+(\d+) more files? changed$/, m => `另有 ${m[1]} 个文件已更改`],
	[/^\[timeout clamped: (\d+(?:\.\d+)?s) → (\d+(?:\.\d+)?s)\]$/, m => `[超时时间已调整：${m[1]} → ${m[2]}]`],
	[/^(\d+(?:\.\d+)?%) of window$/, m => `上下文窗口的 ${m[1]}`],
	[/^(\d+(?:\.\d+)?%) of (\S+) base$/, m => `基准窗口 ${m[2]} 的 ${m[1]}`],
	[/^fixed (\S+), capped by window$/, m => `固定值 ${m[1]}，受窗口上限限制`],
	[/^Remove saved tool outputs from sessions unused for (\d+) days$/, m => `删除 ${m[1]} 天未使用的会话中保存的工具输出`],
	[/^\+(\d+) lines$/, m => `+${m[1]} 行`],
	[/^(\d+) chars$/, m => `${m[1]} 个字符`],
	[/^(\d+) active tools$/, m => `${m[1]} 个活动工具`],
	[/^(\d+) active \/ (\d+) available$/, m => `${m[1]} 个活动 / ${m[2]} 个可用`],
	[/^context (\d+)% used$/, m => `上下文已用 ${m[1]}%`],
	[/^(\d+)% \(([\d,]+)\/([\d,]+)\)$/, m => `${m[1]}%（${m[2]}/${m[3]}）`],
	[/^Force: (.+)$/, m => `强制：${m[1]}`],
	[/^This turn: (.+)$/, m => `本轮：${m[1]}`],
	[/^Setup step (\d+) of (\d+)$/, m => `设置第 ${m[1]} / ${m[2]} 步`],
	[/^Move cursor \/ browse history \((.+) when empty\)$/, m => `移动光标 / 浏览历史（为空时按 ${m[1]}）`],
	// Tool cards hide long output behind "… N more lines" / "… N more matches".
	[/^… (\d+) more (\w+)$/, m => `… ${m[1]} ${moreNoun(m[2]!)}未显示`],
	[/^… \+(\d+) more (\w+)$/, m => `… +${m[1]} ${moreNoun(m[2]!)}未显示`],
	[/^… (\d+) more (\w+) \((.+) to expand\)$/, m => `… ${m[1]} ${moreNoun(m[2]!)}未显示（${m[3]} 展开）`],
	[/^… \((\d+) earlier lines, showing (\d+) of (\d+)\)$/, m => `… （更早的 ${m[1]} 行，显示 ${m[2]} / ${m[3]}）`],
	[/^… \((\d+) earlier lines, showing (\d+) of (\d+)\) \((.+) to expand\)$/, m => `… （更早的 ${m[1]} 行，显示 ${m[2]} / ${m[3]}；${m[4]} 展开）`],
	[/^(\d+) more (\w+)$/, m => `${m[1]} ${moreNoun(m[2]!)}未显示`],
	[/^⟦(.+): Expand⟧$/, m => `⟦${m[1]}：展开⟧`],
	[/^⇡ first (\d+)$/, m => `⇡ 前 ${m[1]} 行`],
	[/^⇡ last (\d+)$/, m => `⇡ 后 ${m[1]} 行`],
	[/^⇡ first (\d+) of (\d+)$/, m => `⇡ 前 ${m[1]} / ${m[2]} 行`],
	[/^⇡ last (\d+) of (\d+)$/, m => `⇡ 后 ${m[1]} / ${m[2]} 行`],
	[/^(\d+) of (\d+) lines$/, m => `${m[1]} / ${m[2]} 行`],
	[/^↑ (\d+) more$/, m => `↑ 上方还有 ${m[1]} 行`],
	[/^↓ (\d+) more$/, m => `↓ 下方还有 ${m[1]} 行`],
	[/^fallback (\d+)$/, m => `后备 ${m[1]}`],
	[/^cycle (\d+)$/, m => `循环 ${m[1]}`],
	[/^Stop (\d+) of the quick-switch cycle$/, m => `快速切换循环的第 ${m[1]} 站`],
	[/^No quick roles in the (.+) cycle$/, m => `循环 ${m[1]} 中没有快速角色`],
];

/** Chinese measure word for a "… N more <noun>" tail. */
function moreNoun(noun: string): string {
	const lower = noun.toLowerCase();
	if (lower.startsWith("match")) return "个匹配";
	if (lower.startsWith("line")) return "行";
	if (lower.startsWith("hunk")) return "个区块";
	if (lower.startsWith("file")) return "个文件";
	if (lower.startsWith("process")) return "个进程";
	if (lower.startsWith("recipient")) return "个收件人";
	if (lower === "log") return "行日志";
	return "条";
}

/** Normalizes a configured or environment value to a supported locale. */
export function normalizeLocale(value: unknown): UiLocale | undefined {
	if (typeof value !== "string") return undefined;
	const tag = value.trim().toLowerCase();
	if (tag === "" || tag === "en" || tag.startsWith("en-")) return "en";
	if (tag === "zh" || tag === "cn" || tag === "zh-cn" || tag === "zh-hans" || tag.startsWith("zh")) return "zh-CN";
	return undefined;
}

function dictionary(): Map<string, string> {
	if (exact === null) exact = new Map(Object.entries(DICTIONARY));
	return exact;
}

/**
 * One chrome string in the active locale.
 *
 * Exact matches win; a padded label (dialog rows pad their text) falls back to
 * the trimmed string with its surrounding whitespace preserved. Everything
 * else is returned as given, so ids, paths, and prose are never rewritten.
 */
export function t(text: string): string {
	if (locale !== "zh-CN" || text.length === 0) return text;
	const dict = dictionary();
	const direct = dict.get(text);
	if (direct !== undefined) return direct;
	if (text !== text.trim()) {
		const core = text.trim();
		const hit = dict.get(core);
		if (hit !== undefined) {
			const lead = text.slice(0, text.indexOf(core));
			return `${lead}${hit}${text.slice(lead.length + core.length)}`;
		}
	}
	// Composed chrome: a slash row's `hint - label` and its `Label: state`
	// split translate each half, so "on - Toggle computer use" and
	// "Model: <id>" localize without one entry per combination.
	const dash = text.split(" - ");
	if (dash.length === 2) {
		const head = dict.get(dash[0]!);
		const tail = dict.get(dash[1]!);
		if (head !== undefined || tail !== undefined) return `${head ?? dash[0]} - ${tail ?? dash[1]}`;
	}
	const colon = text.indexOf(": ");
	if (colon > 0 && colon < text.length - 2) {
		const label = text.slice(0, colon);
		const state = text.slice(colon + 2);
		const head = dict.get(label);
		const tail = dict.get(state);
		if (head !== undefined || tail !== undefined) return `${head ?? label}: ${tail ?? state}`;
	}
	for (const [pattern, format] of RULES) {
		const match = pattern.exec(text);
		if (match) return format(match);
	}
	return text;
}

/** The active UI locale. */
export function getLocale(): UiLocale {
	return locale;
}

/**
 * Switches the language and repaints every localized node.
 *
 * The translator is always installed (identity in English), so a switch is
 * one signal bump the TUI already knows how to invalidate.
 */
export function setLocale(next: UiLocale): void {
	locale = next;
	setTranslator(next === "zh-CN" ? t : null);
}

/** Reads `tui.language` straight from the agent config, before the settings graph loads. */
function configuredLocale(): UiLocale | undefined {
	for (const name of ["config.yml", "config.yaml"]) {
		const file = path.join(getAgentDir(), name);
		try {
			if (!fs.existsSync(file)) continue;
			const parsed = YAML.parse(fs.readFileSync(file, "utf-8"));
			if (typeof parsed !== "object" || parsed === null) continue;
			const tui = (parsed as { tui?: unknown }).tui;
			if (typeof tui === "object" && tui !== null) {
				const found = normalizeLocale((tui as { language?: unknown }).language);
				if (found !== undefined) return found;
			}
			const flat = normalizeLocale((parsed as { language?: unknown }).language);
			if (flat !== undefined) return flat;
		} catch (error) {
			logger.debug("i18n: could not read the configured language", { file, error: String(error) });
		}
	}
	return undefined;
}

function processLocale(): UiLocale | undefined {
	const fromEnv = normalizeLocale(process.env.OMP_LANG);
	if (fromEnv !== undefined) return fromEnv;
	const system = process.env.LC_ALL ?? process.env.LC_MESSAGES ?? process.env.LANG;
	return system?.toLowerCase().startsWith("zh") ? "zh-CN" : undefined;
}

/**
 * Installs the translator for this process. Safe to call before settings load
 * (it reads the config file directly) and again after a settings change.
 */
export function installI18n(): UiLocale {
	setLocale(processLocale() ?? configuredLocale() ?? "en");
	return locale;
}
