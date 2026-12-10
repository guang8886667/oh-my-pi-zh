import { CornerDownRight, Scissors } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import {
	formatCompact,
	formatCost,
	formatDurationMs,
	formatElapsed,
	formatInteger,
	formatRelativeTime,
	formatTimestamp,
} from "../data/formatters";
import type { SpotlightRecoveryKind, SpotlightResultRow } from "../types";
import { Badge, Card, type Column, Drawer, KeyValues, Table } from "../ui";
import { KindBadge } from "./chips";
import { formatSignedCompact, RECOVERY_KIND, RECOVERY_KINDS, toolIcon } from "./meta";

function rowKey(row: SpotlightResultRow): string {
	return `${row.sessionFile}\u0000${row.toolCallId}`;
}

function NetCell({ value }: { value: number }) {
	return (
		<span className={value < 0 ? "num tone-bad" : value > 0 ? "num tone-ok" : "num"}>
			{formatSignedCompact(value)}
		</span>
	);
}

/** Plain → out with a bar of what survived the cut (would have, when held out). */
function ShrinkCell({ row }: { row: SpotlightResultRow }) {
	const { plainTokens, outTokens } = row;
	const kept = plainTokens > 0 ? Math.min(1, outTokens / plainTokens) : 1;
	return (
		<div
			className="spot-shrink"
			data-holdout={row.holdout}
			title={`plain 会展示 ${formatInteger(plainTokens)} 个令牌，裁剪${row.holdout ? "会展示" : "展示了"} ${formatInteger(outTokens)} 个（整形读取 ${formatInteger(row.inTokens)}）`}
		>
			<span className="num">
				{formatCompact(plainTokens)}
				<span className="dim"> → </span>
				{formatCompact(outTokens)}
			</span>
			<span className="spot-shrink-bar" aria-hidden="true">
				<span className="spot-shrink-kept" style={{ width: `${kept * 100}%` }} />
			</span>
		</div>
	);
}

function kindCounts(row: SpotlightResultRow): [SpotlightRecoveryKind, number][] {
	const counts = new Map<SpotlightRecoveryKind, number>();
	for (const r of row.recoveries) counts.set(r.kind, (counts.get(r.kind) ?? 0) + 1);
	return RECOVERY_KINDS.flatMap(kind => {
		const count = counts.get(kind);
		return count ? [[kind, count]] : [];
	});
}

const COLUMNS: Column<SpotlightResultRow>[] = [
	{
		key: "target",
		header: "结果",
		width: "40%",
		sort: row => row.timestamp,
		render: row => {
			const Icon = toolIcon(row.tool);
			return (
				<div className="spot-result">
					<span className="spot-tool" title={row.tool}>
						<Icon size={14} aria-hidden="true" />
						<span className="sr-only">{row.tool}</span>
					</span>
					<div className="stack spot-result-text">
						<span className="spot-target truncate" title={row.target}>
							{row.target}
						</span>
						<span className="row spot-result-meta">
							{row.holdout && <HoldoutBadge />}
							{row.scoreFree && <ScoreFreeBadge />}
							<span className="dim" title={formatTimestamp(row.timestamp)}>
								{formatRelativeTime(row.timestamp)}
							</span>
						</span>
					</div>
				</div>
			);
		},
	},
	{
		key: "shrink",
		header: "原始 → 输出",
		align: "right",
		sort: row => (row.plainTokens > 0 ? row.outTokens / row.plainTokens : 1),
		title: "pi 未整形时会展示的内容（plain）与裁剪展示的内容；柱为保留下来的比例",
		render: row => <ShrinkCell row={row} />,
	},
	{
		key: "saved",
		header: "节省",
		align: "right",
		sort: row => row.savedTokens,
		render: row =>
			row.holdout ? (
				<span className="spot-would-save" title="留出：裁剪本会节省的量">
					<span className="dim">本会节省 </span>
					<span className="num">{formatSignedCompact(row.savedTokens)}</span>
				</span>
			) : (
				<span className="num">{formatSignedCompact(row.savedTokens)}</span>
			),
	},
	{
		key: "hidden",
		header: "隐藏行",
		align: "right",
		sort: row => row.hiddenLines,
		render: row =>
			row.hiddenLines > 0 ? (
				<span className="num">{formatInteger(row.hiddenLines)}</span>
			) : (
				<span className="dim">–</span>
			),
	},
	{
		key: "recoveries",
		header: "回取",
		sort: row => row.recoveries.length,
		render: row => {
			const counts = kindCounts(row);
			return counts.length === 0 ? (
				<span className="dim" title="没有回取">
					–
				</span>
			) : (
				<span className="row spot-kinds">
					{counts.map(([kind, count]) => (
						<KindBadge key={kind} kind={kind} count={count} />
					))}
				</span>
			);
		},
	},
	{
		key: "net",
		header: "净额",
		align: "right",
		sort: row => row.netTokens,
		title: "节省令牌减去回取隐藏输出的调用令牌",
		render: row =>
			row.holdout ? (
				<span className="dim" title="留出：模型看到完整结果，因此没有节省">
					–
				</span>
			) : (
				<NetCell value={row.netTokens} />
			),
	},
];

