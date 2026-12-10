import { useDeferredValue, useMemo, useState } from "react";
import { getFolderStats } from "../api";
import { BarList } from "../charts";
import {
	formatCompact,
	formatDurationMs,
	formatErrorRate,
	formatEstimatedCost,
	formatFolder,
	formatInteger,
	formatPercent,
	formatRelativeTime,
} from "../data/formatters";
import { useQuery } from "../data/query";
import { rangeMeta } from "../data/range";
import { buildFolderRows, type FolderRowView } from "../data/view-models";
import type { TimeRange } from "../types";
import {
	Badge,
	Card,
	ChartSkeleton,
	type Column,
	EmptyState,
	errorRateTone,
	MeterCell,
	PageHeader,
	QueryView,
	SearchInput,
	Stat,
	StatGrid,
	Table,
	TableSkeleton,
} from "../ui";
import "./projects.css";

export interface ProjectsRouteProps {
	active: boolean;
	range: TimeRange;
}

/** Rows rendered before "Show all": keeps the first paint cheap with tens of thousands of folders. */
const TABLE_LIMIT = 100;
const TOP_LIMIT = 8;

export function ProjectsRoute({ active, range }: ProjectsRouteProps) {
	const folders = useQuery(["projects", range], ({ signal }) => getFolderStats(range, signal), { enabled: active });
	const [search, setSearch] = useState("");
	// Benchmarks and scratch sessions can leave tens of thousands of one-off temp folders; hide them by default.
	const [hideTemporary, setHideTemporary] = useState(true);
	const query = useDeferredValue(search.trim().toLowerCase());
	const meta = rangeMeta(range);

	const view = useMemo(() => buildFolderRows(folders.data ?? []), [folders.data]);
	const scoped = useMemo(
		() => (hideTemporary ? view.rows.filter(row => !row.temporary) : view.rows),
		[view, hideTemporary],
	);
	const matching = useMemo(
		() => (query ? scoped.filter(row => row.folder.toLowerCase().includes(query)) : scoped),
		[scoped, query],
	);
	const top = useMemo(
		() => ({
			cost: [...scoped].sort((a, b) => b.totalCost - a.totalCost).slice(0, TOP_LIMIT),
			requests: [...scoped].sort((a, b) => b.totalRequests - a.totalRequests).slice(0, TOP_LIMIT),
		}),
		[scoped],
	);
	const topEmpty = (
		<EmptyState
			title={view.rows.length === 0 ? "此时间范围内没有项目文件夹" : "此时间范围内只有临时文件夹"}
		/>
	);
	// Meter scales follow the whole range so a bar's length does not change while filtering.
	const columns = useMemo(() => folderColumns(view.maxRequests, view.maxCost), [view]);

	return (
		<div className="page">
			<PageHeader title="项目" description={`${meta.windowLabel}内按会话文件夹统计的用量。`} />

			<QueryView query={folders} skeleton={<ChartSkeleton height={96} />}>
				{() => (
					<div data-stale={folders.stale}>
						<StatGrid min={180}>
							<Stat
								label="文件夹"
								value={formatInteger(view.rows.length)}
								hint={view.temporaryCount > 0 ? `${formatInteger(view.temporaryCount)} 个临时` : undefined}
							/>
							<Stat
								label="请求数"
								value={formatInteger(view.totalRequests)}
								hint={`失败 ${formatInteger(view.failedRequests)} 次`}
							/>
							<Stat
								label="API 等价成本"
								title="按公开 API 价格计算这些用量的花费"
								value={formatEstimatedCost(view.totalCost, view.unpricedRequests)}
								hint={
									view.unpricedRequests > 0 ? `${formatInteger(view.unpricedRequests)} 条未定价` : undefined
								}
							/>
							<Stat
								label="对话令牌"
								title="未缓存输入 + 缓存读取 + 缓存写入 + 输出"
								value={formatCompact(view.conversationTokens)}
							/>
							<Stat
								label="缓存命中率"
								title="缓存读取 ÷（未缓存输入 + 缓存读取），统计所有文件夹"
								value={formatPercent(view.cacheRate)}
							/>
						</StatGrid>
					</div>
				)}
			</QueryView>

			<div className="grid grid-2">
				<Card index={1} title="成本最高" description="占 API 等价成本的比例" stale={folders.stale}>
					<QueryView
						query={folders}
						skeleton={<ChartSkeleton height={236} />}
						isEmpty={() => top.cost.length === 0}
						empty={topEmpty}
					>
						{() => (
							<BarList
								items={top.cost.map(row => ({
									key: row.folder,
									label: <span className="mono">{formatFolder(row.folder)}</span>,
									value: row.totalCost,
									display: `${formatEstimatedCost(row.totalCost, row.unpricedRequests)} · ${formatPercent(row.costShare)}`,
									color: "var(--chart-secondary)",
								}))}
								onSelect={setSearch}
							/>
						)}
					</QueryView>
				</Card>
				<Card index={2} title="请求最多" description="占全部请求的比例" stale={folders.stale}>
					<QueryView
						query={folders}
						skeleton={<ChartSkeleton height={236} />}
						isEmpty={() => top.requests.length === 0}
						empty={topEmpty}
					>
						{() => (
							<BarList
								items={top.requests.map(row => ({
									key: row.folder,
									label: <span className="mono">{formatFolder(row.folder)}</span>,
									value: row.totalRequests,
									display: `${formatInteger(row.totalRequests)} · ${formatPercent(row.requestShare)}`,
								}))}
								onSelect={setSearch}
							/>
						)}
					</QueryView>
				</Card>
			</div>

			<Card
				index={3}
				title="文件夹"
				description={
					folders.data
						? matching.length === view.rows.length
							? `共 ${formatInteger(view.rows.length)} 个文件夹`
							: `${formatInteger(view.rows.length)} 个文件夹中显示 ${formatInteger(matching.length)} 个`
						: undefined
				}
				actions={
					<>
						{view.temporaryCount > 0 && (
							<label className="check" title="/tmp 或 /var/folders 下的会话文件夹">
								<input
									type="checkbox"
									checked={hideTemporary}
									onChange={e => setHideTemporary(e.target.checked)}
								/>
								隐藏临时文件夹（{formatInteger(view.temporaryCount)}）
							</label>
						)}
						<SearchInput value={search} onChange={setSearch} placeholder="筛选文件夹…" width={240} />
					</>
				}
				flush
				stale={folders.stale}
			>
				<QueryView query={folders} skeleton={<TableSkeleton rows={10} />}>
					{() => (
						<Table
							rows={matching}
							rowKey={row => row.folder}
							columns={columns}
							initialSort={{ key: "cost", dir: "desc" }}
							limit={TABLE_LIMIT}
							dense
							empty={
								<EmptyState
									title={view.rows.length === 0 ? "此时间范围内没有项目文件夹" : "没有匹配的文件夹"}
									hint={
										view.rows.length === 0
											? "试试更长的时间范围。"
											: hideTemporary && view.temporaryCount > 0
												? "临时文件夹已被隐藏。"
												: undefined
									}
								/>
							}
						/>
					)}
				</QueryView>
			</Card>
		</div>
	);
}

