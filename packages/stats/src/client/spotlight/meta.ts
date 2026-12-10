/**
 * Spotlight vocabulary shared by the page's sections: recovery-kind and
 * tool labels, their colors (CSS variables from `spotlight.css`, so both
 * themes resolve them) and signed number formatting.
 */

import {
	Archive,
	Bot,
	Braces,
	CloudDownload,
	Ellipsis,
	FilePenLine,
	FilePlus,
	FileSearch,
	FileText,
	FolderSearch,
	Globe,
	Hourglass,
	ListTodo,
	type LucideIcon,
	Network,
	Repeat2,
	ScanSearch,
	SquareTerminal,
	TextSearch,
	Wrench,
} from "lucide-react";
import { formatCompact, formatCost } from "../data/formatters";
import type {
	SpotlightCutGroup,
	SpotlightDashboardStats,
	SpotlightEstimate,
	SpotlightGapBin,
	SpotlightRecoveryKind,
	SpotlightSizeBin,
	SpotlightTool,
} from "../types";

export const RECOVERY_KINDS: readonly SpotlightRecoveryKind[] = ["artifact", "reread", "rerun"];

export interface RecoveryKindMeta {
	label: string;
	/** Plural, for waterfall steps and totals. */
	plural: string;
	icon: LucideIcon;
	color: string;
	/** One-line rule, for tooltips. */
	rule: string;
}

export const RECOVERY_KIND: Record<SpotlightRecoveryKind, RecoveryKindMeta> = {
	artifact: {
		label: "产物深挖",
		plural: "产物深挖",
		icon: Archive,
		color: "var(--spot-artifact)",
		rule: "后续调用读取或搜索了被裁剪结果中提到的产物",
	},
	reread: {
		label: "重新读取",
		plural: "重新读取",
		icon: FileSearch,
		color: "var(--spot-reread)",
		rule: "后续读取了同一文件中被隐藏的行，或再次读取了整个文件",
	},
	rerun: {
		label: "重新运行",
		plural: "重新运行",
		icon: Repeat2,
		color: "var(--spot-rerun)",
		rule: "12 次调用内再次调用同一工具：bash 命令相同、仅增加管道或重定向，或共享 ≥ 60% 令牌；其他工具共享 ≥ 60% 参数令牌",
	},
};

/** The range's evaluated tools, the largest saving first (the order of `gross.byTool`). */
export function toolsBySaving(stats: SpotlightDashboardStats): SpotlightTool[] {
	return stats.gross.byTool.map(row => row.tool);
}

/** Tools a card lists by name before the rest fold into `other` (or behind a "more tools" toggle). */
export const TOP_TOOLS = 6;

/** The folded rest's label where tools are rows or columns. */
export const OTHER_TOOLS = "其他";

/**
 * Split tools (ordered) into the first `limit` a card lists and the rest it folds; a lone leftover is listed
 * instead.
 */
export function foldTools<T>(items: readonly T[], limit = TOP_TOOLS): { listed: readonly T[]; rest: readonly T[] } {
	if (items.length <= limit + 1) return { listed: items, rest: [] };
	return { listed: items.slice(0, limit), rest: items.slice(limit) };
}

export interface CutGroupMeta {
	label: string;
	color: string;
	/** Its mark in dot-whisker charts. */
	shape: "dot" | "ring" | "diamond" | "square";
	/** One-line definition, for tooltips and legends. */
	rule: string;
}

/**
 * The fetch-back comparison's groups. The cut is vivid; the score-free cut
 * (the same shaping without Spotlight's scores) takes its own hue; the two
 * baselines are neutral inks, the held-out one (the true counterfactual) the
 * stronger.
 */
export const CUT_GROUP: Record<SpotlightCutGroup, CutGroupMeta> = {
	applied: {
		label: "已裁剪",
		color: "var(--spot-applied)",
		shape: "dot",
		rule: "Spotlight 为该结果评分，整形将其裁剪，模型看到的是裁剪后的内容",
	},
	scoreFree: {
		label: "无评分",
		color: "var(--spot-score-free)",
		shape: "square",
		rule: "随机跳过 Spotlight：由无评分兜底规则裁剪，模型看到的是裁剪后的内容",
	},
	holdout: {
		label: "留出",
		color: "var(--spot-holdout)",
		shape: "ring",
		rule: "本会被 Spotlight 裁剪，但被随机留出，模型看到了完整内容",
	},
	reference: {
		label: "未更改",
		color: "var(--spot-reference)",
		shape: "diamond",
		rule: "整形未改动结果，并按裁剪前的尺寸分布重新加权",
	},
	gated: {
		label: "受门控",
		color: "var(--spot-gated)",
		shape: "ring",
		rule: "旧版 pi 编辑门控（已移除）保留完整的读取：模型看到未裁剪内容",
	},
};

export const CUT_GROUPS: readonly SpotlightCutGroup[] = ["applied", "scoreFree", "holdout", "gated", "reference"];

export const SIZE_BINS: readonly SpotlightSizeBin[] = ["<250", "250–1k", "1k–4k", "≥4k"];

export const GAP_BINS: readonly SpotlightGapBin[] = ["1", "2", "3", "4–6", "7–12"];

const TOOL_ICON: Readonly<Record<string, LucideIcon>> = {
	read: FileText,
	bash: SquareTerminal,
	eval: Braces,
	grep: TextSearch,
	find: ScanSearch,
	glob: FolderSearch,
	edit: FilePenLine,
	write: FilePlus,
	web_search: Globe,
	task: Bot,
	todo: ListTodo,
	wait: Hourglass,
	fetch: CloudDownload,
	lsp: Network,
	[OTHER_TOOLS]: Ellipsis,
};

/** A tool's icon; tools without one of their own (MCP and extension tools) get a generic wrench. */
export function toolIcon(tool: SpotlightTool): LucideIcon {
	return Object.hasOwn(TOOL_ICON, tool) ? TOOL_ICON[tool] : Wrench;
}

/** What one time bucket of the range is called in prose ("hour", "day"). */
export function bucketNoun(bucketMs: number): string {
	if (bucketMs >= 86_400_000) return "天";
	if (bucketMs >= 3_600_000) return "小时";
	return `${Math.round(bucketMs / 60_000)} 分钟`;
}

/** Compact token count with a real minus sign. */
export function formatSignedCompact(value: number): string {
	return value < 0 ? `−${formatCompact(-value)}` : formatCompact(value);
}

/** Dollar amount with a real minus sign (`formatCost` alone prints `$-0.12`). */
export function formatSignedCost(value: number): string {
	return value < 0 ? `−${formatCost(-value)}` : formatCost(value);
}

/** An estimate's 90% interval as `lo–hi`, empty when it has none. */
export function formatInterval(estimate: SpotlightEstimate, format: (value: number) => string): string {
	return estimate.lo === null || estimate.hi === null ? "" : `${format(estimate.lo)}–${format(estimate.hi)}`;
}

/** Share as a whole or one-decimal percentage, `–` when undefined. */
export function formatShare(value: number | null): string {
	if (value === null || !Number.isFinite(value)) return "–";
	if (value === 0) return "0%";
	const pct = Math.abs(value * 100);
	return `${value < 0 ? "−" : ""}${pct >= 10 ? pct.toFixed(0) : pct.toFixed(1)}%`;
}