function HoldoutBadge() {
	return (
		<span title="随机留出：模型看到原始未裁剪结果">
			<Badge>留出</Badge>
		</span>
	);
}

function ScoreFreeBadge() {
	return (
		<span title="随机跳过 Spotlight：由无评分兜底规则裁剪">
			<Badge>无评分</Badge>
		</span>
	);
}

/** The 60 newest shortened results; a row opens its recovery timeline. */
export function ResultsFeed({ rows, stale }: { rows: readonly SpotlightResultRow[]; stale: boolean }) {
	const [selected, setSelected] = useState<string | null>(null);
	const close = useCallback(() => setSelected(null), []);
	const current = useMemo(() => rows.find(row => rowKey(row) === selected) ?? null, [rows, selected]);

	return (
		<>
			<Card
				index={6}
				title="最近结果"
				description="最新的已裁剪与留出工具结果，以及代理的回取"
				flush
				stale={stale}
				footer="节省 = plain 会展示的内容减去裁剪展示的内容（留出结果按本会裁剪计算，实际不计节省）；回取令牌按回取调用的结果估算（无精确计数时按字符 ÷ 4）。"
			>
				<Table
					rows={rows}
					rowKey={rowKey}
					columns={COLUMNS}
					onRowClick={row => setSelected(rowKey(row))}
					selectedKey={selected}
					limit={15}
					empty={<div className="empty">该时间范围内没有已裁剪或留出的结果。</div>}
				/>
			</Card>
			<RecoveryDrawer row={current} onClose={close} />
		</>
	);
}

