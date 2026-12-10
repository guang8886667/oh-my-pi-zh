import type { MessageStats } from "../types";

/**
 * Every number on the dashboard uses one fixed locale. Labels, percents
 * (`toFixed`) and durations stay stable regardless of the browser locale, so
 * a Chinese date never sits beside a Turkish decimal separator.
 */
const NUMBER_LOCALE = "en-US";

export function formatInteger(value: number): string {
	return value.toLocaleString(NUMBER_LOCALE);
}

export function formatCompact(value: number): string {
	return value.toLocaleString(NUMBER_LOCALE, { notation: "compact" });
}

export function formatCost(value: number, digits?: number): string {
	if (value === 0) return "$0";
	const fractionDigits = digits !== undefined ? digits : value > 0 && value < 0.01 ? 4 : 2;
	return `$${value.toLocaleString(NUMBER_LOCALE, {
		minimumFractionDigits: fractionDigits,
		maximumFractionDigits: fractionDigits,
	})}`;
}

/** Format an API-equivalent estimate, using N/A when all usage is unpriced. */
export function formatEstimatedCost(value: number, unpricedRequests: number, digits?: number): string {
	return value === 0 && unpricedRequests > 0 ? "不适用" : formatCost(value, digits);
}

/** Server-reported AI credits from nano-AIU (1 AIU = 1 credit); null (no request reported any) reads as a dash, not 0. */
export function formatAiCredits(nano: number | null | undefined): string {
	if (nano === null || nano === undefined) return "—";
	return (nano / 1e9).toLocaleString(NUMBER_LOCALE, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * Whether one request's zero cost means unknown spend rather than free usage.
 * Mirrors the server's `unpricedRequestSql`: `xai-oauth` is billed through a
 * subscription, and `costUnpriced` marks a row the ingest path could not price
 * (a scheduled card with no recoverable request timestamp).
 */
export function isUnpricedMessage(message: Pick<MessageStats, "provider" | "usage" | "costUnpriced">): boolean {
	return (
		message.usage.totalTokens > 0 &&
		message.usage.cost.total === 0 &&
		(message.provider === "xai-oauth" || message.costUnpriced === true)
	);
}

/** Format one request's cost, distinguishing unpriced usage from free usage. */
export function formatMessageCost(
	message: Pick<MessageStats, "provider" | "usage" | "costUnpriced">,
	digits?: number,
): string {
	return formatEstimatedCost(message.usage.cost.total, isUnpricedMessage(message) ? 1 : 0, digits);
}

export function formatPercent(value: number, digits = 1): string {
	return `${(value * 100).toFixed(digits)}%`;
}

/** Show small nonzero failure rates without rounding them to zero. */
export function formatErrorRate(value: number): string {
	const percent = value * 100;
	if (percent > 0 && percent < 0.005) return "<0.01%";
	return formatPercent(value, percent > 0 && percent < 0.1 ? 2 : 1);
}

export function formatDurationMs(value: number | null, digits?: number): string {
	if (value === null) return "-";
	const sec = value / 1000;
	const d = digits !== undefined ? digits : sec < 1 ? 2 : 1;
	return `${sec.toFixed(d)}s`;
}

/** Wall-clock length: seconds below a minute, then `17m 41s` / `2h 05m`. */
export function formatElapsed(ms: number): string {
	if (ms < 60_000) return formatDurationMs(ms);
	const totalMin = Math.floor(ms / 60_000);
	if (totalMin < 60) return `${totalMin} 分 ${String(Math.floor((ms % 60_000) / 1000)).padStart(2, "0")} 秒`;
	return `${Math.floor(totalMin / 60)} 小时 ${String(totalMin % 60).padStart(2, "0")} 分`;
}

export function formatTokensPerSecond(value: number | null): string {
	if (value === null) return "-";
	return value.toFixed(1);
}

export function formatRelativeTime(timestamp: number): string {
	const diff = Date.now() - timestamp;
	const abs = Math.abs(diff);
	const suffix = diff < 0 ? "后" : "前";
	if (abs < 45_000) return "刚刚";
	const minutes = Math.round(abs / 60_000);
	if (minutes < 60) return `${minutes} 分钟${suffix}`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `${hours} 小时${suffix}`;
	const days = Math.floor(hours / 24);
	if (days < 30) return `${days} 天${suffix}`;
	return formatTimestamp(timestamp);
}

/** Absolute local date and time to the second ("9月28日 14:03:22"). */
export function formatTimestamp(timestamp: number): string {
	const date = new Date(timestamp);
	const pad = (value: number) => String(value).padStart(2, "0");
	return `${date.getMonth() + 1}月${date.getDate()}日 ${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

/** Project folder as stored by ingest (`/work-pi/`), without the slashes. */
export function formatFolder(folder: string): string {
	return folder.replace(/^\/+|\/+$/g, "") || "（根目录）";
}

const STOP_REASON_ZH: Record<string, string> = {
	stop: "正常结束",
	endTurn: "结束轮次",
	end_turn: "结束轮次",
	toolUse: "工具调用",
	tool_use: "工具调用",
	length: "达到长度上限",
	max_tokens: "达到长度上限",
	aborted: "已中止",
	error: "错误",
};

/** Human-readable stop reason; unknown protocol values are shown as-is. */
export function formatStopReason(reason: string | null | undefined): string {
	if (!reason) return "–";
	return STOP_REASON_ZH[reason] ?? reason;
}

export function formatBytes(value: number): string {
	if (value >= 1e9) return `${(value / 1e9).toFixed(1)} GB`;
	if (value >= 1e6) return `${(value / 1e6).toFixed(1)} MB`;
	if (value >= 1e3) return `${(value / 1e3).toFixed(1)} KB`;
	return `${value} B`;
}
