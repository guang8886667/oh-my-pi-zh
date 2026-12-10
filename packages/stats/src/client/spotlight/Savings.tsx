import { useMemo, useState } from "react";
import { type ChartSeries, Legend, TimeChart, Waterfall, type WaterfallStep } from "../charts";
import { formatCompact, formatCost, formatInteger } from "../data/formatters";
import { bucketAxis, rangeMeta } from "../data/range";
import { densify } from "../data/series";
import type { SpotlightAdjustedTool, SpotlightDashboardStats, SpotlightToolRow, TimeRange } from "../types";
import { Card, Segmented } from "../ui";
import {
	bucketNoun,
	formatInterval,
	formatShare,
	formatSignedCompact,
	formatSignedCost,
	foldTools,
	OTHER_TOOLS,
	RECOVERY_KIND,
	RECOVERY_KINDS,
	toolIcon,
} from "./meta";

type Unit = "tokens" | "usd";

const UNIT_OPTIONS = [
	{ value: "tokens", label: "令牌" },
	{ value: "usd", label: "$" },
] as const;

function UnitToggle({ value, onChange }: { value: Unit; onChange: (unit: Unit) => void }) {
	return <Segmented size="sm" aria-label="单位" options={UNIT_OPTIONS} value={value} onChange={onChange} />;
}

export interface SavingsProps {
	stats: SpotlightDashboardStats;
	range: TimeRange;
	stale: boolean;
}

/** Cumulative gross vs net per bucket, with what recoveries took back hanging below zero. */
export function SavingsOverTime({ stats, range, stale }: SavingsProps) {
	const [unit, setUnit] = useState<Unit>("tokens");
	const meta = rangeMeta(range);

	const chart = useMemo(() => {
		const buckets = bucketAxis(
			range,
			stats.series.map(b => b.timestamp),
			meta.bucketMs,
		);
		const usd = unit === "usd";
		const saved = densify(stats.series, buckets, b => (usd ? b.savedUsd : b.savedTokens));
		const net = densify(stats.series, buckets, b => (usd ? b.netUsd : b.netTokens));
		let grossRun = 0;
		let netRun = 0;
		const series: ChartSeries[] = [
			{
				key: "gross",
				label: "毛节省（累计）",
				color: "var(--spot-gross)",
				kind: "area",
				values: saved.map(v => (grossRun += v)),
			},
			{
				key: "clawback",
				label: usd ? "回取 + Spotlight 费用" : "回取",
				color: "var(--spot-clawback)",
				kind: "bars",
				values: saved.map((v, i) => net[i] - v),
			},
			{
				key: "net",
				label: "扣除全部回取后的净额（累计）",
				color: "var(--spot-net)",
				kind: "line",
				values: net.map(v => (netRun += v)),
			},
		];
		return { buckets, series };
	}, [stats.series, range, meta.bucketMs, unit]);

	const format = unit === "usd" ? formatSignedCost : formatSignedCompact;
	return (
		<Card
			index={1}
			title="节省趋势"
			description={`按${bucketNoun(meta.bucketMs)}统计累计毛节省与净额；回取部分挂在零线以下`}
			actions={<UnitToggle value={unit} onChange={setUnit} />}
			stale={stale}
			footer={
				unit === "usd"
					? "美元金额按每次本会携带该令牌的后续请求的缓存读取费率计价（外加一次缓存写入）；回取也按同样方式计价。"
					: "毛节省是裁剪相对 plain 会展示内容所减少的部分；这里的净额会扣除所有回取被隐藏输出的后续调用，包括留出结果显示本来也会回取的部分（顶部摘要会把那部分加回）。各值计入其自身时间戳所在的分桶。"
			}
		>
			<div className="spot-chart-legend">
				<Legend items={chart.series.map(s => ({ key: s.key, label: s.label, color: s.color }))} />
			</div>
			<TimeChart
				buckets={chart.buckets}
				bucketMs={meta.bucketMs}
				series={chart.series}
				stacked={false}
				// Tall enough to sit level with the bridge and per-tool list beside it.
				height={480}
				format={format}
				formatTooltip={
					unit === "usd" ? formatSignedCost : v => (v < 0 ? `−${formatInteger(-v)}` : formatInteger(v))
				}
				showTotal={false}
				emptyLabel="该时间范围内没有已裁剪结果"
			/>
		</Card>
	);
}