function RecoveryDrawer({ row, onClose }: { row: SpotlightResultRow | null; onClose: () => void }) {
	if (row === null) return null;
	const Icon = toolIcon(row.tool);
	const recovered = row.savedTokens - row.netTokens;
	return (
		<Drawer
			open
			onClose={onClose}
			width={600}
			title={
				<span className="spot-drawer-title" title={row.target}>
					{row.target}
				</span>
			}
			subtitle={
				<span className="row spot-drawer-subtitle">
					<Icon size={13} aria-hidden="true" />
					{row.tool}
					{row.holdout && <HoldoutBadge />}
					{row.scoreFree && <ScoreFreeBadge />}
					<span>{formatTimestamp(row.timestamp)}</span>
				</span>
			}
		>
			<div className="spot-drawer-summary">
				<div>
					<div className="spot-eyebrow">{row.holdout ? "本会节省" : "节省"}</div>
					<div className="spot-drawer-figure num">{formatSignedCompact(row.savedTokens)}</div>
				</div>
				<div>
					<div className="spot-eyebrow">回取</div>
					<div className={recovered > 0 ? "spot-drawer-figure num tone-warn" : "spot-drawer-figure num"}>
						{formatCompact(recovered)}
					</div>
				</div>
				<div>
					<div className="spot-eyebrow">净额</div>
					{row.holdout ? (
						<div className="spot-drawer-figure dim" title="留出：模型看到完整结果">
							–
						</div>
					) : (
						<div
							className={
								row.netTokens < 0 ? "spot-drawer-figure num tone-bad" : "spot-drawer-figure num tone-ok"
							}
						>
							{formatSignedCompact(row.netTokens)}
						</div>
					)}
				</div>
			</div>

			<KeyValues
				items={[
					{ key: "plain", label: "plain 会展示", value: formatInteger(row.plainTokens) },
					{ key: "out", label: "输出令牌", value: formatInteger(row.outTokens) },
					{ key: "in", label: "读取的完整输出", value: formatInteger(row.inTokens) },
					{
						key: "hidden",
						label: row.holdout ? "本会隐藏的行" : "隐藏行",
						value: formatInteger(row.hiddenLines),
					},
					{ key: "steps", label: "步骤", value: row.steps.length > 0 ? row.steps.join(" → ") : "–" },
					{ key: "cost", label: "Spotlight 费用", value: formatCost(row.spotlightUsd) },
					{ key: "ms", label: "整形耗时", value: formatDurationMs(row.shapeMs) },
				]}
			/>

			<div>
				<div className="section-label">调用</div>
				<pre className="code-block spot-drawer-call">{row.target}</pre>
			</div>

			<div>
				<div className="section-label">回取时间线</div>
				<ol className="spot-timeline">
					<li className="spot-timeline-item" data-kind={row.holdout ? "holdout" : "cut"}>
						<span className="spot-timeline-node" aria-hidden="true">
							<Scissors size={12} />
						</span>
						<div className="spot-timeline-body">
							<div className="row spot-timeline-head">
								<span className="cell-primary">
									{row.holdout ? "留出：模型看到原始内容" : "已裁剪"}
								</span>
								<span className="dim num">
									{row.holdout && "本会为 "}
									{formatCompact(row.plainTokens)} → {formatCompact(row.outTokens)} 个令牌
									{row.hiddenLines > 0 && `，隐藏 ${formatInteger(row.hiddenLines)} 行`}
								</span>
							</div>
						</div>
					</li>
					{row.recoveries.map(r => (
						<li
							key={r.toolCallId}
							className="spot-timeline-item"
							data-kind={r.kind}
							style={{ "--kind": RECOVERY_KIND[r.kind].color }}
						>
							<span className="spot-timeline-node" aria-hidden="true">
								<CornerDownRight size={12} />
							</span>
							<div className="spot-timeline-body">
								<div className="row spot-timeline-head">
									<KindBadge kind={r.kind} />
									{r.turn && <Badge tone="warn">额外轮次</Badge>}
									<span className="spot-timeline-spacer" />
									<span className="num tone-warn">+{formatCompact(r.tokens)}</span>
								</div>
								<code className="spot-timeline-target" title={r.target}>
									<span className="dim">{r.tool} </span>
									{r.target}
								</code>
								<div className="micro">
									{r.after === 0
										? "下一次调用"
										: `${formatInteger(r.after)} 次调用后`}
									{` · 裁剪后 ${formatElapsed(Math.max(0, r.timestamp - row.timestamp))}`}
								</div>
							</div>
						</li>
					))}
					<li className="spot-timeline-item" data-kind="net">
						<span className="spot-timeline-node" aria-hidden="true" />
						<div className="spot-timeline-body">
							<div className="row spot-timeline-head">
								<span className="cell-primary">
									{row.holdout
										? row.recoveries.length === 0
											? "没有回取"
											: "看到全部仍然回取了更多"
										: row.recoveries.length === 0
											? "没有回取：节省全额保留"
											: "净额"}
								</span>
								<span className="spot-timeline-spacer" />
								{row.holdout ? <span className="dim">不计节省</span> : <NetCell value={row.netTokens} />}
							</div>
						</div>
					</li>
				</ol>
			</div>
		</Drawer>
	);
}
