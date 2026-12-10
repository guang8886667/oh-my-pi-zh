import { X } from "lucide-react";
import { useMemo, useState } from "react";
import { getToolDashboardStats } from "../api";
import { Legend, Sparkline, TimeChart, useHiddenSeries } from "../charts";
import { buildColorLookup, OTHER_COLOR } from "../data/colors";
import {
	formatCompact,
	formatErrorRate,
	formatEstimatedCost,
	formatInteger,
	formatPercent,
	formatRelativeTime,
} from "../data/formatters";
import { useQuery } from "../data/query";
import { bucketAxis, rangeMeta } from "../data/range";
import { densify, pivotSeries } from "../data/series";
import { buildToolRows, type ToolRowView } from "../data/view-models";
import type { TimeRange, ToolDashboardStats, ToolModelStats, ToolTimeSeriesPoint } from "../types";
import {
	Badge,
	Card,
	ChartSkeleton,
	type Column,
	EmptyState,
	errorRateTone,
	LabelCell,
	MeterCell,
	PageHeader,
	QueryView,
	Segmented,
	Stat,
	StatGrid,
	Swatch,
	Table,
	TableSkeleton,
} from "../ui";
import "./tools.css";

export interface ToolsRouteProps {
	active: boolean;
	range: TimeRange;
}

type CallMetric = "calls" | "errors";

const METRIC_OPTIONS = [
	{ value: "calls" as const, label: "调用" },
	{ value: "errors" as const, label: "错误" },
];

/** Tools stacked individually in the calls chart; the rest fold into "Other". */
const TOP_TOOLS = 6;

const ATTRIBUTION_NOTE =
	"每次调用所在轮次的令牌与 API 等价成本，平均分摊到该轮的所有工具调用";

const NO_CALLS = <EmptyState title="此时间范围内没有工具调用" />;

