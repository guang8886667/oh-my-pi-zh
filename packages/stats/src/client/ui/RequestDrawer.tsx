import { GitBranch } from "lucide-react";
import { getRequestDetails } from "../api";
import {
	formatAiCredits,
	formatCost,
	formatDurationMs,
	formatFolder,
	formatInteger,
	formatMessageCost,
	formatRelativeTime,
	formatStopReason,
	formatTimestamp,
	formatTokensPerSecond,
} from "../data/formatters";
import { useQuery } from "../data/query";
import { buildHash, parseHash } from "../data/useHashRoute";
import { type RequestStatus, requestStatus } from "../data/view-models";
import type { RequestDetails } from "../types";
import { Badge, type Tone } from "./Badge";
import { Drawer, KeyValues } from "./Drawer";
import { JsonBlock } from "./JsonBlock";
import { ErrorState, Skeleton } from "./States";
import "./request-drawer.css";

/** Label and tone for each request outcome; shared by the request tables. */
export const REQUEST_STATUS: Record<RequestStatus, { label: string; tone: Tone }> = {
	ok: { label: "成功", tone: "ok" },
	aborted: { label: "已中止", tone: "warn" },
	failed: { label: "失败", tone: "bad" },
};

export interface RequestDrawerProps {
	id: number | null;
	onClose: () => void;
}

/** Full detail sheet for one model request: timing, tokens, cost, ids, error, and the raw session entry. */
export function RequestDrawer({ id, onClose }: RequestDrawerProps) {
	const query = useQuery(["request", id], ({ signal }) => getRequestDetails(id ?? 0, signal), {
		enabled: id !== null,
	});
	// Never show the previous request's payload under a new id.
	const details = query.stale ? null : query.data;
	const status = details ? REQUEST_STATUS[requestStatus(details)] : null;

	return (
		<Drawer
			open={id !== null}
			onClose={onClose}
			width={620}
			title={details ? <span className="mono">{details.model}</span> : "请求"}
			subtitle={
				details ? (
					<>
						{details.provider} ·{" "}
						<span title={formatTimestamp(details.timestamp)}>{formatRelativeTime(details.timestamp)}</span>
					</>
				) : id !== null ? (
					<span className="mono">#{id}</span>
				) : undefined
			}
			actions={
				details && status ? (
					<div className="row" style={{ gap: 6 }}>
						<a
							className="btn"
							data-size="sm"
							data-variant="ghost"
							href={buildHash({
								...parseHash(window.location.hash),
								section: "traces",
								session: details.sessionFile,
							})}
							onClick={onClose}
							title="在调用链视图中打开此请求的会话"
						>
							<GitBranch size={13} /> 调用链
						</a>
						<Badge tone={status.tone}>{status.label}</Badge>
					</div>
				) : undefined
			}
		>
			{details ? (
				<RequestDetailsBody details={details} aborted={requestStatus(details) === "aborted"} />
			) : query.error ? (
				<ErrorState error={query.error} onRetry={query.refetch} />
			) : (
				<div className="stack" style={{ gap: 12 }}>
					<Skeleton height={56} />
					<Skeleton height={120} />
					<Skeleton height={120} />
					<Skeleton height={220} />
				</div>
			)}
		</Drawer>
	);
}

function RequestDetailsBody({ details, aborted }: { details: RequestDetails; aborted: boolean }) {
	const { usage } = details;
	const throughput =
		details.duration !== null && details.duration > 0 && usage.output > 0
			? (usage.output * 1000) / details.duration
			: null;
	// The stats row as ingested, without the session payload shown separately below.
	const { messages, output, ...row } = details;

	return (
		<>
			{details.errorMessage && (
				<section className="request-drawer-error" data-tone={aborted ? "warn" : "bad"} role="note">
					<div className="request-drawer-error-label">{aborted ? "已中止" : "错误"}</div>
					<pre className="request-drawer-error-text">{details.errorMessage}</pre>
				</section>
			)}

			<section>
				<div className="section-label">耗时</div>
				<KeyValues
					items={[
						{ key: "at", label: "开始时间", value: formatTimestamp(details.timestamp) },
						{ key: "duration", label: "耗时", value: formatDurationMs(details.duration) },
						{ key: "ttft", label: "首字延迟", value: formatDurationMs(details.ttft) },
						{ key: "tps", label: "输出令牌/秒", value: formatTokensPerSecond(throughput) },
					]}
				/>
			</section>

			<section>
				<div className="section-label">令牌</div>
				<KeyValues
					items={[
						{ key: "input", label: "未缓存输入", value: formatInteger(usage.input) },
						{ key: "cacheRead", label: "缓存读取", value: formatInteger(usage.cacheRead) },
						{ key: "cacheWrite", label: "缓存写入", value: formatInteger(usage.cacheWrite) },
						{ key: "output", label: "输出", value: formatInteger(usage.output) },
						{ key: "total", label: "总计", value: formatInteger(usage.totalTokens) },
						{
							key: "premium",
							label: "高级请求",
							value: formatInteger(Math.round((usage.premiumRequests ?? 0) * 100) / 100),
						},
						{ key: "aiu", label: "AI 点数", value: formatAiCredits(usage.aiu?.nano) },
					]}
				/>
			</section>

			<section>
				<div className="section-label">API 等价成本</div>
				<KeyValues
					items={[
						{ key: "total", label: "总计", value: formatMessageCost(details, 4) },
						{ key: "input", label: "输入", value: formatCost(usage.cost.input, 4) },
						{ key: "cacheRead", label: "缓存读取", value: formatCost(usage.cost.cacheRead, 4) },
						{ key: "cacheWrite", label: "缓存写入", value: formatCost(usage.cost.cacheWrite, 4) },
						{ key: "output", label: "输出", value: formatCost(usage.cost.output, 4) },
					]}
				/>
			</section>

			<section>
				<div className="section-label">身份信息</div>
				<KeyValues
					items={[
						{ key: "id", label: "请求 ID", value: details.id ?? "–" },
						{ key: "entry", label: "条目 ID", value: details.entryId },
						{ key: "stop", label: "停止原因", value: formatStopReason(details.stopReason) },
						{ key: "api", label: "API", value: details.api },
						{
							key: "project",
							label: "项目",
							value: <span title={details.folder}>{formatFolder(details.folder)}</span>,
						},
					]}
				/>
				<div className="request-drawer-file">
					<span className="kv-key">会话文件</span>
					<span className="kv-value">{details.sessionFile}</span>
				</div>
			</section>

			{output != null && <JsonBlock data={output} title="输出消息" />}
			<JsonBlock data={messages} title="会话条目" initialCollapsed />
			<JsonBlock data={row} title="统计行" initialCollapsed />
		</>
	);
}
