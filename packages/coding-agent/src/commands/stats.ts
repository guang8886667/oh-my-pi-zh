/**
 * View usage statistics or report composer prediction acceptance.
 */

import { formatPercent } from "@oh-my-pi/pi-utils";
import { Command, Flags } from "@oh-my-pi/pi-utils/cli";
import { statsHelp as commandHelp } from "../cli/command-help";
import type { StatsCommandArgs } from "../cli/stats-cli";
import * as statsCli from "../cli/stats-cli";
import { readPredictionCounts } from "../session/session-index";
import { initTheme } from "../ui/theme/service";

export default class Stats extends Command {
	static description = commandHelp.description;
	static flags = {
		port: Flags.integer({ char: "p", description: "统计面板服务端口", default: 3847 }),
		host: Flags.string({ description: "绑定的地址", default: "127.0.0.1" }),
		json: Flags.boolean({ char: "j", description: "以 JSON 输出统计", default: false }),
		summary: Flags.boolean({ char: "s", description: "在终端打印摘要", default: false }),
		predictions: Flags.boolean({ description: "统计已记录的输入预测候选的接受率" }),
	};

	async run(): Promise<void> {
		const { flags } = await this.parse(Stats);
		if (flags.predictions) {
			const { offered, accepted } = readPredictionCounts();
			const acceptanceRate = offered === 0 ? null : accepted / offered;
			if (flags.json) {
				console.log(JSON.stringify({ offered, accepted, acceptanceRate }));
			} else if (acceptanceRate === null) {
				console.log("暂无输入预测记录。");
			} else {
				console.log(
					`输入预测接受率：${formatPercent(acceptanceRate)}（${offered} 个候选中接受了 ${accepted} 个）`,
				);
			}
			return;
		}

		const cmd: StatsCommandArgs = {
			port: flags.port,
			host: flags.host ?? "127.0.0.1",
			json: flags.json,
			summary: flags.summary,
		};

		initTheme();
		await statsCli.runStatsCommand(cmd);
	}
}
