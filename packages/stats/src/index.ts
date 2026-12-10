#!/usr/bin/env bun

import { parseArgs } from "node:util";
import { formatDuration, formatNumber, formatPercent, normalizePremiumRequests } from "@oh-my-pi/pi-utils";
import chalk from "@oh-my-pi/pi-utils/chalk";
import { formatErrorRate } from "./client/data/formatters";
import { getDashboardStats, getTotalMessageCount, syncAllSessions } from "./aggregator";
import { closeDb } from "./db";
import { refreshRollups } from "./rollup";
import { formatStatsDashboardUrl, startServer } from "./server";

export {
	getDashboardStats,
	getToolDashboardStats,
	getTotalMessageCount,
	type SyncOptions,
	type SyncProgress,
	smokeTestSyncWorker,
	syncAllSessions,
} from "./aggregator";
export { closeDb } from "./db";
export { refreshRollups } from "./rollup";
export type { StatsJudge, StatsJudgeProvider } from "./frustration";
export { getGainDashboardStats } from "./gain-aggregator";
export { formatStatsDashboardUrl, type StartServerOptions, setStatsCloseHandler, startServer } from "./server";
export type {
	GainDashboardStats,
	GainSource,
	GainSourceTotals,
	GainTimeSeriesPoint,
	SpotlightAgentScope,
	SpotlightDashboardStats,
	SpotlightSessionContext,
} from "./shared-types";
export {
	getSpotlightDashboardStats,
	getSpotlightSessionContext,
	smokeTestSpotlightWorker,
} from "./spotlight-aggregator";
export type {
	AggregatedStats,
	DashboardStats,
	FolderStats,
	MessageStats,
	ModelPerformancePoint,
	ModelStats,
	ModelTimeSeriesPoint,
	TimeSeriesPoint,
	ToolDashboardStats,
	ToolModelStats,
	ToolTimeSeriesPoint,
	ToolUsageStats,
} from "./types";

/** Format an API-equivalent estimate in dollars, or N/A for unpriced usage. */
function formatCost(n: number, unpricedRequests = 0): string {
	if (n === 0 && unpricedRequests > 0) return "不适用";
	if (n < 0.01) return `$${n.toFixed(4)}`;
	if (n < 1) return `$${n.toFixed(3)}`;
	return `$${n.toFixed(2)}`;
}

/**
 * Print the dashboard summary to the console. Shared by `omp stats --summary`
 * and the standalone `omp-stats --sync`.
 */
export async function printStatsSummary(): Promise<void> {
	const stats = await getDashboardStats();
	const { overall, byModel, byFolder } = stats;

	console.log(chalk.bold("\n=== AI 用量统计 ===\n"));

	console.log(chalk.bold("总览："));
	console.log(`  请求：${formatNumber(overall.totalRequests)}（${formatNumber(overall.failedRequests)} 个错误）`);
	console.log(`  错误率：${formatErrorRate(overall.errorRate)}`);
	console.log(`  令牌总数：${formatNumber(overall.totalInputTokens + overall.totalOutputTokens)}`);
	console.log(`  输入令牌：${formatNumber(overall.totalInputTokens)}`);
	console.log(`  输出令牌：${formatNumber(overall.totalOutputTokens)}`);
	console.log(`  缓存命中率：${formatPercent(overall.cacheRate)}`);
	console.log(`  缓存节省：${formatPercent(overall.cacheSavings)}`);
	console.log(`  API 等价估算：${formatCost(overall.totalCost, overall.unpricedRequests)}`);
	console.log(`  高级请求：${formatNumber(normalizePremiumRequests(overall.totalPremiumRequests ?? 0))}`);
	if (overall.totalAiuNano !== null) {
		console.log(`  AI 点数（服务端报告）：${(overall.totalAiuNano / 1e9).toFixed(2)}`);
	}
	console.log(`  平均耗时：${overall.avgDuration !== null ? formatDuration(overall.avgDuration) : "-"}`);
	console.log(`  平均首字延迟：${overall.avgTtft !== null ? formatDuration(overall.avgTtft) : "-"}`);
	if (overall.avgTokensPerSecond !== null) {
		console.log(`  平均令牌/秒：${overall.avgTokensPerSecond.toFixed(1)}`);
	}

	if (byModel.length > 0) {
		console.log(chalk.bold("\n按模型（API 等价估算）："));
		for (const m of byModel.slice(0, 10)) {
			console.log(
				`  ${m.model}：${formatNumber(m.totalRequests)} 次请求，${formatCost(m.totalCost, m.unpricedRequests)}，缓存命中率 ${formatPercent(m.cacheRate)}，缓存节省 ${formatPercent(m.cacheSavings)}`,
			);
		}
	}

	if (byFolder.length > 0) {
		console.log(chalk.bold("\n按目录（API 等价估算）："));
		for (const f of byFolder.slice(0, 10)) {
			console.log(
				`  ${f.folder}：${formatNumber(f.totalRequests)} 次请求，${formatCost(f.totalCost, f.unpricedRequests)}`,
			);
		}
	}

	console.log("");
}