export function ToolsRoute({ active, range }: ToolsRouteProps) {
	const tools = useQuery(["tools", range], ({ signal }) => getToolDashboardStats(range, signal), { enabled: active });
	const [metric, setMetric] = useState<CallMetric>("calls");
	const [hidden, toggleHidden] = useHiddenSeries();
	const [pickedTool, setToolFilter] = useState<string | null>(null);
	const meta = rangeMeta(range);

	const view = useMemo(() => buildToolsView(tools.data, range), [tools.data, range]);
	// A pick from another range only applies while that tool still has calls.
	const toolFilter = pickedTool !== null && view.toolNames.includes(pickedTool) ? pickedTool : null;

	const chartSeries = metric === "calls" ? view.callSeries : view.errorSeries;
	const isEmpty = (data: ToolDashboardStats) => data.byTool.length === 0;

	return (
		<div className="page">
			<PageHeader
				title="工具"
				description={`${meta.windowLabel}内 omp 调用了哪些工具、失败频率如何，以及花费了多少。`}
			/>

			<QueryView query={tools} skeleton={<ChartSkeleton height={112} />}>
				{() => {
					const t = view.totals;
					return (
						<div data-stale={tools.stale} className="stack" style={{ gap: 16 }}>
							<StatGrid min={190}>
								<Stat
									label="工具调用"
									value={formatInteger(t.calls)}
									hint={`失败 ${formatInteger(t.errors)} 次`}
									spark={view.totalCalls}
								/>
								<Stat
									label="不同工具"
									value={formatInteger(t.tools)}
									hint={view.rows[0] ? `最常用：${view.rows[0].tool}` : undefined}
								/>
								<Stat
									label="错误率"
									title="返回时被标记为错误的工具结果"
									value={formatErrorRate(t.calls > 0 ? t.errors / t.calls : 0)}
									hint={`成功 ${formatInteger(t.calls - t.errors)} 次`}
									spark={view.totalErrors}
									sparkColor="var(--bad)"
								/>
								<Stat
									label="分摊令牌"
									title={ATTRIBUTION_NOTE}
									value={formatCompact(Math.round(t.tokens))}
									hint={`输出 ${formatCompact(Math.round(t.output))}`}
								/>
								<Stat
									label="分摊成本"
									title={`${ATTRIBUTION_NOTE}；API 等价估算`}
									value={formatEstimatedCost(t.cost, t.unpriced)}
									hint={
										t.unpriced > 0
											? `${formatInteger(Math.round(t.unpriced))} 条未定价请求`
											: "API 等价"
									}
								/>
							</StatGrid>
							<StatGrid min={150}>
								<Stat
									size="sm"
									label="结果文本"
									title="回填到上下文中的工具结果字符数"
									value={`${formatCompact(t.resultChars)} 字符`}
								/>
								<Stat
									size="sm"
									label="调用参数"
									title="序列化后的工具调用参数字符数"
									value={`${formatCompact(t.argsChars)} 字符`}
								/>
								<Stat
									size="sm"
									label="平均每次结果"
									value={`${formatCompact(t.calls > 0 ? Math.round(t.resultChars / t.calls) : 0)} 字符`}
								/>
								<Stat
									size="sm"
									label="平均每次参数"
									value={`${formatCompact(t.calls > 0 ? Math.round(t.argsChars / t.calls) : 0)} 字符`}
								/>
							</StatGrid>
						</div>
					);
				}}
			</QueryView>

			<Card
				index={1}
				title={metric === "calls" ? "调用趋势" : "错误趋势"}
				description={`每${meta.bucketMs < 3_600_000 ? " 5 分钟" : meta.bucketMs < 86_400_000 ? "小时" : "天"}，堆叠显示前 ${TOP_TOOLS} 个工具`}
				actions={<Segmented size="sm" options={METRIC_OPTIONS} value={metric} onChange={setMetric} />}
				stale={tools.stale}
			>
				<QueryView query={tools} skeleton={<ChartSkeleton height={260} />} isEmpty={isEmpty} empty={NO_CALLS}>
					{() => (
						<div className="stack" style={{ gap: 12 }}>
							<TimeChart
								buckets={view.buckets}
								bucketMs={meta.bucketMs}
								series={chartSeries}
								hidden={hidden}
								height={260}
								formatTooltip={formatInteger}
								emptyLabel={metric === "errors" ? "此时间范围内没有工具错误" : undefined}
							/>
							<Legend
								items={chartSeries.map(s => ({
									key: s.key,
									label: s.label,
									color: s.color,
									value: formatCompact(s.values.reduce<number>((sum, v) => sum + (v ?? 0), 0)),
								}))}
								hidden={hidden}
								onToggle={toggleHidden}
							/>
						</div>
					)}
				</QueryView>
			</Card>

			<Card
				index={2}
				title="按工具"
				description={`${ATTRIBUTION_NOTE}。选择某个工具可进一步按模型拆分。`}
				flush
				stale={tools.stale}
			>
				<QueryView query={tools} skeleton={<TableSkeleton rows={8} />} isEmpty={isEmpty} empty={NO_CALLS}>
					{() => (
						<Table
							rows={view.rows}
							rowKey={row => row.tool}
							columns={view.toolColumns}
							initialSort={{ key: "calls", dir: "desc" }}
							limit={20}
							selectedKey={toolFilter}
							onRowClick={row => setToolFilter(prev => (prev === row.tool ? null : row.tool))}
							dense
						/>
					)}
				</QueryView>
			</Card>

			<Card
				index={3}
				title="按工具与模型"
				description="哪些模型调用了哪些工具，以及这些调用的失败频率"
				flush
				stale={tools.stale}
				actions={
					<div className="row" style={{ gap: 6 }}>
						<select
							className="input tools-filter"
							value={toolFilter ?? ""}
							onChange={e => setToolFilter(e.target.value || null)}
							aria-label="按工具筛选"
						>
							<option value="">全部工具</option>
							{view.toolNames.map(name => (
								<option key={name} value={name}>
									{name}
								</option>
							))}
						</select>
						{toolFilter !== null && (
							<button
								type="button"
								className="btn"
								data-size="sm"
								data-variant="ghost"
								data-icon="true"
								title="清除工具筛选"
								aria-label="清除工具筛选"
								onClick={() => setToolFilter(null)}
							>
								<X size={13} />
							</button>
						)}
					</div>
				}
			>
				<QueryView query={tools} skeleton={<TableSkeleton rows={8} />} isEmpty={isEmpty} empty={NO_CALLS}>
					{data => <ToolModelTable rows={data.byToolModel} tool={toolFilter} colors={view.colors} />}
				</QueryView>
			</Card>
		</div>
	);
}

// ---------------------------------------------------------------------------
// View model
// ---------------------------------------------------------------------------

interface ToolTotals {
	calls: number;
	errors: number;
	tools: number;
	tokens: number;
	output: number;
	cost: number;
	unpriced: number;
	resultChars: number;
	argsChars: number;
}

