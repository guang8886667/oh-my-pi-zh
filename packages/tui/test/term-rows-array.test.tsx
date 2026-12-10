/** @jsxImportSource @oh-my-pi/pi-tui */
import { expect, test } from "bun:test";

/** A status-block `term.rows` is an array; the localization pass must not objectify it. */
test("term.rows stays an array through the props pipeline", () => {
	const row = { parts: [{ text: "hello" }] };
	const node = <col role="omp.status-block" term={{ rows: [row] }} />;
	const term = (node.props() as { term?: { rows?: unknown } }).term;
	expect(Array.isArray(term?.rows)).toBe(true);
	expect((term?.rows as unknown[])[0]).toEqual(row);
});
