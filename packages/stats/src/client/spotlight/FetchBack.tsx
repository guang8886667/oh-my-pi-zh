import { useState } from "react";
import { DotWhisker, type DotWhiskerMark, type DotWhiskerRow } from "../charts";
import { formatInteger } from "../data/formatters";
import type {
	SpotlightCutGroup,
	SpotlightDashboardStats,
	SpotlightFetchBackCell,
	SpotlightGapCount,
	SpotlightTool,
} from "../types";
import { Card } from "../ui";
import { GroupLegend, MoreTools } from "./chips";
import { CUT_GROUP, CUT_GROUPS, foldTools, formatShare, GAP_BINS, toolIcon, toolsBySaving } from "./meta";

/** Vertical spread of a row's marks, so overlapping intervals stay readable. */
const MARK_OFFSET: Record<SpotlightCutGroup, number> = {
	applied: -12,
	scoreFree: -6,
	holdout: 0,
	gated: 6,
	reference: 12,
};

/** What a scored cut's rate is read against, in the row's small print: the score-free cut, then the baselines. */
const COMPARISONS: readonly SpotlightCutGroup[] = ["scoreFree", "holdout", "reference"];

/** Groups the gap histogram counts (`SpotlightGapCount` fields). */
type GapGroup = "applied" | "holdout";
const GAP_GROUPS: readonly GapGroup[] = ["applied", "holdout"];

const FETCH_BACK_RULE =
	"所有分组用同一规则：12 次调用内，读取同一路径且与原结果窗口重叠（无选择器时视为整个文件）、重跑该调用（相似的 bash 命令；其他工具共享 ≥ 60% 参数令牌），或读取它提到的产物；该路径被编辑后（读取）或任何编辑后（重跑）不算，同一请求内也不算。";

export interface FetchBackProps {
	stats: SpotlightDashboardStats;
	stale: boolean;
}

/** Fetch-back rate per tool: the scored cut against the score-free one, the random holdout and the unchanged results. */
export function FetchBack({ stats, stale }: FetchBackProps) {
	const [expanded, setExpanded] = useState(false);
	const cells = new Map<string, SpotlightFetchBackCell>();
	for (const cell of stats.fetchBack) cells.set(`${cell.tool}/${cell.group}`, cell);
	const measured = new Set(stats.fetchBack.filter(cell => cell.results > 0).map(cell => cell.tool));
	const { listed, rest } = foldTools(toolsBySaving(stats).filter(tool => measured.has(tool)));
	// Only reads were gated, and only while pi's former edit gate ran: the legend names the group where it has results.
	const legend = CUT_GROUPS.filter(
		group => group !== "gated" || stats.fetchBack.some(cell => cell.group === "gated" && cell.results > 0),
	);

	const rows: DotWhiskerRow[] = [];
	for (const tool of expanded ? [...listed, ...rest] : listed) {
		const Icon = toolIcon(tool);
		const groups = CUT_GROUPS.flatMap(group => {
			const cell = cells.get(`${tool}/${group}`);
			return cell !== undefined && cell.results > 0 ? [cell] : [];
		});
		if (groups.length === 0) continue;
		const byGroup = new Map(groups.map(cell => [cell.group, cell]));
		const applied = byGroup.get("applied");
		const marks: DotWhiskerMark[] = groups.map(cell => ({
			key: cell.group,
			...cell.rate,
			color: CUT_GROUP[cell.group].color,
			shape: CUT_GROUP[cell.group].shape,
			offset: MARK_OFFSET[cell.group],
			title: `${CUT_GROUP[cell.group].label}：${formatInteger(cell.sessions)} 个会话的 ${formatInteger(cell.results)} 条结果中有 ${formatShare(cell.rate.value)}`,
		}));
		rows.push({
			key: tool,
			label: (
				<span className="spot-fb-tool" title={tool}>
					<Icon size={13} aria-hidden="true" />
					<span className="spot-fb-tool-name">{tool}</span>
				</span>
			),
			marks,
			figure: (
				<span style={{ color: CUT_GROUP.applied.color }} title={CUT_GROUP.applied.rule}>
					{applied === undefined ? "–" : formatShare(applied.rate.value)}
				</span>
			),
			detail: (
				<>
					{COMPARISONS.map((group, i) => {
						const cell = byGroup.get(group);
						return (
							<span key={group} title={`${CUT_GROUP[group].label}: ${CUT_GROUP[group].rule}`}>
								{i > 0 && " · "}
								<span className="spot-fb-detail" data-group={group}>
									{cell === undefined ? "–" : formatShare(cell.rate.value)}
								</span>
							</span>
						);
					})}
				</>
			),
		});
	}

	return (
		<Card
			index={3}
			title="代理会回来取吗？"
			description="12 次调用内代理再次回取的结果占比：Spotlight 评分裁剪、无评分裁剪、随机留出、旧编辑门控保留完整，以及未更改"
			stale={stale}
			footer={`${FETCH_BACK_RULE} 留出结果是真正的反事实：从本会被裁剪的结果中随机抽取并完整展示；在积累足够前用未更改结果替代，并按裁剪的尺寸分布重新加权。无评分裁剪通过第二次随机跳过 Spotlight、走无评分兜底规则：如果其回取率与评分裁剪相同，说明评分没有带来增益。受门控读取是旧版 pi 编辑门控（已移除）保留完整的读取，仅在范围内存在时列出。小字：无评分 · 留出 · 未更改。须线为 90% 会话自助法区间，至少 3 个会话。`}
		>
			{rows.length === 0 ? (
				<div className="empty">该时间范围内没有已评估的结果。</div>
			) : (
				<div className="spot-fb">
					<GroupLegend groups={legend} />
					<DotWhisker rows={rows} format={formatShare} formatTick={v => `${Math.round(v * 100)}%`} />
					{rest.length > 0 && (
						<MoreTools hidden={rest} expanded={expanded} onToggle={() => setExpanded(value => !value)} />
					)}
				</div>
			)}
		</Card>
	);
}