function buildToolsView(data: ToolDashboardStats | null, range: TimeRange) {
	const byTool = data?.byTool ?? [];
	const points = data?.series ?? [];
	const rows = buildToolRows(byTool).sort((a, b) => b.calls - a.calls);
	const colors = buildColorLookup(byTool.map(t => ({ key: t.tool, weight: t.calls })));
	const buckets = bucketAxis(
		range,
		points.map(p => p.timestamp),
	);

	const totals: ToolTotals = {
		calls: 0,
		errors: 0,
		tools: byTool.length,
		tokens: 0,
		output: 0,
		cost: 0,
		unpriced: 0,
		resultChars: 0,
		argsChars: 0,
	};
	for (const t of byTool) {
		totals.calls += t.calls;
		totals.errors += t.errors;
		totals.tokens += t.totalTokensShare;
		totals.output += t.outputTokensShare;
		totals.cost += t.costShare;
		totals.unpriced += t.unpricedRequestsShare;
		totals.resultChars += t.resultChars;
		totals.argsChars += t.argsChars;
	}

	// Every tool keeps its table swatch color in both metrics; zero slots become
	// gaps so the tooltip lists only tools active in that bucket.
	const [callSeries, errorSeries] = [(p: ToolTimeSeriesPoint) => p.calls, (p: ToolTimeSeriesPoint) => p.errors].map(
		value =>
			pivotSeries(points, { buckets, key: p => p.tool, value, limit: TOP_TOOLS, colors }).map(s => ({
				...s,
				values: s.values.map(v => v || null),
			})),
	);
	// Unlimited pivot for the per-row sparklines.
	const trends = new Map(
		pivotSeries(points, { buckets, key: p => p.tool, value: p => p.calls }).map(s => [s.key, s.values as number[]]),
	);

	const maxCalls = rows[0]?.calls ?? 0;
	const toolColumns = buildToolColumns(maxCalls, colors, trends);

	return {
		rows,
		colors,
		buckets,
		totals,
		callSeries,
		errorSeries,
		totalCalls: densify(points, buckets, p => p.calls),
		totalErrors: densify(points, buckets, p => p.errors),
		toolNames: rows.map(r => r.tool).sort((a, b) => a.localeCompare(b)),
		toolColumns,
	};
}

/** The tool-name column, swatched in the tool's chart color; shared by the tool and tool × model tables. */
function toolColumn<T extends { tool: string }>(colors: ReadonlyMap<string, string>): Column<T> {
	return {
		key: "tool",
		header: "工具",
		sort: row => row.tool,
		render: row => (
			<span className="row" style={{ gap: 8 }}>
				<Swatch color={colors.get(row.tool) ?? OTHER_COLOR} />
				<span className="mono truncate tools-name" title={row.tool}>
					{row.tool}
				</span>
			</span>
		),
	};
}

/** The result-characters column shared by the tool and tool × model tables. */
function resultCharsColumn<T extends { resultChars: number }>(): Column<T> {
	return {
		key: "result",
		header: "结果",
		title: "回填到上下文中的工具结果字符数",
		align: "right",
		sort: row => row.resultChars,
		render: row => <span className="num">{formatCompact(row.resultChars)}</span>,
	};
}

/** Error count beside an error-rate badge, toned by severity once any call failed. */
function ErrorsCell({ errors, errorRate }: { errors: number; errorRate: number }) {
	return (
		<span className="row" style={{ gap: 8, justifyContent: "flex-end" }}>
			<span className="num dim">{formatInteger(errors)}</span>
			<Badge tone={errors > 0 ? errorRateTone(errorRate) : "neutral"} mono>
				{formatErrorRate(errorRate)}
			</Badge>
		</span>
	);
}

