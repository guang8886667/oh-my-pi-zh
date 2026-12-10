import { DotWhisker, type DotWhiskerMark, type DotWhiskerRow } from "../charts";
import { formatCompact, formatInteger } from "../data/formatters";
import type { SpotlightDashboardStats, SpotlightHeatPosition, SpotlightRankingCell } from "../types";
import { Card } from "../ui";
import { GroupLegend } from "./chips";
import { CUT_GROUP, formatInterval } from "./meta";

type RankingGroup = SpotlightRankingCell["group"];

/** Scored cuts first (the figure), then what they are read against. */
const GROUPS: readonly RankingGroup[] = ["applied", "scoreFree", "holdout"];

const MARK_OFFSET: Record<RankingGroup, number> = { applied: -7, scoreFree: 0, holdout: 7 };

interface Measure {
	key: "auc" | "topLift" | "keptLift";
	title: string;
	/** What the chance line means for this measure. */
	chanceLabel: string;
	chance: number;
	rule: string;
	format: (value: number) => string;
}

const MEASURES: readonly Measure[] = [
	{
		key: "auc",
		title: "热度把所需行排得更靠前",
		chanceLabel: "AUC · 随机 0.5",
		chance: 0.5,
		rule: "同一结果中，所需行比非所需行更热的概率（并列计一半）",
		format: v => v.toFixed(2),
	},
	{
		key: "topLift",
		title: "最热的十分之一包含所需行",
		chanceLabel: "提升 · 随机 1.0",
		chance: 1,
		rule: "每个结果最热 10% 行中的所需行比例，除以全部行中的所需行比例",
		format: v => `${v.toFixed(2)}×`,
	},
	{
		key: "keptLift",
		title: "裁剪保留了所需行",
		chanceLabel: "提升 · 随机裁剪 1.0",
		chance: 1,
		rule: "裁剪保留的所需行占比，除以保留的全部行占比",
		format: v => `${v.toFixed(2)}×`,
	},
];

const NEED_SOURCES = [
	{ key: "reread", label: "再次读取", rule: "后续读取同一文件时选中了这些行" },
	{ key: "edit", label: "被编辑", rule: "后续编辑的查找文本匹配了这些行" },
] as const;

/** Per-line ranking quality: Spotlight's heat and the cut against the lines the agent needed later. */
export function Ranking({ stats, stale }: { stats: SpotlightDashboardStats; stale: boolean }) {
	const { ranking } = stats;
	const cells: ReadonlyMap<RankingGroup, SpotlightRankingCell> = new Map(
		ranking.cells.map(cell => [cell.group, cell]),
	);
	const measured = GROUPS.some(group => (cells.get(group)?.results ?? 0) > 0);

	return (
		<Card
			index={4}
			title="Spotlight 保留了代理需要的内容吗？"
			description="已整形读取中，代理后来再次读取或编辑的行，对照 Spotlight 热度与裁剪结果"
			actions={<GroupLegend groups={GROUPS} />}
			stale={stale}
			footer="统计至少有一条所需行的已整形读取，直到该文件首次被编辑或后续整文件读取。评分裁剪与无评分裁剪的偏差相似（代理会重新读取被裁剪隐藏的内容），因此应彼此比较；随机留出的本会裁剪结果完整展示，是无偏指标。无评分裁剪没有热度，因此只存在裁剪提升。虚线为随机水平；须线为 90% 会话自助法区间，至少 3 个会话。"
		>
			{!measured ? (
				<div className="empty">该时间范围内没有需要再次读取的已整形读取。</div>
			) : (
				<div className="spot-rank">
					<div className="spot-rank-panels">
						{MEASURES.map(measure => (
							<RankPanel key={measure.key} measure={measure} cells={cells} />
						))}
					</div>
					<div className="spot-rank-foot">
						<SampleTable cells={cells} />
						<PositionHeat positions={ranking.position} />
						<section className="spot-rank-sources" aria-label="需求如何被发现">
							<h3 className="spot-panel-title">需求如何被发现</h3>
							<dl className="spot-facts spot-rank-facts">
								{NEED_SOURCES.map(source => (
									<div key={source.key} title={source.rule}>
										<dt>{source.label}</dt>
										<dd className="num">
											{formatInteger(ranking.sources[source.key])}
											<span className="dim"> 条结果</span>
										</dd>
									</div>
								))}
							</dl>
						</section>
					</div>
				</div>
			)}
		</Card>
	);
}

