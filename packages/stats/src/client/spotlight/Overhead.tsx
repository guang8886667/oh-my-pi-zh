import { TriangleAlert } from "lucide-react";
import { Fragment } from "react";
import { formatCost, formatDurationMs, formatInteger } from "../data/formatters";
import type { SpotlightDashboardStats, SpotlightFailureCause, SpotlightOverhead } from "../types";
import { Badge, Card, type Column, errorRateTone, Table } from "../ui";
import { formatShare } from "./meta";

/** p50 with p90 beside it, dim. */
function Percentiles({ p50, p90 }: { p50: number | null; p90: number | null }) {
	if (p50 === null) return <span className="dim">–</span>;
	return (
		<span className="num">
			{formatDurationMs(p50)}
			<span className="dim"> / {formatDurationMs(p90)}</span>
		</span>
	);
}

/** Causes whose code words don't read well; the rest show their code with spaces. */
const CAUSE_LABELS: Record<string, string> = { no_credential: "未登录", transport: "网络" };

/** A failure cause as the card names it: `http_502` reads "HTTP 502", any other code its words. */
function causeLabel(cause: string): string {
	const http = /^http_(\d+)$/.exec(cause);
	if (http) return `HTTP ${http[1]}`;
	return CAUSE_LABELS[cause] ?? cause.replaceAll("_", " ");
}

/** Each cause with its share of the results that called Spotlight; its result count on hover. */
function FailureCauses({ causes }: { causes: readonly SpotlightFailureCause[] }) {
	if (causes.length === 0) return <span className="dim">–</span>;
	return (
		<span>
			{causes.map(({ cause, results, share }, i) => (
				<Fragment key={cause}>
					{i > 0 && <span className="dim"> · </span>}
					<span className="spot-nowrap" title={`${formatInteger(results)} 条结果`}>
						{causeLabel(cause)} <span className="num">{formatShare(share)}</span>
					</span>
				</Fragment>
			))}
		</span>
	);
}

const COLUMNS: Column<SpotlightOverhead>[] = [
	{
		key: "failures",
		header: "Spotlight 失败",
		align: "right",
		sort: row => row.failureRate ?? -1,
		title: "调用 Spotlight 失败或超时的结果占所有调用它的结果的比例：这些结果由无评分兜底规则裁剪",
		render: row =>
			row.failureRate === null ? (
				<span className="dim">–</span>
			) : (
				<Badge tone={errorRateTone(row.failureRate)} mono>
					{formatShare(row.failureRate)}
				</Badge>
			),
	},
	{
		key: "causes",
		header: "失败原因",
		align: "right",
		sort: row => row.failureCauses[0]?.share ?? -1,
		wrap: true,
		title: "调用失败的原因，占调用 Spotlight 结果的比例。若一条结果的调用以两种方式失败，会在两项中都计入；未记录原因的结果早于 pi 记录原因的时间",
		render: row => <FailureCauses causes={row.failureCauses} />,
	},
	{
		key: "failedWait",
		header: "失败等待",
		align: "right",
		sort: row => row.failedWaitMs,
		title: "工具调用在失败或超时的 Spotlight 调用上花费的挂钟时间",
		render: row =>
			row.failedWaitMs > 0 ? (
				<span className="num">{formatDurationMs(row.failedWaitMs)}</span>
			) : (
				<span className="dim">–</span>
			),
	},
	{
		key: "results",
		header: "结果",
		align: "right",
		sort: row => row.results,
		title: "Spotlight 评估过的结果，含留出结果",
		render: row => <span className="num">{formatInteger(row.results)}</span>,
	},
	{
		key: "shape",
		header: "整形 p50 / p90",
		align: "right",
		sort: row => row.shapeMsP50 ?? -1,
		title: "工具调用因整形增加的挂钟时间",
		render: row => <Percentiles p50={row.shapeMsP50} p90={row.shapeMsP90} />,
	},
	{
		key: "spotlight",
		header: "Spotlight p50 / p90",
		align: "right",
		sort: row => row.spotlightMsP50 ?? -1,
		title: "Spotlight 自身请求耗时，统计所有调用均成功的结果",
		render: row => <Percentiles p50={row.spotlightMsP50} p90={row.spotlightMsP90} />,
	},
	{
		key: "usd",
		header: "Spotlight 费用",
		align: "right",
		sort: row => row.spotlightUsd,
		render: row => <span className="num">{formatCost(row.spotlightUsd)}</span>,
	},
];

/**
 * Failed Spotlight calls mean the cut came from the no-score fallback, not Spotlight's scorer: every comparison then
 * partly measures the fallback. Called out above the table once the failure rate reaches the warning rate.
 */
function FailureCallout({ overhead }: { overhead: SpotlightOverhead }) {
	const rate = overhead.failureRate;
	if (rate === null) return null;
	const tone = errorRateTone(rate);
	if (tone === "ok") return null;
	const waitedMs = overhead.failedWaitMs;
	const unsigned = overhead.failureCauses.find(c => c.cause === "no_credential");
	return (
		<div className="spot-callout" data-tone={tone} role="note">
			<TriangleAlert size={16} aria-hidden="true" />
			<div>
				<div className="spot-callout-head">
					调用 Spotlight 的结果中有 <span className="num">{formatShare(rate)}</span> 失败
				</div>
				<p className="spot-callout-copy">
					调用失败或超时会把裁剪交给无评分兜底规则，因此这些结果衡量的是兜底而不是 Spotlight 评分器。
					阅读本页任何对比时请考虑这一比例。
					{waitedMs > 0 && (
						<>
							{" "}
							工具调用在这些失败上等待了 <span className="num">{formatDurationMs(waitedMs)}</span>。
						</>
					)}
					{unsigned && (
						<>
							{" "}
							<span className="num">{formatShare(unsigned.share)}</span> 未登录 Stencil：运行{" "}
							<code>/login</code> 并选择 Stencil，或设置 <code>STENCIL_API_KEY</code>，即可恢复排序。
						</>
					)}
				</p>
			</div>
		</div>
	);
}

/** What shaping costs in latency, reliability and Spotlight's bill. */
export function Overhead({ stats, stale }: { stats: SpotlightDashboardStats; stale: boolean }) {
	const { overhead } = stats;
	const rows = overhead.results > 0 ? [overhead] : [];
	return (
		<Card
			index={3}
			title="开销"
			description="整形的成本：Spotlight 失败、额外延迟与其账单"
			flush
			stale={stale}
			footer="所有被评估的结果都计入，含留出结果：它们也被整形，只是未展示。"
		>
			{overhead.results > 0 && <FailureCallout overhead={overhead} />}
			<Table
				rows={rows}
				rowKey={() => "overhead"}
				columns={COLUMNS}
				dense
				empty={<div className="empty">该时间范围内没有已评估的结果。</div>}
			/>
		</Card>
	);
}