/** Bridge from gross to the holdout-adjusted net: every way the saving was undone, and what would have come back anyway. */
export function WhereSavingsWent({ stats, stale }: Omit<SavingsProps, "range">) {
	const [unit, setUnit] = useState<Unit>("tokens");
	const { gross, clawback, compounding, adjusted } = stats;

	const steps = useMemo((): WaterfallStep[] => {
		const usd = unit === "usd";
		const top = usd ? compounding.savedUsd : gross.savedTokens;
		const share = (v: number) => (top > 0 ? formatShare(v / top) : "");
		const kindSteps = RECOVERY_KINDS.map((kind): WaterfallStep => {
			const totals = clawback.byKind[kind];
			const value = usd ? totals.usd : totals.tokens;
			return {
				key: kind,
				label: (
					<>
						<span className="spot-step-swatch" style={{ background: RECOVERY_KIND[kind].color }} />
						{RECOVERY_KIND[kind].plural}
						<span className="dim num">{formatInteger(totals.events)}</span>
					</>
				),
				kind: "delta",
				value: -value,
				color: RECOVERY_KIND[kind].color,
				note: share(value),
				title: RECOVERY_KIND[kind].rule,
			};
		});
		const steps: WaterfallStep[] = [
			{
				key: "gross",
				label: usd ? "毛节省" : "毛节省 vs 原始",
				kind: "total",
				value: top,
				color: "var(--spot-gross)",
				title: usd
					? "按每次后续请求的缓存读取费率计算所避免的上下文，外加一次缓存写入"
					: "对所有被裁剪结果求 Σ(plain − 裁剪后) 令牌；比 plain 展示更多时计为负值",
			},
			...kindSteps,
		];
		if (usd) {
			steps.push(
				{
					key: "turns",
					label: (
						<>
							<span className="spot-step-swatch" style={{ background: "var(--spot-turns)" }} />
							额外轮次
							<span className="dim num">{formatInteger(clawback.turns)}</span>
						</>
					),
					kind: "delta",
					value: -clawback.turnsUsd,
					color: "var(--spot-turns)",
					note: share(clawback.turnsUsd),
					title: "仅发出回取调用、没有其他请求的供应商成本",
				},
				{
					key: "spotlight",
					label: (
						<>
							<span className="spot-step-swatch" style={{ background: "var(--spot-cost)" }} />
							Spotlight 费用
						</>
					),
					kind: "delta",
					value: -compounding.spotlightUsd,
					color: "var(--spot-cost)",
					note: share(compounding.spotlightUsd),
					title: "Spotlight 自身的评分账单",
				},
			);
		}
		// What the net does not charge the cuts: their fetch-backs the holdout baseline explains, plus fetch-backs of
		// results shaping left whole (all of it without holdouts).
		const unadjusted = usd ? compounding.netUsd : clawback.netTokens;
		const adjustedNet = usd ? adjusted.netUsd.value : adjusted.netTokens.value;
		if (adjustedNet !== null) {
			const anyway = adjustedNet - unadjusted;
			steps.push({
				key: "anyway",
				label: (
					<>
						<span className="spot-step-swatch" style={{ background: "var(--spot-anyway)" }} />
						本来也会回取
					</>
				),
				kind: "delta",
				value: anyway,
				color: "var(--spot-anyway)",
				note: share(anyway),
				title: "不应算在裁剪头上的回取：留出结果（完整展示）显示代理本来就会回取的部分（按工具与 plain 是否截断区分），加上整形未改动结果的回取",
			});
		}
		const net = adjustedNet ?? unadjusted;
		steps.push({
			key: "net",
			label: adjustedNet === null ? "净额（尚无留出基线）" : "净额",
			kind: "total",
			value: net,
			color: "var(--spot-net-fill)",
			note: share(net),
		});
		return steps;
	}, [unit, gross, clawback, compounding, adjusted]);

	return (
		<Card
			index={2}
			title="节省去哪里了"
			description="毛节省减去隐藏输出回取的每一种方式"
			actions={<UnitToggle value={unit} onChange={setUnit} />}
			stale={stale}
			footer={
				unit === "usd"
					? "回取按携带上下文计价；额外轮次是只做回取的请求；Spotlight 费用是其评分账单。本来也会回取的部分，是按留出结果无论如何都会回取的令牌比例折算裁剪的回取金额，再加上整形未改动结果的回取金额。"
					: `回取令牌按回取调用的完整结果估算（无精确计数时按字符 ÷ 4）。本来也会回取的部分按工具计算：留出结果被回取的令牌数乘以裁剪数，plain 截断并完整展示的结果单独处理，再加上整形未改动结果的回取令牌；当某侧裁剪的留出结果少于 ${formatInteger(adjusted.minHoldouts)} 条时，该工具全部裁剪都采用合并费率。`
			}
		>
			<Waterfall steps={steps} format={unit === "usd" ? formatCost : formatCompact} />
			<div className="spot-by-tool">
				<div className="section-label">按工具净额（令牌）</div>
				<ToolNetList byTool={gross.byTool} adjusted={adjusted.byTool} />
			</div>
		</Card>
	);
}

