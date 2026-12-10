import { TriangleAlert } from "lucide-react";
import { formatCompact, formatInteger } from "../data/formatters";
import type { SpotlightDashboardStats } from "../types";
import { Stat } from "../ui";
import { foldTools, formatInterval, formatShare, formatSignedCompact, formatSignedCost, OTHER_TOOLS } from "./meta";

export interface SpotlightHeroProps {
	stats: SpotlightDashboardStats;
	/** Prose window ("the last 7 days"). */
	windowLabel: string;
	stale: boolean;
}

/**
 * Headline: the holdout-adjusted net (tokens and $, with intervals) against what `plain` would have shown, the old
 * full-output figure struck through as the baseline note, then gross, the excess fetch-back and the sample.
 */
export function SpotlightHero({ stats, windowLabel, stale }: SpotlightHeroProps) {
	const { gross, clawback, adjusted } = stats;
	const net = adjusted.netTokens;
	const netUsd = adjusted.netUsd;
	const tokenInterval = formatInterval(net, formatSignedCompact);
	const usdInterval = formatInterval(netUsd, formatSignedCost);
	// A tool's baseline only matters when it has cuts to adjust; `adjusted.byTool` runs the largest saving first.
	const thin = adjusted.byTool.filter(row => row.cuts > 0 && row.holdouts < adjusted.minHoldouts).map(row => row.tool);
	// Prose list: `read`, `read and bash`, `read, bash and eval`, `read, bash, … and 4 more tools`.
	const thinFold = foldTools(thin);
	const thinNames = thinFold.rest.length > 0 ? [...thinFold.listed, `另外 ${thinFold.rest.length} 个工具`] : thin;
	const thinProse =
		thinNames.length < 2 ? (thinNames[0] ?? "") : `${thinNames.slice(0, -1).join("、")} 和 ${thinNames.at(-1)}`;
	const heldFold = foldTools(adjusted.byTool);
	const heldRows = heldFold.listed.map(row => ({
		tool: row.tool,
		holdouts: row.holdouts,
		thin: thin.includes(row.tool),
	}));
	if (heldFold.rest.length > 0) {
		heldRows.push({
			tool: OTHER_TOOLS,
			holdouts: heldFold.rest.reduce((sum, row) => sum + row.holdouts, 0),
			thin: heldFold.rest.some(row => thin.includes(row.tool)),
		});
	}
	const overstated = gross.fullSavedTokens > 0 ? 1 - gross.savedTokens / gross.fullSavedTokens : null;

	return (
		<section className="card rise spot-hero" data-stale={stale} aria-label="亮点节省摘要">
			<div className="spot-hero-main">
				<div className="spot-hero-headline">
					<div className="spot-eyebrow">{windowLabel}内的净节省（已扣除裁剪引发的回取）</div>
					<div className="spot-hero-figures">
						<span
							className="spot-hero-value gradient-text"
							title={net.value === null ? undefined : `${formatInteger(net.value)} 个令牌`}
						>
							{net.value === null ? "–" : formatSignedCompact(net.value)}
						</span>
						<span className="spot-hero-unit">令牌</span>
						{netUsd.value !== null && (
							<span
								className="spot-hero-usd"
								data-negative={netUsd.value < 0}
								title="按每次后续请求的缓存费率计算所避免的上下文，减去超出留出基线的回取（按同样方式计价）以及 Spotlight 自身费用"
							>
								{formatSignedCost(netUsd.value)}
							</span>
						)}
					</div>
					{(tokenInterval !== "" || usdInterval !== "") && (
						<div className="spot-hero-interval">
							90% 区间{" "}
							<span className="num">{[tokenInterval, usdInterval].filter(Boolean).join(" · ")}</span>
						</div>
					)}
				</div>
				<div className="spot-hero-aside">
					<p className="spot-hero-note">
						以 pi 在同样调用下未整形时会展示的内容（<code>plain</code>，含内联上限与读取分页）为基准，
						并加回留出结果本身也会产生的回取。{" "}
						{gross.fullSavedTokens > gross.savedTokens && (
							<>
								若按整形读取到的完整输出计算，裁剪会声称节省{" "}
								<s className="spot-struck num">{formatCompact(gross.fullSavedTokens)}</s>，把毛节省高估了{" "}
								{formatShare(overstated)}。{" "}
							</>
						)}
						{gross.widerThanPlain > 0 &&
							`${formatInteger(gross.widerThanPlain)} 条结果比 plain 会展示的更宽：这样展示的裁剪计为损失，被 pi 按 plain 文本截断的结果不计节省。`}
						{gross.estimatedPlain > 0 &&
							`${formatInteger(gross.estimatedPlain)} 条较早的结果按内联上限估算 plain。`}
					</p>
					{thin.length > 0 && (
						<p className="spot-hero-warn" role="note">
							<TriangleAlert size={14} aria-hidden="true" />
							<span>
								{thinProse} 的留出结果少于 {formatInteger(adjusted.minHoldouts)} 条：
								其净节省部分建立在偏薄的基线上。
							</span>
						</p>
					)}
				</div>
			</div>

			<div className="spot-hero-stats">
				<Stat
					size="sm"
					label="毛节省 vs 原始"
					title="对所有被裁剪结果求 Σ(plain − 裁剪后) 令牌；比 plain 展示更多时计为负值"
					value={formatSignedCompact(gross.savedTokens)}
					hint={`占工具输出的 ${formatShare(gross.ofToolOutput)} · ${formatInteger(gross.shaped)}/${formatInteger(gross.results)} 条结果被裁剪`}
				/>
				<Stat
					size="sm"
					label="超出基线的回取"
					title="超出留出结果（完整展示）本来也会回取的令牌数，按工具和 plain 是否截断分别计算；下方为 90% 区间"
					value={adjusted.excessTokens.value === null ? "–" : formatSignedCompact(-adjusted.excessTokens.value)}
					hint={
						<>
							在回取的 {formatCompact(clawback.tokens)} 之中
							{adjusted.excessTokens.lo !== null && adjusted.excessTokens.hi !== null && (
								<>
									{" "}
									<span className="dim">
										·{" "}
										<span className="spot-nowrap">
											90% {formatInterval(adjusted.excessTokens, formatCompact)}
										</span>
									</span>
								</>
							)}
						</>
					}
				/>
				<Stat
					size="sm"
					label="留出样本"
					title={`本会被裁剪、但随机完整展示的结果：每个工具的基线（少于 ${adjusted.minHoldouts} 条视为偏薄）`}
					value={formatInteger(stats.holdouts)}
					hint={
						<span className="spot-hero-tools">
							{heldRows.map(row => (
								<span
									key={row.tool}
									data-thin={row.thin}
									title={
										row.tool === OTHER_TOOLS
											? heldFold.rest.map(rest => `${rest.tool} ${formatInteger(rest.holdouts)}`).join(", ")
											: row.thin
												? `${row.tool}：留出少于 ${adjusted.minHoldouts} 条`
												: undefined
									}
								>
									{row.tool} <span className="num">{formatInteger(row.holdouts)}</span>
									{row.thin && <TriangleAlert size={11} aria-label="基线偏薄" />}
								</span>
							))}
						</span>
					}
				/>
				<Stat
					size="sm"
					label="无评分裁剪"
					title="随机跳过 Spotlight 时由无评分兜底规则产生的裁剪：Spotlight 评分带来的增量即两者之差"
					value={formatInteger(stats.scoreFree)}
					hint="未使用 Spotlight 的对照裁剪"
				/>
				<Stat
					size="sm"
					label="会话"
					value={formatInteger(stats.sessions)}
					hint="实验会话，全部已整形"
				/>
			</div>
		</section>
	);
}
