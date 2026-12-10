import { Legend } from "../charts";
import { formatElapsed, formatInteger } from "../data/formatters";
import type { SpotlightDashboardStats } from "../types";
import { Card } from "../ui";
import { formatShare } from "./meta";

const LEGEND = [
	{ key: "fetch", label: "回取轮次", color: "var(--spot-turns)" },
	{ key: "shape", label: "整形", color: "var(--spot-cost)" },
];

/** Share of the experiment's agent time spent on requests that only fetched cut output back, and on shaping. */
export function TimeCost({ stats, stale }: { stats: SpotlightDashboardStats; stale: boolean }) {
	const row = stats.timeCost;
	const fetchShare = row.agentMs > 0 ? row.fetchBackMs / row.agentMs : 0;
	const shapeShare = row.agentMs > 0 ? row.shapeMs / row.agentMs : 0;
	// Shares are a few percent: scale the bars to the total (with headroom) so they stay readable.
	const top = fetchShare + shapeShare;
	const scale = top > 0 ? top * 1.15 : 1;
	const fetchWidth = (fetchShare / scale) * 100;
	const shapeWidth = (shapeShare / scale) * 100;

	return (
		<Card
			index={3}
			title="时间成本"
			description="实验会话模型时间中，用于仅回取被裁剪输出的请求的占比，加上工具调用整形耗时"
			actions={<Legend items={LEGEND} />}
			stale={stale}
			footer={`模型时间为实验会话所有请求耗时之和。回取轮次指每次工具调用都在回取被裁剪隐藏输出的请求；整形为工具调用用于整形的挂钟时间（含 Spotlight 自身请求与留出结果）。柱子按模型时间的 ${formatShare(scale)} 缩放。`}
		>
			{row.agentMs === 0 ? (
				<div className="empty">该时间范围内没有实验请求。</div>
			) : (
				<ul className="spot-time">
					<li className="spot-time-row">
						<span className="spot-time-label">已整形会话</span>
						<span className="spot-time-track" aria-hidden="true">
							<span
								className="spot-time-fill"
								style={{ width: `${fetchWidth}%`, background: "var(--spot-turns)" }}
							/>
							<span
								className="spot-time-fill"
								style={{ width: `${shapeWidth}%`, background: "var(--spot-cost)" }}
							/>
						</span>
						<span className="spot-time-share num">{formatShare(top)}</span>
						<span className="spot-time-detail">
							<span className="num">{formatElapsed(row.fetchBackMs)}</span>，共{" "}
							<span className="num">{formatInteger(row.fetchBackTurns)}</span>{" "}
							个轮次 · 整形{" "}
							<span className="num">{formatElapsed(row.shapeMs)}</span>
							<span className="dim">
								，总计 <span className="num">{formatElapsed(row.agentMs)}</span>
							</span>
						</span>
					</li>
				</ul>
			)}
		</Card>
	);
}
