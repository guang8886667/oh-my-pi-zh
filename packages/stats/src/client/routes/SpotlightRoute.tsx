import { ScanSearch } from "lucide-react";
import { useState } from "react";
import { getSpotlightDashboardStats } from "../api";
import { useQuery } from "../data/query";
import { rangeMeta } from "../data/range";
import { Compounding } from "../spotlight/Compounding";
import { Coverage } from "../spotlight/Coverage";
import { Economics } from "../spotlight/Economics";
import { FetchBack, FetchBackGaps } from "../spotlight/FetchBack";
import { SpotlightHero } from "../spotlight/Hero";
import { Overhead } from "../spotlight/Overhead";
import { Ranking } from "../spotlight/Ranking";
import { ResultsFeed } from "../spotlight/ResultsFeed";
import { SavingsOverTime, WhereSavingsWent } from "../spotlight/Savings";
import { ShareTrend } from "../spotlight/ShareTrend";
import { Steps } from "../spotlight/Steps";
import { TimeCost } from "../spotlight/TimeCost";
import type { SpotlightAgentScope, TimeRange } from "../types";
import { Card, ChartSkeleton, PageHeader, QueryView, Segmented } from "../ui";
import "../spotlight/spotlight.css";

export interface SpotlightRouteProps {
	active: boolean;
	range: TimeRange;
}

const AGENT_OPTIONS = [
	{ value: "all", label: "全部", title: "所有实验会话，包括子代理与顾问" },
	{ value: "main", label: "主代理", title: "由你驱动的会话：仅主代理" },
	{ value: "subagent", label: "子代理", title: "由任务工具派生的会话" },
] as const;

/** Prose for the scope in empty states ("main-agent "). */
const AGENT_SCOPE_PROSE: Record<SpotlightAgentScope, string> = { all: "", main: "主代理", subagent: "子代理" };

/** The page reads as four questions, in order; each heading opens the cards that answer one. */
function SectionHeading({ id, title, children }: { id: string; title: string; children: string }) {
	return (
		<header className="spot-section rise" id={id}>
			<h2 className="spot-section-title">{title}</h2>
			<p className="spot-section-copy">{children}</p>
		</header>
	);
}

export function SpotlightRoute({ active, range }: SpotlightRouteProps) {
	// Every experiment session shapes, subagents included; scoping keeps their very different workloads apart.
	const [agent, setAgent] = useState<SpotlightAgentScope>("all");
	const stats = useQuery(
		["spotlight", range, agent],
		({ signal }) => getSpotlightDashboardStats(range, agent, signal),
		{ enabled: active },
	);
	const meta = rangeMeta(range);
	const experimentStart = stats.data?.experimentStart ?? null;

	return (
		<div className="page spot-page">
			<PageHeader
				title="亮点"
				description={`${meta.windowLabel}内，对工具输出做整形处理后节省的开销（与 pi 未整形时的展示相比），并扣除因裁剪导致代理重新抓取而多花的成本。`}
				actions={<Segmented aria-label="会话" options={AGENT_OPTIONS} value={agent} onChange={setAgent} />}
			/>

			<QueryView
				query={stats}
				skeleton={<ChartSkeleton height={220} />}
				isEmpty={data => data.sessions === 0 && data.recent.length === 0}
				empty={
					<Card>
						<div className="spot-empty">
							<span className="spot-empty-icon" aria-hidden="true">
								<ScanSearch size={20} />
							</span>
							<h2 className="spot-empty-title">
								{experimentStart === null
									? "亮点实验尚未运行"
									: `${AGENT_SCOPE_PROSE[agent]}在 ${meta.windowLabel} 内没有实验会话`}
							</h2>
							<p className="spot-empty-hint">
								{experimentStart === null ? (
									<>
										在设置中打开 <code>spotlight.experiment.enabled</code>，或设置{" "}
										<code>PI_SPOTLIGHT_EXPERIMENT=1</code>。启用后每个会话都会对工具输出做整形，并随机留出一部分
										结果保持原样作为对照；此页面会持续统计这些裁剪在你工作时节省了多少。
									</>
								) : agent === "all" ? (
									"试试更长的时间范围，或启用实验后开始一个新会话。"
								) : (
									"试试更长的时间范围，或切换到“全部”会话。"
								)}
							</p>
						</div>
					</Card>
				}
			>
				{data => (
					<>
						<SpotlightHero stats={data} windowLabel={meta.windowLabel} stale={stats.stale} />

						<SectionHeading id="spot-saved" title="节省了什么">
							节省来自哪里、重新抓取又拿回了多少，以及后续请求不再携带的内容。
						</SectionHeading>
						<div className="grid grid-main-side">
							<SavingsOverTime stats={data} range={range} stale={stats.stale} />
							<WhereSavingsWent stats={data} stale={stats.stale} />
						</div>
						<Compounding stats={data} active={active} stale={stats.stale} />
						<ShareTrend stats={data} range={range} stale={stats.stale} />

						<SectionHeading id="spot-cost" title="付出了什么代价">
							代理耗时、亮点带来的延迟与失败，以及整形后的会话是否变差。
						</SectionHeading>
						<TimeCost stats={data} stale={stats.stale} />
						<Overhead stats={data} stale={stats.stale} />

						<SectionHeading id="spot-work" title="亮点是否真的起了作用？">
							它的热度图能否找到代理需要的行，以及它的裁剪被回补的比例是否低于不启用时的裁剪。
						</SectionHeading>
						<Ranking stats={data} stale={stats.stale} />
						<FetchBack stats={data} stale={stats.stale} />
						<FetchBackGaps stats={data} stale={stats.stale} />

						<SectionHeading id="spot-tune" title="该调哪里">
							哪些步骤、尺寸和工具收益最高，以及哪些工具尚未被亮点整形。
						</SectionHeading>
						<Steps stats={data} stale={stats.stale} />
						<Economics stats={data} stale={stats.stale} />
						<Coverage stats={data} stale={stats.stale} />
						<ResultsFeed rows={data.recent} stale={stats.stale} />
					</>
				)}
			</QueryView>
		</div>
	);
}