function folderColumns(maxRequests: number, maxCost: number): Column<FolderRowView>[] {
	return [
		{
			key: "folder",
		header: "文件夹",
			sort: row => row.folder,
			render: row => (
				<span className="row projects-folder" title={row.folder || "（根目录）"}>
					<span className="mono truncate">{formatFolder(row.folder)}</span>
					{row.temporary && <Badge>临时</Badge>}
				</span>
			),
		},
		{
			key: "requests",
		header: "请求",
			align: "right",
			sort: row => row.totalRequests,
			render: row => (
				<span title={`占全部请求的 ${formatPercent(row.requestShare)}`}>
					<MeterCell value={row.totalRequests} max={maxRequests} display={formatInteger(row.totalRequests)} />
				</span>
			),
		},
		{
			key: "cost",
		header: "成本",
		title: "按公开 API 价格计算的等价成本",
			align: "right",
			sort: row => row.totalCost,
			render: row => (
				<span title={`占全部成本的 ${formatPercent(row.costShare)}`}>
					<MeterCell
						value={row.totalCost}
						max={maxCost}
						display={formatEstimatedCost(row.totalCost, row.unpricedRequests)}
						color="var(--chart-secondary)"
					/>
				</span>
			),
		},
		{
			key: "tokens",
		header: "令牌",
		title: "未缓存输入 + 缓存读取 + 缓存写入 + 输出",
			align: "right",
			sort: row => row.conversationTokens,
			render: row => (
				<span className="num" title={formatInteger(row.conversationTokens)}>
					{formatCompact(row.conversationTokens)}
				</span>
			),
		},
		{
			key: "cacheRate",
		header: "缓存命中率",
		title: "缓存读取 ÷（未缓存输入 + 缓存读取）",
			align: "right",
			sort: row => row.cacheRate,
			render: row => <span className="num">{formatPercent(row.cacheRate)}</span>,
		},
		{
			key: "cacheSavings",
		header: "缓存节省",
		title: "与同样令牌不缓存计费相比，提示词输入节省的成本",
			align: "right",
			sort: row => row.cacheSavings,
			render: row => (
				<span className={`num ${row.cacheSavings < 0 ? "tone-bad" : "muted"}`}>
					{formatPercent(row.cacheSavings)}
				</span>
			),
		},
		{
			key: "errorRate",
		header: "错误",
			align: "right",
			sort: row => row.errorRate,
			render: row => (
				<span title={`失败 ${formatInteger(row.failedRequests)} 次`}>
					<Badge tone={row.failedRequests > 0 ? errorRateTone(row.errorRate) : "neutral"} mono>
						{formatErrorRate(row.errorRate)}
					</Badge>
				</span>
			),
		},
		{
			key: "duration",
		header: "平均耗时",
			align: "right",
			sort: row => row.avgDuration ?? -1,
			render: row => <span className="num">{formatDurationMs(row.avgDuration)}</span>,
		},
		{
			key: "last",
		header: "最近活动",
			align: "right",
			sort: row => row.lastTimestamp,
			render: row => <span className="dim">{formatRelativeTime(row.lastTimestamp)}</span>,
		},
	];
}
