/**
 * Detail drawer for a selected trace span. Loads the full journal entry on
 * demand (live API or embedded snapshot) and renders per-kind detail: model usage grid
 * + text blocks, tool args/result, user text, subagent task text.
 */

import { toError } from "@oh-my-pi/pi-utils/type-guards";
import { Check, Copy, X } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { getSessionEntryDetail } from "../api";
import { formatDurationMs, formatInteger } from "../data/formatters";
import type { TraceSpan, TraceTrack } from "../types";
import { Badge, Drawer, type DrawerProps, ErrorState, JsonBlock, KeyValues, Skeleton } from "../ui";

export type TraceEntryLoader = (file: string, entryId: string, signal: AbortSignal) => Promise<{ entry: unknown }>;

export interface SpanDrawerProps {
	span: TraceSpan | null;
	track: TraceTrack | null;
	onClose: () => void;
	/** Selects the first span of the given child track ("open child track"). */
	onOpenChildTrack?: (childTrackId: string) => void;
	loadEntry?: TraceEntryLoader;
	inline?: boolean;
	onNavigate?: (trackId: string, entryId: string) => void;
}

/** Loose structural view of a fetched journal entry (validated field-by-field). */
interface EntryDetailView {
	message?: {
		role?: string;
		content?: unknown;
		usage?: {
			input?: number;
			output?: number;
			cacheRead?: number;
			cacheWrite?: number;
			totalTokens?: number;
			cost?: { total?: number };
		};
		model?: string;
		provider?: string;
		stopReason?: string;
		errorMessage?: string;
		duration?: number;
		ttft?: number;
		toolName?: string;
		isError?: boolean;
		details?: unknown;
	};
}

function textBlocks(content: unknown): Array<{ kind: string; text: string }> {
	const blocks: Array<{ kind: string; text: string }> = [];
	if (typeof content === "string") {
		if (content.trim()) blocks.push({ kind: "text", text: content });
		return blocks;
	}
	if (!Array.isArray(content)) return blocks;
	for (const block of content) {
		if (!block || typeof block !== "object" || !("type" in block)) continue;
		if ((block.type === "text" || block.type === "thinking") && "text" in block && typeof block.text === "string") {
			blocks.push({ kind: String(block.type), text: block.text });
		}
	}
	return blocks;
}

function InlineSpanDetail({ title, subtitle, actions, onClose, children }: DrawerProps) {
	return (
		<section className="traces-inline-detail" aria-label="所选跨度详情">
			<header className="drawer-header">
				<div className="drawer-titles">
					<h2 className="drawer-title">{title}</h2>
					{subtitle !== undefined && <div className="drawer-subtitle">{subtitle}</div>}
				</div>
				{actions}
				<button type="button" className="btn" data-icon="true" onClick={onClose} aria-label="关闭跨度详情">
					<X size={16} />
				</button>
			</header>
			<div className="drawer-body">{children}</div>
		</section>
	);
}