/** Fetch-backs per gap bin as each group's share of its own fetch-backs (the groups differ in size). */
function GapPanel({ tool, counts }: { tool: SpotlightTool; counts: readonly SpotlightGapCount[] }) {
	const Icon = toolIcon(tool);
	const byBin = new Map(counts.map(c => [c.gap, c]));
	let applied = 0;
	let holdout = 0;
	for (const c of counts) {
		applied += c.applied;
		holdout += c.holdout;
	}
	const totals: Record<GapGroup, number> = { applied, holdout };
	let top = 0;
	for (const c of counts) {
		if (applied > 0) top = Math.max(top, c.applied / applied);
		if (holdout > 0) top = Math.max(top, c.holdout / holdout);
	}

	return (
		<section className="spot-gap" aria-label={`${tool} 回取间隔`}>
			<h3 className="spot-panel-title row spot-gap-title">
				<Icon size={13} aria-hidden="true" />
				{tool}
				<span className="dim">
					<span className="num">{formatInteger(applied)}</span> 已裁剪 ·{" "}
					<span className="num">{formatInteger(holdout)}</span> 留出
				</span>
			</h3>
			{applied + holdout === 0 ? (
				<div className="spot-gap-empty dim">没有回取</div>
			) : (
				<div className="spot-gap-bins">
					{GAP_BINS.map(bin => {
						const count = byBin.get(bin);
						return (
							<div key={bin} className="spot-gap-bin">
								<div className="spot-gap-bars">
									{GAP_GROUPS.map(group => {
										const n = count?.[group] ?? 0;
										const total = totals[group];
										const share = total > 0 ? n / total : 0;
										const noun = "次调用";
										return (
											<span
												key={group}
												className="spot-gap-bar"
												data-group={group}
												data-empty={total === 0}
												title={`晚 ${bin} ${noun}：${formatInteger(n)}/${formatInteger(total)} 次${CUT_GROUP[group].label}回取`}
											>
												{total > 0 && <span className="spot-gap-value num">{formatShare(share)}</span>}
												<span
													className="spot-gap-fill"
													style={{ height: `${top > 0 ? (share / top) * 100 : 0}%` }}
												/>
											</span>
										);
									})}
								</div>
								<span className="spot-gap-label num">{bin}</span>
							</div>
						);
					})}
				</div>
			)}
		</section>
	);
}

/** How many calls after the cut the agent fetched back, per tool, shortened against held out. */
export function FetchBackGaps({ stats, stale }: FetchBackProps) {
	const [expanded, setExpanded] = useState(false);
	const counted = new Set(stats.gaps.map(count => count.tool));
	const { listed, rest } = foldTools(toolsBySaving(stats).filter(tool => counted.has(tool)));
	return (
		<Card
			index={3}
			title="多快会回来取"
			description="结果与其后首次回取之间相隔的调用次数"
			stale={stale}
			footer="柱高为该组自身回取中的占比，因此已裁剪与留出结果虽数量不同仍可比较（见每个工具旁的数字）。规则同上；超过 12 次调用的不计。"
		>
			{listed.length === 0 ? (
				<div className="empty">该时间范围内没有回取。</div>
			) : (
				<>
					<GroupLegend groups={GAP_GROUPS} />
					<div className="spot-gaps">
						{(expanded ? [...listed, ...rest] : listed).map(tool => (
							<GapPanel key={tool} tool={tool} counts={stats.gaps.filter(c => c.tool === tool)} />
						))}
					</div>
					{rest.length > 0 && (
						<MoreTools hidden={rest} expanded={expanded} onToggle={() => setExpanded(value => !value)} />
					)}
				</>
			)}
		</Card>
	);
}
