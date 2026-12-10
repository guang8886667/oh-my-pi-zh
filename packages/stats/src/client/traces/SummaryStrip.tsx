/**
 * Headline tiles for one trace: wall time split into model/tool/idle, then
 * turns, requests, tool calls, agents, tokens, cost.
 */

import { formatCompact, formatElapsed, formatEstimatedCost, formatInteger, formatPercent } from "../data/formatters";
import type { TraceSummary } from "../types";
import { Stat, StatGrid } from "../ui";

export interface SummaryStripProps {
	summary: TraceSummary;
}

export function SummaryStrip({ summary }: SummaryStripProps) {
	const share = (ms: number) => (summary.wallMs > 0 ? `占总耗时 ${formatPercent(ms / summary.wallMs)}` : undefined);
	return (
		<StatGrid min={112}>
			<Stat size="sm" label="总耗时" value={formatElapsed(summary.wallMs)} />
			<Stat size="sm" label="模型耗时" value={formatElapsed(summary.modelMs)} hint={share(summary.modelMs)} />
			<Stat size="sm" label="工具耗时" value={formatElapsed(summary.toolMs)} hint={share(summary.toolMs)} />
			<Stat size="sm" label="空闲" value={formatElapsed(summary.idleMs)} hint={share(summary.idleMs)} />
			<Stat size="sm" label="轮次" value={formatInteger(summary.turns)} />
			<Stat
				size="sm"
				label="请求"
				value={formatInteger(summary.requests)}
				hint={`${formatInteger(summary.toolCalls)} 次工具调用`}
			/>
			<Stat size="sm" label="代理" value={formatInteger(summary.subagents)} />
			<Stat size="sm" label="令牌" value={formatCompact(summary.totalTokens)} />
			<Stat size="sm" label="花费" value={formatEstimatedCost(summary.costTotal, summary.unpricedRequests)} />
		</StatGrid>
	);
}
