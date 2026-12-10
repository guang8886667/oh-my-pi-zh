import {
	Activity,
	CircleAlert,
	Coins,
	Cpu,
	FolderGit2,
	Frown,
	LayoutGrid,
	type LucideIcon,
	PlugZap,
	ScanSearch,
	Sparkles,
	SquareChartGantt,
	Wrench,
} from "lucide-react";

export type DashboardSection =
	| "overview"
	| "models"
	| "providers"
	| "costs"
	| "requests"
	| "errors"
	| "traces"
	| "tools"
	| "frustration"
	| "projects"
	| "gain"
	| "spotlight";

export interface NavItem {
	id: DashboardSection;
	label: string;
	icon: LucideIcon;
	/** Second key of the `g <key>` jump shortcut. */
	hotkey: string;
}

export interface NavGroup {
	heading: string;
	items: readonly NavItem[];
}

/** Sidebar structure; the order here is the order on screen. */
export const NAV: readonly NavGroup[] = [
	{
		heading: "用量",
		items: [
			{ id: "overview", label: "概览", icon: LayoutGrid, hotkey: "o" },
			{ id: "models", label: "模型", icon: Cpu, hotkey: "m" },
			{ id: "providers", label: "服务商", icon: PlugZap, hotkey: "p" },
			{ id: "costs", label: "成本", icon: Coins, hotkey: "c" },
		],
	},
	{
		heading: "活动",
		items: [
			{ id: "requests", label: "请求", icon: Activity, hotkey: "r" },
			{ id: "errors", label: "错误", icon: CircleAlert, hotkey: "e" },
			{ id: "traces", label: "调用链", icon: SquareChartGantt, hotkey: "t" },
		],
	},
	{
		heading: "洞察",
		items: [
			{ id: "tools", label: "工具", icon: Wrench, hotkey: "l" },
			{ id: "frustration", label: "挫败度", icon: Frown, hotkey: "f" },
			{ id: "projects", label: "项目", icon: FolderGit2, hotkey: "j" },
			{ id: "gain", label: "收益", icon: Sparkles, hotkey: "g" },
			{ id: "spotlight", label: "亮点", icon: ScanSearch, hotkey: "s" },
		],
	},
];

export const NAV_ITEMS: readonly NavItem[] = NAV.flatMap(group => group.items);

export const SECTIONS: readonly DashboardSection[] = NAV_ITEMS.map(item => item.id);
