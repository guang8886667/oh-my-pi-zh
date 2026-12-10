/** @jsxImportSource @oh-my-pi/pi-tui */
import { afterAll, describe, expect, test } from "bun:test";
import type { UiNode } from "@oh-my-pi/pi-tui";
import { staticEnvironment } from "@oh-my-pi/pi-tui/term/paint";
import "@oh-my-pi/pi-tui/term/painters/index";
import { renderBlock } from "@oh-my-pi/pi-tui/term/render";
import { stripEscapes } from "@oh-my-pi/pi-tui/text/ansi";
import { loadThemeSync } from "@oh-my-pi/pi-tui/theme/loader";
import { setLocale, t } from "../../src/i18n";

const theme = loadThemeSync("dark");
const rows = (node: unknown, width = 40): string[] =>
	renderBlock(node as UiNode, width, { env: staticEnvironment(theme, { now: 0 }) }).rows.map(stripEscapes);

afterAll(() => setLocale("en"));

describe("interface translation", () => {
	test("translates exact and padded chrome strings only", () => {
		setLocale("zh-CN");
		expect(t("Add")).toBe("添加");
		expect(t("  Answer  ")).toBe("  回答  ");
		expect(t("a phrase nobody translated")).toBe("a phrase nobody translated");
		setLocale("en");
		expect(t("Add")).toBe("Add");
	});

	test("text and rule labels render Chinese after a language switch", () => {
		setLocale("zh-CN");
		expect(rows(<text>Answer</text>)).toEqual(["回答"]);
		expect(rows(<text spans={[{ s: "muted", t: "Back" }]} />)).toEqual(["返回"]);
		expect(rows(<rule label="Branches" />)[0]).toContain("分支");
	});

	test("drafts and answers are never rewritten", () => {
		setLocale("zh-CN");
		expect(rows(<editor text="Answer" />)[0]).toContain("Answer");
		expect(rows(<md text="Answer" />).join(" ")).toContain("Answer");
	});

	test("picker chrome and rows render Chinese", () => {
		setLocale("zh-CN");
		const screen = rows(
			<picker
				title="Models"
				items={[
					{ id: "one", label: "All models", detail: "Open settings menu" },
					{ id: "two", label: "Roles" },
				]}
				selected="one"
			/>,
			60,
		).join("\n");
		expect(screen).toContain("模型");
		expect(screen).toContain("所有模型");
		expect(screen).toContain("打开设置菜单");
	});
});
