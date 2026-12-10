import { RefreshCw } from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { formatInteger } from "../data/formatters";
import { useLiveStatus } from "../data/live";
import { Dot } from "../ui";

/** Topbar ingest status; click to sync now. */
export function LiveChip() {
	const { sync, indexingHours, connected, requestSync } = useLiveStatus();
	const now = useNow(sync.phase === "idle" ? 15_000 : null);

	let body: ReactNode;
	let title: string;
	if (!connected) {
		body = (
			<>
				<Dot tone="warn" />
				<span>重新连接中</span>
			</>
		);
		title = "与统计服务器的实时连接已断开，正在重试";
	} else if (sync.phase === "syncing") {
		body = (
			<>
				<RefreshCw size={13} className="spin" />
				<span>同步中</span>
				{sync.total > 0 && (
					<span className="live-chip-count">
						{formatInteger(sync.current)}/{formatInteger(sync.total)}
					</span>
				)}
			</>
		);
		title = "正在导入会话文件";
	} else if (sync.phase === "error") {
		body = (
			<>
				<Dot tone="bad" />
				<span>同步失败</span>
			</>
		);
		title = `${sync.error ?? "同步失败"} —— 点击重试`;
	} else if (indexingHours > INDEXING_VISIBLE_HOURS) {
		body = (
			<>
				<RefreshCw size={13} className="spin" />
				<span>建立索引</span>
				<span className="live-chip-count">剩余 {formatInteger(indexingHours)} 小时</span>
			</>
		);
		title = "正在构建按小时汇总；较早的时间范围会逐步补齐";
	} else {
		body = (
			<>
				<Dot tone="live" pulse />
				<span>实时</span>
				{sync.lastSyncedAt !== null && <span className="live-chip-count">{ago(now - sync.lastSyncedAt)}</span>}
			</>
		);
		title = "点击立即同步会话文件";
	}

	return (
		<button
			type="button"
			className="live-chip"
			onClick={requestSync}
			disabled={sync.phase === "syncing"}
			title={title}
		>
			{body}
		</button>
	);
}

/** A handful of dirty hours is normal live churn; only a real backlog is worth showing. */
const INDEXING_VISIBLE_HOURS = 24;

function useNow(intervalMs: number | null): number {
	const [now, setNow] = useState(Date.now);
	useEffect(() => {
		if (intervalMs === null) return;
		setNow(Date.now());
		const timer = setInterval(() => setNow(Date.now()), intervalMs);
		return () => clearInterval(timer);
	}, [intervalMs]);
	return now;
}

function ago(ms: number): string {
	const s = Math.max(0, Math.round(ms / 1000));
	if (s < 45) return "刚刚";
	const m = Math.round(s / 60);
	if (m < 60) return `${m} 分钟前`;
	const h = Math.round(m / 60);
	return h < 24 ? `${h} 小时前` : `${Math.round(h / 24)} 天前`;
}
