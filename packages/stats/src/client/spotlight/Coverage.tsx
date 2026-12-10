import { BarList, Legend, ShareBar } from "../charts";
import { formatCompact, formatInteger } from "../data/formatters";
import type { SpotlightDashboardStats } from "../types";
import { Badge, Card } from "../ui";
import { foldTools, formatShare } from "./meta";

const SHAPED_COLOR = "var(--spot-applied)";
const UNSHAPED_COLOR = "var(--spot-unshaped)";

/** Which tools' output the models of experiment sessions saw, shaped and not: where shaping could reach next. */
export function Coverage({ stats, stale }: { stats: SpotlightDashboardStats; stale: boolean }) {
	const rows = [...stats.coverage].sort((a, b) => b.tokens - a.tokens);
	const { listed, rest } = foldTools(rows);
	let shaped = 0;
	let unshaped = 0;
	for (const row of rows) {
		if (row.shaped) shaped += row.share;
		else unshaped += row.share;
	}
	const items = listed.map(row => ({
		key: row.tool,
		label: (
			<>
				<span className="spot-coverage-tool">{row.tool}</span>
				{row.shaped && <Badge>已整形</Badge>}
				<span className="dim num">{formatInteger(row.calls)} 次调用</span>
			</>
		),
		value: row.share,
		display: `${formatShare(row.share)} · ${formatCompact(row.tokens)}`,
		color: row.shaped ? SHAPED_COLOR : UNSHAPED_COLOR,
	}));
	if (rest.length > 0) {
		let share = 0;
		let tokens = 0;
		let calls = 0;
		for (const row of rest) {
			share += row.share;
			tokens += row.tokens;
			calls += row.calls;
		}
		items.push({
			key: "\u0000rest",
			label: (
				<>
					<span className="spot-coverage-tool">
						另外 {formatInteger(rest.length)} 个工具
					</span>
					<span className="dim num">{formatInteger(calls)} 次调用</span>
				</>
			),
			value: share,
			display: `${formatShare(share)} · ${formatCompact(tokens)}`,
			color: rest.some(row => row.shaped) ? SHAPED_COLOR : UNSHAPED_COLOR,
		});
	}

	return (
		<Card
			index={5}
			title="尚未整形"
			description="实验会话中模型看到的工具输出占比（按工具）：未整形的部分是下一步可覆盖的空间"
			actions={
				<Legend
					items={[
						{ key: "shaped", label: "已整形", color: SHAPED_COLOR },
						{ key: "unshaped", label: "未整形", color: UNSHAPED_COLOR },
					]}
				/>
			}
			stale={stale}
			footer="令牌数按工具结果字符数 ÷ 4 估算，统计范围内实验会话；某工具在范围内有任意结果被实验评估，即视为已整形。"
		>
			{rows.length === 0 ? (
				<div className="empty">该时间范围内没有工具输出。</div>
			) : (
				<div className="spot-coverage">
					<div className="spot-coverage-summary">
						<div className="spot-coverage-headline">
							<span className="num">{formatShare(unshaped)}</span> 的工具输出来自本时间范围内实验未整形的工具
						</div>
						<ShareBar
							height={8}
							segments={[
								{ key: "shaped", label: "已整形", value: shaped, color: SHAPED_COLOR },
								{ key: "unshaped", label: "未整形", value: unshaped, color: UNSHAPED_COLOR },
							]}
						/>
					</div>
					<BarList items={items} />
				</div>
			)}
		</Card>
	);
}