/** Tools the net-by-tool list names before folding the rest into `other`. */
const NET_LIST_TOOLS = 3;

/** One row of the net-by-tool list: a tool, or the folded rest summed. */
interface ToolNetRow {
	tool: string;
	totals: SpotlightToolRow;
	excess: number | null;
	title: string | undefined;
}

/**
 * Each tool's gross as a bar, its fetch-back beyond the holdout baseline hatched off the end: what is left solid is the
 * tool's net. The top tools by saving are listed; the rest fold into one `other` row.
 */
function ToolNetList({
	byTool,
	adjusted,
}: {
	byTool: readonly SpotlightToolRow[];
	adjusted: readonly SpotlightAdjustedTool[];
}) {
	const adjustedByTool = new Map(adjusted.map(row => [row.tool, row]));
	// Fewer rows than other cards: the list sits under the waterfall, beside the savings chart it should not outgrow.
	const { listed, rest } = foldTools(byTool, NET_LIST_TOOLS);
	const rows: ToolNetRow[] = listed.map(totals => {
		const row = adjustedByTool.get(totals.tool);
		const excessInterval = row === undefined ? "" : formatInterval(row.excessTokens, formatCompact);
		const baseline = row?.baselinePerCut.value ?? null;
		return {
			tool: totals.tool,
			totals,
			excess: row?.excessTokens.value ?? null,
			title:
				row === undefined
					? undefined
					: [
							`${formatInteger(row.cuts)} 次裁剪回取了 ${formatCompact(row.recoveredTokens)} 个令牌`,
							baseline === null
								? "尚无留出基线"
								: `${formatInteger(row.holdouts)} 条留出结果本来也会各自回取 ${formatCompact(baseline)}，按合并费率计算（当每侧裁剪有足够留出结果后，再按 plain 是否截断分别计价）`,
							excessInterval === "" ? "" : `超出基线：${excessInterval}（90%）`,
						]
							.filter(Boolean)
							.join("\n"),
		};
	});
	if (rest.length > 0) {
		const totals: SpotlightToolRow = {
			tool: OTHER_TOOLS,
			results: 0,
			shaped: 0,
			inTokens: 0,
			plainTokens: 0,
			outTokens: 0,
			savedTokens: 0,
			fullSavedTokens: 0,
		};
		let excess: number | null = null;
		for (const row of rest) {
			totals.results += row.results;
			totals.shaped += row.shaped;
			totals.savedTokens += row.savedTokens;
			const own = adjustedByTool.get(row.tool)?.excessTokens.value ?? null;
			if (own !== null) excess = (excess ?? 0) + own;
		}
		rows.push({
			tool: OTHER_TOOLS,
			totals,
			excess,
			title: `另外 ${formatInteger(rest.length)} 个工具：${rest.map(row => row.tool).join("、")}`,
		});
	}
	const top = Math.max(0, ...rows.map(row => row.totals.savedTokens));
	return (
		<ul className="spot-tool-net">
			{rows.map(({ tool, totals, excess, title }) => {
				const net = excess === null ? null : totals.savedTokens - excess;
				const Icon = toolIcon(tool);
				// A tool whose cuts showed more than plain nets below zero: no bar.
				const width = top > 0 ? (Math.max(0, totals.savedTokens) / top) * 100 : 0;
				const excessShare =
					excess !== null && totals.savedTokens > 0 ? Math.min(1, excess / totals.savedTokens) : 0;
				return (
					<li key={tool} className="spot-tool-net-row" title={title}>
						<div className="row spot-tool-net-head">
							<Icon size={13} aria-hidden="true" />
							<span className="cell-primary">{tool}</span>
							<span className="dim num">
								{formatInteger(totals.shaped)}/{formatInteger(totals.results)} 已裁剪
							</span>
							<span
								className="spot-tool-net-value num"
								title={net === null ? "尚无留出基线" : undefined}
							>
								{formatSignedCompact(net ?? totals.savedTokens)}
							</span>
						</div>
						<div className="spot-tool-net-track" aria-hidden="true">
							<span className="spot-tool-net-bar" style={{ width: `${width}%` }}>
								<span className="spot-tool-net-excess" style={{ width: `${excessShare * 100}%` }} />
							</span>
						</div>
						<div className="micro spot-tool-net-detail">
							毛节省 {formatSignedCompact(totals.savedTokens)}
							{excess !== null && <> − 超出基线 {formatCompact(excess)}</>}
						</div>
					</li>
				);
			})}
		</ul>
	);
}