export function SpanDrawer({
	span,
	track,
	onClose,
	onOpenChildTrack,
	loadEntry = getSessionEntryDetail,
	inline = false,
	onNavigate,
}: SpanDrawerProps) {
	const [entry, setEntry] = useState<unknown>(null);
	const [loading, setLoading] = useState(false);
	const [error, setError] = useState<Error | null>(null);
	const [copied, setCopied] = useState(false);
	const copyResetRef = useRef<number>(0);

	useEffect(() => {
		setEntry(null);
		setError(null);
		setCopied(false);
		setLoading(false);
		if (!span || !track || !span.entryId) return;
		setLoading(true);
		const controller = new AbortController();
		loadEntry(track.file, span.entryId, controller.signal)
			.then(data => {
				if (!controller.signal.aborted) setEntry(data.entry);
			})
			.catch(err => {
				if (controller.signal.aborted) return;
				setError(toError(err));
			})
			.finally(() => {
				if (!controller.signal.aborted) setLoading(false);
			});
		return () => controller.abort();
	}, [span, track, loadEntry]);

	useEffect(() => () => window.clearTimeout(copyResetRef.current), []);

	if (!span) return null;

	const handleCopy = async () => {
		try {
			await navigator.clipboard.writeText(JSON.stringify(entry ?? span, null, 2));
			setCopied(true);
			window.clearTimeout(copyResetRef.current);
			copyResetRef.current = window.setTimeout(() => setCopied(false), 1500);
		} catch {
			// Clipboard unavailable (permissions); leave the button state as-is.
		}
	};

	// Boundary view: server returns opaque journal JSON, fields re-checked below.
	const view: EntryDetailView = entry && typeof entry === "object" ? (entry as EntryDetailView) : {};
	const msg = view.message;
	const usage = msg?.usage;

	const metrics: Array<{ key: string; label: ReactNode; value: ReactNode }> = [
		{
			key: "duration",
			label: "耗时",
			value: (
				<span className="num">
					{formatDurationMs(span.end - span.start)}
					{span.unterminated && <span className="muted"> · 未结束</span>}
				</span>
			),
		},
		{ key: "start", label: "开始", value: <span className="num">{new Date(span.start).toLocaleTimeString()}</span> },
		{ key: "track", label: "轨道", value: <span className="mono">{track?.label ?? "-"}</span> },
	];
	if (span.kind === "model") {
		metrics.push(
			{
				key: "tokens",
				label: "令牌",
				value: <span className="num">{formatInteger(span.tokens ?? 0)}</span>,
			},
			{ key: "cost", label: "花费", value: <span className="num">${(span.cost ?? 0).toFixed(4)}</span> },
			{ key: "ttft", label: "TTFT", value: <span className="num">{formatDurationMs(span.ttft ?? null)}</span> },
			{ key: "model", label: "模型", value: <span className="mono">{msg?.model ?? span.model ?? "-"}</span> },
		);
		if (usage)
			metrics.push({
				key: "split",
				label: "输入 / 输出 / 缓存",
				value: (
					<span className="num">
						{formatInteger(usage.input ?? 0)} / {formatInteger(usage.output ?? 0)} /{" "}
						{formatInteger(usage.cacheRead ?? 0)}
					</span>
				),
			});
		if (msg?.provider)
			metrics.push({ key: "provider", label: "服务商", value: <span className="mono">{msg.provider}</span> });
		if (msg?.stopReason)
			metrics.push({ key: "stop", label: "停止原因", value: <span className="mono">{msg.stopReason}</span> });
	}

	const DetailShell = inline ? InlineSpanDetail : Drawer;

	return (
		<DetailShell
			open
			onClose={onClose}
			title={span.label}
			subtitle={
				<span className="row" style={{ gap: 6 }}>
					<Badge tone={span.isError ? "bad" : "neutral"}>
						{span.isError ? `${span.kind} · 错误` : span.kind}
					</Badge>
				</span>
			}
			actions={
				<button
					type="button"
					className="btn"
					data-variant="ghost"
					data-icon="true"
					onClick={handleCopy}
					aria-label="复制原始 JSON"
					title="复制原始 JSON"
				>
					{copied ? <Check size={15} /> : <Copy size={15} />}
				</button>
			}
		>
			<div className="stack traces-drawer">
				<KeyValues items={metrics} />
				{onNavigate && track && span.entryId && (
					<div>
						<button
							type="button"
							className="btn"
							data-size="sm"
							onClick={() => {
								if (span.entryId) onNavigate(track.id, span.entryId);
							}}
						>
							跳到对话记录
						</button>
					</div>
				)}

				{msg?.errorMessage && (
					<div className="stack" style={{ gap: 6 }}>
						<div className="section-label tone-bad">错误信息</div>
						<pre className="code-block traces-pre">{msg.errorMessage}</pre>
					</div>
				)}

				{span.kind === "subagent" && (
					<div className="stack" style={{ gap: 8 }}>
						{span.detail && (
							<>
								<div className="section-label">任务</div>
								<pre className="code-block traces-pre">{span.detail}</pre>
							</>
						)}
						{span.childTrackId && onOpenChildTrack && (
							<div>
								<button
									type="button"
									className="btn"
									data-size="sm"
									onClick={() => onOpenChildTrack(span.childTrackId ?? "")}
								>
									打开子轨道 <span className="mono">{span.childTrackId}</span>
								</button>
							</div>
						)}
					</div>
				)}

				{span.kind === "tool" && span.detail && (
					<div className="stack" style={{ gap: 6 }}>
						<div className="section-label">参数</div>
						<pre className="code-block traces-pre">{span.detail}</pre>
					</div>
				)}

				{loading && (
					<div className="stack">
						<Skeleton height={80} />
						<Skeleton height={160} />
					</div>
				)}
				{error && <ErrorState error={`加载条目失败：${error.message}`} />}

				{!loading &&
					entry !== null &&
					textBlocks(msg?.content).map((block, index) => (
						<div key={`${block.kind}-${index}`} className="stack" style={{ gap: 6 }}>
							<div className="section-label">{block.kind === "thinking" ? "思考" : "文本"}</div>
							<pre className="code-block traces-pre" data-scroll="true">
								{block.text}
							</pre>
						</div>
					))}

				{!loading && entry !== null && <JsonBlock data={entry} title="原始条目" initialCollapsed={true} />}
			</div>
		</DetailShell>
	);
}
