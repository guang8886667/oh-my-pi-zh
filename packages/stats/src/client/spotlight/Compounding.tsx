import { format } from "@oh-my-pi/pi-utils/dates";
import { useMemo, useState } from "react";
import { getSpotlightSessionContext } from "../api";
import { Chart, type ChartSeries, Legend, type SlotMarker } from "../charts";
import { formatCompact, formatFolder, formatInteger } from "../data/formatters";
import { useQuery } from "../data/query";
import type { SpotlightDashboardStats, SpotlightSessionContext, SpotlightSessionSummary } from "../types";
import { Badge, Card, ChartSkeleton, EmptyState, ErrorState } from "../ui";
import { formatShare, formatSignedCompact, formatSignedCost } from "./meta";

export interface CompoundingProps {
	stats: SpotlightDashboardStats;
	active: boolean;
	stale: boolean;
}

/**
 * Title, else a subagent's file name (`Consumers.jsonl`), else the project
 * folder. Subagent and advisor sessions are indented under an arrow and tagged,
 * since they sit in the newest-first list beside the session that spawned them.
 */
function sessionLabel(session: SpotlightSessionSummary): string {
	const main = session.agentType === "main";
	const base = (session.sessionFile.split("/").pop() ?? "").replace(/\.jsonl$/, "");
	const name = session.title?.trim() || (main ? formatFolder(session.folder) : base);
	const head = main ? name : `↳ ${name} (${session.agentType})`;
	return `${head} · 节省 ${formatCompact(session.savedTokens)}`;
}

/** A cut keeps paying: every later request would have re-read it. One session's context with and without shaping. */
export function Compounding({ stats, active, stale }: CompoundingProps) {
	const { compounding } = stats;
	const [picked, setPicked] = useState<string | null>(null);
	const sessions = stats.sessionList;
	// Default: the newest session that saved anything (the list is newest first).
	const fallback = sessions.find(s => s.savedTokens > 0) ?? sessions[0];
	const file = picked !== null && sessions.some(s => s.sessionFile === picked) ? picked : fallback?.sessionFile;

	const context = useQuery(
		["spotlight-session", file ?? null],
		({ signal }) => getSpotlightSessionContext(file ?? "", signal),
		{ enabled: active && file !== undefined },
	);
	const avoided = compounding.avoidedTokens - compounding.recoveredCarriedTokens;
	// Saving-weighted mean of the requests each cut stayed out of.
	const carry = stats.gross.savedTokens > 0 ? compounding.avoidedTokens / stats.gross.savedTokens : null;
	const points = context.data?.points;
	// The selected session's own share: what its requests would have carried without shaping, and didn't.
	const sessionShare = useMemo(() => {
		if (!points) return null;
		let gap = 0;
		let without = 0;
		for (const p of points) {
			gap += p.withoutTokens - p.contextTokens;
			without += p.withoutTokens;
		}
		return without > 0 ? { share: gap / without, tokens: gap } : null;
	}, [points]);

	return (
		<Card
			index={3}
			title="复利效应"
			description="裁剪不会被重新读取：会话中每次后续请求携带的上下文都更小"
			actions={
				sessions.length > 0 && (
					<select
						className="input spot-session-select"
						aria-label="会话"
						value={file ?? ""}
						onChange={e => setPicked(e.target.value)}
					>
						{sessions.map(s => (
							<option key={s.sessionFile} value={s.sessionFile}>
								{sessionLabel(s)}
							</option>
						))}
					</select>
				)
			}
			stale={stale}
			footer="上下文 = 每次请求的输入 + 缓存读取 + 缓存写入。压缩指上下文低于上一次 60% 的请求，它会终止复利累计。"
		>
			<div className="spot-compounding">
				<div className="spot-compounding-chart">
					{file === undefined ? (
						<EmptyState title="该时间范围内没有实验会话" />
					) : context.data === null ? (
						context.error ? (
							<ErrorState error={context.error} onRetry={context.refetch} />
						) : (
							<ChartSkeleton height={280} />
						)
					) : (
						<ContextChart context={context.data} stale={context.stale} />
					)}
				</div>
				<aside className="spot-compounding-side">
					<div className="spot-eyebrow">本会话避免的上下文</div>
					<div className="spot-side-value">{formatShare(sessionShare?.share ?? null)}</div>
					{points !== undefined && (
						<p className="spot-side-copy">
							{sessionShare === null
								? "本会话没有记录的请求。"
								: `占其请求在未使用 Spotlight 时会携带内容的 ${formatSignedCompact(sessionShare.tokens)} 个提示令牌（已扣除回取）。`}
						</p>
					)}
					{context.data && <SessionFacts session={context.data.session} />}
					<p className="spot-side-range">
						<span className="spot-side-range-value">{formatShare(compounding.avoidedShare)}</span>
						：在所有展示的会话中，裁剪让 {formatCompact(Math.max(0, avoided))} 个令牌没有进入后续请求
						{carry !== null && <>，每个节省的令牌平均被重发 {carry.toFixed(1)} 次</>}。
					</p>
				</aside>
			</div>
		</Card>
	);
}

