/**
 * Time-range metadata shared by every page: labels, the server's bucket size
 * for the range (mirrors `getTimeRangeConfig` in `aggregator.ts`), tick
 * formatting, and the contiguous bucket axis charts plot against.
 */

import type { TimeRange } from "../types";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

export interface RangeMeta {
	/** Short selector label ("24h"). */
	label: string;
	/** Prose label for subtitles ("the last 24 hours"). */
	windowLabel: string;
	/** Span covered by the range; `null` for all time. */
	spanMs: number | null;
	/** Bucket size of the server's primary time series for this range. */
	bucketMs: number;
}

const RANGE_META: Record<TimeRange, RangeMeta> = {
	"1h": { label: "1 小时", windowLabel: "过去 1 小时", spanMs: HOUR_MS, bucketMs: 5 * MINUTE_MS },
	"24h": { label: "24 小时", windowLabel: "过去 24 小时", spanMs: DAY_MS, bucketMs: HOUR_MS },
	"2d": { label: "2 天", windowLabel: "过去 2 天", spanMs: 2 * DAY_MS, bucketMs: HOUR_MS },
	"3d": { label: "3 天", windowLabel: "过去 3 天", spanMs: 3 * DAY_MS, bucketMs: HOUR_MS },
	"7d": { label: "7 天", windowLabel: "过去 7 天", spanMs: 7 * DAY_MS, bucketMs: DAY_MS },
	"30d": { label: "30 天", windowLabel: "过去 30 天", spanMs: 30 * DAY_MS, bucketMs: DAY_MS },
	"90d": { label: "90 天", windowLabel: "过去 90 天", spanMs: 90 * DAY_MS, bucketMs: DAY_MS },
	all: { label: "全部", windowLabel: "全部时间", spanMs: null, bucketMs: DAY_MS },
};

const MAX_BUCKETS = 1500;

/** Ranges in selector order. */
export const TIME_RANGES: readonly TimeRange[] = ["1h", "24h", "2d", "3d", "7d", "30d", "90d", "all"];

export function rangeMeta(range: TimeRange): RangeMeta {
	return RANGE_META[range];
}

/** Tick/tooltip label for a bucket start, precise enough for the bucket size. */
export function formatBucket(timestamp: number, bucketMs: number): string {
	const date = new Date(timestamp);
	const pad = (value: number) => String(value).padStart(2, "0");
	const day = `${date.getMonth() + 1}月${date.getDate()}日`;
	const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
	if (bucketMs < DAY_MS) return bucketMs < HOUR_MS ? time : `${day} ${time}`;
	return day;
}

/** Compact axis tick for a bucket start. */
export function formatTick(timestamp: number, bucketMs: number): string {
	const date = new Date(timestamp);
	if (bucketMs < DAY_MS) return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`;
	return `${date.getMonth() + 1}/${date.getDate()}`;
}

/**
 * Contiguous, ascending bucket starts covering `range`, aligned like the
 * server's series buckets: day buckets start at local midnight (a DST day is
 * 23 or 25 hours long), shorter buckets at `(timestamp / bucketMs) * bucketMs`.
 * For all time the axis starts at the earliest data point, so gaps between
 * sessions still render as zeros; it is capped at {@link MAX_BUCKETS} so a
 * stray epoch-zero timestamp cannot explode the axis into decades of empty days.
 */
export function bucketAxis(
	range: TimeRange,
	dataTimestamps: Iterable<number>,
	bucketMs = RANGE_META[range].bucketMs,
	now = Date.now(),
): number[] {
	const daily = bucketMs === DAY_MS;
	const align = (ts: number) => (daily ? new Date(ts).setHours(0, 0, 0, 0) : Math.floor(ts / bucketMs) * bucketMs);
	const last = align(now);
	const span = RANGE_META[range].spanMs;
	let first: number;
	if (span !== null) {
		first = align(now - span);
	} else {
		first = last;
		for (const ts of dataTimestamps) if (ts < first) first = ts;
		first = align(first);
	}
	first = Math.max(first, align(last - (MAX_BUCKETS - 1) * bucketMs));
	const buckets: number[] = [];
	for (let t = first; t <= last;) {
		buckets.push(t);
		if (daily) {
			const next = new Date(t);
			next.setDate(next.getDate() + 1);
			// Re-align: on a day whose midnight DST skips, `t` is 01:00 and would carry forward.
			t = next.setHours(0, 0, 0, 0);
		} else {
			t += bucketMs;
		}
	}
	return buckets;
}