function RankPanel({ measure, cells }: { measure: Measure; cells: ReadonlyMap<RankingGroup, SpotlightRankingCell> }) {
	const marks: DotWhiskerMark[] = GROUPS.flatMap(group => {
		const cell = cells.get(group);
		if (cell === undefined || cell.results === 0) return [];
		const estimate = cell[measure.key];
		const interval = formatInterval(estimate, measure.format);
		return [
			{
				key: group,
				...estimate,
				color: CUT_GROUP[group].color,
				shape: CUT_GROUP[group].shape,
				offset: MARK_OFFSET[group],
				title: `${CUT_GROUP[group].label}：${formatInteger(cell.results)} 条结果、${formatInteger(cell.neededLines)} 条所需行，${estimate.value === null ? "–" : measure.format(estimate.value)}${interval === "" ? "" : `（${interval}）`}`,
			},
		];
	});
	const applied = cells.get("applied")?.[measure.key].value ?? null;
	const rows: DotWhiskerRow[] = [
		{
			key: "reads",
			label: "已整形读取",
			marks,
			figure: (
				<span style={{ color: CUT_GROUP.applied.color }}>{applied === null ? "–" : measure.format(applied)}</span>
			),
			detail: (
				<>
					{(["scoreFree", "holdout"] as const).map((group, i) => {
						const value = cells.get(group)?.[measure.key].value ?? null;
						return (
							<span key={group} title={CUT_GROUP[group].label}>
								{i > 0 && " · "}
								<span className="spot-fb-detail" data-group={group}>
									{value === null ? "–" : measure.format(value)}
								</span>
							</span>
						);
					})}
				</>
			),
		},
	];
	return (
		<section className="spot-rank-panel" aria-label={measure.title}>
			<h3 className="spot-panel-title" title={measure.rule}>
				{measure.title}
				<span className="spot-rank-chance">{measure.chanceLabel}</span>
			</h3>
			<DotWhisker
				rows={rows}
				guides={[{ key: "chance", value: measure.chance, color: "var(--ink-3)" }]}
				format={measure.format}
				formatTick={v => String(Number(v.toFixed(2)))}
			/>
		</section>
	);
}

/** Results and needed lines behind every cell of the panels. */
function SampleTable({ cells }: { cells: ReadonlyMap<RankingGroup, SpotlightRankingCell> }) {
	return (
		<section aria-label="各单元样本量">
			<h3 className="spot-panel-title">
				各单元样本量
				<span className="spot-rank-chance">结果 · 所需行</span>
			</h3>
			<table className="spot-rank-n">
				<thead>
					<tr>
						{GROUPS.map(group => (
							<th key={group} scope="col" title={CUT_GROUP[group].rule}>
								{CUT_GROUP[group].label}
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					<tr>
						{GROUPS.map(group => {
							const cell = cells.get(group);
							return (
								<td key={group} className="num" data-thin={cell !== undefined && cell.results < 20}>
									{cell === undefined || cell.results === 0 ? (
										<span className="dim">–</span>
									) : (
										<span title={`${formatInteger(cell.neededLines)} 条所需行`}>
											{formatInteger(cell.results)}
											<span className="dim"> · {formatCompact(cell.neededLines)}</span>
										</span>
									)}
								</td>
							);
						})}
					</tr>
				</tbody>
			</table>
		</section>
	);
}

/** Mean heat by line position. */
function PositionHeat({ positions }: { positions: readonly SpotlightHeatPosition[] }) {
	const top = Math.max(0, ...positions.map(p => p.meanHeat));
	return (
		<section className="spot-rank-pos" aria-label="按位置的平均热度">
			<h3 className="spot-panel-title">
				按位置的平均热度
				<span className="spot-rank-chance">0–9，输出 ≥ 40 行</span>
			</h3>
			{positions.length === 0 || top === 0 ? (
				<div className="dim spot-gap-empty">没有热度记录</div>
			) : (
				<>
					<div className="spot-rank-bars">
						{positions.map(p => (
							<div
								key={p.label}
								className="spot-rank-bar"
								title={`${p.label}：平均热度 ${p.meanHeat.toFixed(2)}，共 ${formatInteger(p.lines)} 行`}
							>
								<span className="spot-rank-bar-track">
									<span className="spot-rank-bar-value num">{p.meanHeat.toFixed(1)}</span>
									{/* The value's line (14px) stays clear above the tallest bar. */}
									<span
										className="spot-rank-bar-fill"
										style={{ height: `calc((100% - 14px) * ${p.meanHeat / top})` }}
									/>
								</span>
								{/* `line 1` → `L1`, `lines 2–3` → `L2–3`, `0–10%` → `0–10`: short enough to sit under a bar. */}
								<span className="spot-rank-bar-label num">
									{p.label.replace(/^lines? /, "L").replace(/%$/, "")}
								</span>
							</div>
						))}
					</div>
					<div className="micro spot-rank-axis">L = 输出的行号，其后每十分位表示进入该行的百分比</div>
				</>
			)}
		</section>
	);
}