/** Parsed arguments for the standalone `omp-stats` entry point. */
export interface StandaloneStatsArgs {
	port: number;
	host: string;
	json: boolean;
	sync: boolean;
	help: boolean;
}

/** Parse the standalone `omp-stats` arguments used by the production entry point. */
export function parseStandaloneStatsArgs(args: string[]): StandaloneStatsArgs {
	const { values } = parseArgs({
		args,
		options: {
			port: { type: "string", short: "p", default: "3847" },
			host: { type: "string", default: "127.0.0.1" },
			json: { type: "boolean", short: "j", default: false },
			sync: { type: "boolean", short: "s", default: false },
			help: { type: "boolean", short: "h", default: false },
		},
		allowPositionals: true,
	});
	return {
		port: parseInt(values.port || "3847", 10),
		host: values.host || "127.0.0.1",
		json: values.json ?? false,
		sync: values.sync ?? false,
		help: values.help ?? false,
	};
}

/**
 * Main CLI entry point.
 */
async function main(): Promise<void> {
	const values = parseStandaloneStatsArgs(process.argv.slice(2));

	if (values.help) {
		console.log(`
omp-stats - AI 用量统计面板

用法：
  omp-stats [options]

选项：
  -p, --port <port>  面板服务端口（默认：3847）
  --host <host>       绑定地址（默认：127.0.0.1）
  -j, --json         以 JSON 输出统计后退出
  -s, --sync         同步会话文件并显示摘要
  -h, --help         显示本帮助

示例：
  omp-stats                # 启动面板服务
  omp-stats --json         # 以 JSON 打印统计
  omp-stats --host 0.0.0.0 # 显式监听所有 IPv4 网卡
  omp-stats --sync         # 同步并显示摘要
`);
		return;
	}

	try {
		if (!values.json && !values.sync) {
			// The dashboard ingests sessions in the background and streams progress to the page.
			const { port: actualPort } = await startServer(values.port, values.host);
			console.log(`面板地址：${formatStatsDashboardUrl(values.host, actualPort)}`);
			console.log("按 Ctrl+C 停止\n");
			process.on("SIGINT", () => {
				console.log("\n正在关闭…");
				closeDb();
				process.exit(0);
			});
			return;
		}

		// One-shot reports need fully ingested, fully rolled-up data before printing.
		const tty = process.stderr.isTTY === true;
		process.stderr.write("正在同步会话文件…\n");
		let lastWidth = 0;
		let lastRender = 0;
		const { processed, files } = await syncAllSessions({
			onProgress: event => {
				if (!tty) return;
				const now = Date.now();
				if (event.current < event.total && now - lastRender < 33) return;
				lastRender = now;
				const marker = "/sessions/";
				const idx = event.sessionFile.indexOf(marker);
				const short = idx >= 0 ? event.sessionFile.slice(idx + marker.length) : event.sessionFile;
				const pct = ((event.current / event.total) * 100).toFixed(0).padStart(3, " ");
				const line = `[${event.current}/${event.total}] ${pct}%  ${short}`;
				const columns = process.stderr.columns ?? 120;
				const clipped = line.length > columns - 1 ? `${line.slice(0, columns - 2)}\u2026` : line;
				process.stderr.write(`\r${clipped.padEnd(lastWidth)}`);
				lastWidth = clipped.length;
			},
		});
		if (tty && lastWidth > 0) process.stderr.write(`\r${" ".repeat(lastWidth)}\r`);
		await refreshRollups();
		const total = await getTotalMessageCount();
		process.stderr.write(`已从 ${files} 个文件同步 ${processed} 条新记录（共 ${total} 条）\n\n`);

		if (values.json) {
			console.log(JSON.stringify(await getDashboardStats(), null, 2));
		} else {
			await printStatsSummary();
		}
	} catch (error) {
		console.error("错误：", error);
		closeDb();
		process.exit(1);
	}
}

// Run if executed directly
if (import.meta.main) {
	main();
}