function SessionFacts({ session }: { session: SpotlightSessionSummary }) {
	return (
		<dl className="spot-facts">
			<div>
				<dt>代理</dt>
				<dd className="row">
					<Badge>{session.agentType}</Badge>
				</dd>
			</div>
			<div>
				<dt>请求</dt>
				<dd className="num">{formatInteger(session.requests)}</dd>
			</div>
			<div>
				<dt>节省</dt>
				<dd className="num">{formatSignedCompact(session.savedTokens)}</dd>
			</div>
			<div>
				<dt>净额 $</dt>
				<dd className="num">{formatSignedCost(session.netUsd)}</dd>
			</div>
		</dl>
	);
}

const CONTEXT_LEGEND = [
	{ key: "actual", label: "上下文", color: "var(--spot-gross)" },
	{ key: "ghost", label: "未使用 Spotlight", color: "var(--spot-ghost)" },
	{ key: "compaction", label: "压缩", color: "var(--line-4)" },
];

/** One session's context per request. The x axis is the request number (several can share a minute); the tooltip carries the time. */
function ContextChart({ context, stale }: { context: SpotlightSessionContext; stale: boolean }) {
	const { points } = context;
	const chart = useMemo(() => {
		const series: ChartSeries[] = [
			{
				key: "actual",
				label: "上下文",
				color: "var(--spot-gross)",
				kind: "area",
				values: points.map(p => p.contextTokens),
			},
			{
				key: "ghost",
				label: "已避免",
				color: "var(--spot-ghost)",
				kind: "area",
				pattern: "hatch",
				dashed: true,
				values: points.map(p => Math.max(0, p.withoutTokens - p.contextTokens)),
			},
		];
		const markers: SlotMarker[] = [];
		points.forEach((p, i) => {
			if (p.compacted) markers.push({ index: i });
		});
		return { series, markers };
	}, [points]);

	if (points.length === 0) {
		return <EmptyState title="本会话没有记录的请求" />;
	}
	return (
		<div className="spot-context" data-stale={stale}>
			<Legend items={CONTEXT_LEGEND} />
			<Chart
				slots={points.length}
				series={chart.series}
				markers={chart.markers}
				height={280}
				tickLabel={i => `#${i + 1}`}
				tooltipTitle={i => `请求 ${i + 1} · ${format(new Date(points[i].timestamp), "M月d日 HH:mm:ss")}`}
				formatTooltip={formatInteger}
				showTotal={false}
				tooltipExtra={i => {
					const p = points[i];
					return (
						<div className="spot-tooltip-extra">
							<div className="chart-tooltip-row chart-tooltip-total">
								<span className="chart-tooltip-label">未使用 Spotlight</span>
								<span className="chart-tooltip-value">{formatInteger(p.withoutTokens)}</span>
							</div>
							{p.saved > 0 && (
								<div className="chart-tooltip-row">
									<span className="chart-tooltip-label">距上次请求的裁剪</span>
									<span className="chart-tooltip-value">{formatInteger(p.saved)}</span>
								</div>
							)}
							{p.recovered > 0 && (
								<div className="chart-tooltip-row">
									<span className="chart-tooltip-label">回取</span>
									<span className="chart-tooltip-value">{formatInteger(p.recovered)}</span>
								</div>
							)}
							{p.compacted && <div className="chart-tooltip-row dim">此请求前发生压缩</div>}
						</div>
					);
				}}
			/>
		</div>
	);
}
