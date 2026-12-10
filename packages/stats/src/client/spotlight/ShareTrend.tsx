import { useMemo } from "react";
import { type ChartSeries, Legend, type SlotMarker, TimeChart } from "../charts";
import { formatPercent } from "../data/formatters";
import { bucketAxis, formatBucket, rangeMeta } from "../data/range";
import { densify } from "../data/series";
import type { SpotlightDashboardStats, SpotlightSharePoint, TimeRange } from "../types";
import { Card } from "../ui";
import { bucketNoun, formatShare } from "./meta";

/** Trailing buckets in each rolling share. */
const ROLLING_WINDOW = 7;

type ShareGroup = SpotlightSharePoint["group"];

const GROUPS: readonly { group: ShareGroup; label: string; color: string }[] = [
	{ group: "shaped", label: "已整形会话", color: "var(--spot-shaped)" },
	{ group: "outside", label: "实验之外", color: "var(--spot-outside)" },
];

export interface ShareTrendProps {
	stats: SpotlightDashboardStats;
	range: TimeRange;
	stale: boolean;
}

/** Share of context that is tool output, per session group, raw per bucket and as a rolling ratio. */
export function ShareTrend({ stats, range, stale }: ShareTrendProps) {
	const meta = rangeMeta(range);
	const chart = useMemo(() => {
		const buckets = bucketAxis(
			range,
			stats.share.map(p => p.timestamp),
			meta.bucketMs,
		);
		const series: ChartSeries[] = [];
		const legend: { key: string; label: string; color: string; value?: string }[] = [];
		for (const { group, label, color } of GROUPS) {
			const points = stats.share.filter(p => p.group === group);
			const tool = densify(points, buckets, p => p.toolTokens);
			const ctx = densify(points, buckets, p => p.contextTokens);
			let toolSum = 0;
			let ctxSum = 0;
			const rolling = buckets.map((_, i) => {
				let t = 0;
				let c = 0;
				for (let j = Math.max(0, i - ROLLING_WINDOW + 1); j <= i; j++) {
					t += tool[j];
					c += ctx[j];
				}
				toolSum += tool[i];
				ctxSum += ctx[i];
				return c > 0 ? t / c : null;
			});
			if (ctxSum === 0) continue;
			series.push(
				{
					key: `${group}:raw`,
					label: `${label} · 分桶`,
					color,
					kind: "dots",
					values: buckets.map((_, i) => (ctx[i] > 0 ? tool[i] / ctx[i] : null)),
				},
				{ key: `${group}:avg`, label: `${label} · 滚动`, color, kind: "line", values: rolling },
			);
			legend.push({ key: group, label, color, value: formatShare(toolSum / ctxSum) });
		}
		const markers: SlotMarker[] = [];
		if (stats.experimentStart !== null) {
			const start = Math.floor(stats.experimentStart / meta.bucketMs) * meta.bucketMs;
			const index = buckets.indexOf(start);
			if (index >= 0) markers.push({ index, label: "实验开始" });
		}
		return { buckets, series, legend, markers };
	}, [stats.share, stats.experimentStart, range, meta.bucketMs]);

	return (
		<Card
			index={4}
			title="工具输出占上下文比例"
			description={
				stats.experimentStart !== null && chart.markers.length === 0
					? `自 ${formatBucket(stats.experimentStart, 86_400_000)} 起，已整形会话应携带更少的工具输出`
					: "已整形会话应比历史其余部分携带更少的工具输出"
			}
			actions={<Legend items={chart.legend} />}
			stale={stale}
			footer={`工具令牌按结果字符 ÷ 4；上下文另含助手输出、你的提示（字符 ÷ 4）以及每个会话的第一条提示。圆点为单个分桶（一个${bucketNoun(meta.bucketMs)}）；线条为最近 ${ROLLING_WINDOW} 个分桶的求和比值。`}
		>
			<TimeChart
				buckets={chart.buckets}
				bucketMs={meta.bucketMs}
				series={chart.series}
				markers={chart.markers}
				stacked={false}
				height={260}
				format={v => formatPercent(v, 0)}
				formatTooltip={v => formatPercent(v)}
				showTotal={false}
				emptyLabel="该时间范围内没有工具调用"
			/>
		</Card>
	);
}