function buildToolColumns(
	maxCalls: number,
	colors: ReadonlyMap<string, string>,
	trends: ReadonlyMap<string, number[]>,
): Column<ToolRowView>[] {
	return [
		toolColumn(colors),
		{
			key: "trend",
			header: "趋势",
			title: "时间范围内每个时间桶的调用次数",
			render: row => {
				const values = trends.get(row.tool);
				return values && values.length > 1 ? (
					<Sparkline values={values} width={80} height={20} color={colors.get(row.tool) ?? OTHER_COLOR} />
				) : (
					<span className="dim">–</span>
				);
			},
		},
		{
			key: "calls",
			header: "调用",
			align: "right",
			sort: row => row.calls,
			render: row => (
				<MeterCell
					value={row.calls}
					max={maxCalls}
					display={
						<span title={`占全部工具调用的 ${formatPercent(row.callFraction)}`}>
							{formatInteger(row.calls)}
							<span className="dim tools-share">{formatPercent(row.callFraction, 0)}</span>
						</span>
					}
				/>
			),
		},
		{
			key: "errorRate",
			header: "错误",
			title: "结果返回时被标记为错误的调用",
			align: "right",
			sort: row => row.errorRate,
			render: row => <ErrorsCell errors={row.errors} errorRate={row.errorRate} />,
		},
		{
			key: "args",
			header: "参数",
			title: "序列化后的工具调用参数字符数",
			align: "right",
			sort: row => row.argsChars,
			render: row => <span className="num">{formatCompact(row.argsChars)}</span>,
		},
		resultCharsColumn(),
		{
			key: "avgResult",
			header: "单次结果",
			title: "每次调用的工具结果平均字符数",
			align: "right",
			sort: row => row.avgResultChars,
			render: row => <span className="num muted">{formatCompact(Math.round(row.avgResultChars))}</span>,
		},
		{
			key: "tokens",
			header: "分摊令牌",
			title: ATTRIBUTION_NOTE,
			align: "right",
			sort: row => row.totalTokensShare,
			render: row => (
				<span className="num" title={`占分摊令牌的 ${formatPercent(row.tokenFraction)}`}>
					{formatCompact(Math.round(row.totalTokensShare))}
					<span className="dim tools-share">{formatPercent(row.tokenFraction, 0)}</span>
				</span>
			),
		},
		{
			key: "cost",
			header: "分摊成本",
			title: `${ATTRIBUTION_NOTE}；API 等价估算`,
			align: "right",
			sort: row => row.costShare,
			render: row => (
				<span className="num" title={`占分摊成本的 ${formatPercent(row.costFraction)}`}>
					{formatEstimatedCost(row.costShare, row.unpricedRequestsShare)}
					<span className="dim tools-share">{formatPercent(row.costFraction, 0)}</span>
				</span>
			),
		},
		{
			key: "lastUsed",
			header: "最近使用",
			align: "right",
			sort: row => row.lastUsed,
			render: row => <span className="muted">{formatRelativeTime(row.lastUsed)}</span>,
		},
	];
}

// ---------------------------------------------------------------------------
// Tool × model breakdown
// ---------------------------------------------------------------------------

interface ToolModelRow extends ToolModelStats {
	errorRate: number;
}

function ToolModelTable({
	rows,
	tool,
	colors,
}: {
	rows: ToolModelStats[];
	tool: string | null;
	colors: ReadonlyMap<string, string>;
}) {
	const filtered = useMemo<ToolModelRow[]>(
		() =>
			(tool === null ? rows : rows.filter(r => r.tool === tool)).map(r => ({
				...r,
				errorRate: r.calls > 0 ? r.errors / r.calls : 0,
			})),
		[rows, tool],
	);
	const columns = useMemo<Column<ToolModelRow>[]>(() => {
		const maxCalls = filtered.reduce((max, r) => Math.max(max, r.calls), 0);
		return [
			toolColumn(colors),
			{
				key: "model",
				header: "模型",
				sort: row => row.model,
				render: row => (
					<LabelCell primary={<span className="mono">{row.model || "（未知）"}</span>} secondary={row.provider} />
				),
			},
			{
				key: "calls",
				header: "调用",
				align: "right",
				sort: row => row.calls,
				render: row => <MeterCell value={row.calls} max={maxCalls} display={formatInteger(row.calls)} />,
			},
			{
				key: "errorRate",
				header: "错误",
				align: "right",
				sort: row => row.errorRate,
				render: row => <ErrorsCell errors={row.errors} errorRate={row.errorRate} />,
			},
			resultCharsColumn(),
			{
				key: "tokens",
				header: "分摊令牌",
				title: ATTRIBUTION_NOTE,
				align: "right",
				sort: row => row.totalTokensShare,
				render: row => <span className="num">{formatCompact(Math.round(row.totalTokensShare))}</span>,
			},
			{
				key: "cost",
				header: "分摊成本",
				title: `${ATTRIBUTION_NOTE}；API 等价估算`,
				align: "right",
				sort: row => row.costShare,
				render: row => <span className="num">{formatEstimatedCost(row.costShare, row.unpricedRequestsShare)}</span>,
			},
			{
				key: "lastUsed",
				header: "最近使用",
				align: "right",
				sort: row => row.lastUsed,
				render: row => <span className="muted">{formatRelativeTime(row.lastUsed)}</span>,
			},
		];
	}, [filtered, colors]);

	return (
		<Table
			rows={filtered}
			rowKey={row => `${row.tool}::${row.model}::${row.provider}`}
			columns={columns}
			initialSort={{ key: "calls", dir: "desc" }}
			limit={25}
			dense
			empty={<EmptyState title={tool ? `此时间范围内没有对 ${tool} 的调用` : "此时间范围内没有工具调用"} />}
		/>
	);
}
