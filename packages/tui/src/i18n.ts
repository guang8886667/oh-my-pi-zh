/**
 * Host-installed localization of rendered text.
 *
 * The TUI package owns no dictionary. The host (the coding agent) installs a
 * translator with {@link setTranslator}, and every chrome string a node
 * declares — `text` children, `spans`, a `rule` label — passes through it once
 * while the node's props resolve. Both backends (the ANSI painters and the
 * native TSP renderer) therefore draw the same localized string, and an
 * unchanged subtree still caches its rows.
 *
 * Only chrome is routed here: kinds whose text is user or model content
 * (`editor`, `input`, `md`, `code`, `ansi`, `math`, `doc`) are left alone, so
 * a draft or an answer is never rewritten.
 */
import { signal } from "./reactive";

/** Maps one chrome string to its localized form; returns `text` unchanged when there is nothing to do. */
export type Translator = (text: string) => string;

const revision = signal(0);
let translator: Translator | null = null;

/** Installs `next` (or removes it with `null`) and invalidates every resolved text prop. */
export function setTranslator(next: Translator | null): void {
	translator = next;
	revision.update(n => n + 1);
}

/**
 * A text node reads this while resolving its props, so swapping the translator
 * (or switching language) invalidates exactly the nodes that consult it.
 */
export function translationRevision(): number {
	return revision();
}

/** `text` through the installed translator; the identity when none is installed. */
export function translateText(text: string): string {
	revision();
	if (translator === null || text.length === 0) return text;
	return translator(text);
}

