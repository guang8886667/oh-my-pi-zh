#!/usr/bin/env bun
/**
 * Collects the chrome strings the UI can render, so dictionary coverage is
 * measured rather than assumed.
 *
 *   bun scripts/i18n/extract-ui-strings.ts            # write ui-strings.json
 *   bun scripts/i18n/extract-ui-strings.ts --check    # coverage report only
 *
 * A string counts when it is JSX text or a copy-bearing property
 * (`label`, `description`, `title`, `placeholder`, …) holding a plain string.
 * Identifiers, paths, URLs, and single lowercase tokens are filtered out: the
 * translator never sees them anyway.
 */
import * as fs from "node:fs";
import * as path from "node:path";
import { parse } from "@babel/parser";
import ZH_CN from "../../src/i18n/zh-CN.json" with { type: "json" };

const packageDir = path.join(import.meta.dir, "..", "..");
const SRC = path.join(packageDir, "src");
const OUT = path.join(SRC, "i18n", "ui-strings.json");
// Chrome lives in the interface trees. Domain modules (`session/`, `tools/`,
// `web/`, …) hold diagnostics, model prompts and wire copy that must stay
// verbatim, so scanning all of `src` would drown the coverage report in
// strings the renderer never translates.
const SCAN_DIRS = ["ui", "modes", "cli", "config", "commands", "slash-commands"];

// Settings definitions live beside their domain (`session/settings.ts`,
// `tools/settings.ts`, …) but render in the settings window; count them even
// though the rest of their directory is diagnostics and model prompts.
const SETTINGS_FILE = /(^|[\\/-])settings\.ts$/;

/** Wire schemas and protocol frames are machine-facing; their strings are not chrome. */
const SKIP_PATH = [/^modes\/rpc\//, /^jsonrpc\//, /^i18n\//, /^sdk\.ts$/];

/** Object/JSX property names that carry user-facing copy. */
const COPY_KEYS: ReadonlySet<string> = new Set([
	"label",
	"description",
	"title",
	"subtitle",
	"placeholder",
	"hint",
	"note",
	"message",
	"text",
	"prompt",
	"heading",
	"caption",
	"tooltip",
	"warning",
	"summary",
	"empty",
	"emptyText",
	"confirmLabel",
	"cancelLabel",
	"tip",
	"tips",
	"statusText",
	"detail",
	"labelText",
	"emptyMessage",
	"alt",
	"ariaLabel",
]);

interface AstNode {
	readonly type: string;
	readonly [key: string]: unknown;
}

const found = new Map<string, Set<string>>();

function add(raw: string, file: string, settingDescription = false): void {
	const text = raw.replace(/\s+/g, " ").trim();
	// Settings often include long explanations or a literal endpoint such as local://.
	if (!interesting(text) && !(settingDescription && /[A-Za-z]/.test(text))) return;
	let files = found.get(text);
	if (files === undefined) found.set(text, (files = new Set()));
	files.add(path.relative(SRC, file));
}

/** Drops keys, paths, and single lowercase tokens; keeps copy a person reads. */
function interesting(text: string): boolean {
	if (text.length < 2 || text.length > 220) return false;
	if (!/[A-Za-z]/.test(text)) return false;
	if (/^(https?:|mailto:|\/|\.\/|~\/|[a-z]+:\/\/)/i.test(text)) return false;
	// CLI usage examples and shell snippets are not copy.
	if (/^[-!]/.test(text) || text.includes("://")) return false;
	if (/^(bun|bunx|npm|pnpm|yarn|npx|git|node|python3?|cargo|go|make)\s/.test(text)) return false;
	if (/[\\/]/.test(text) && !/\s/.test(text)) return false;
	if (/^[\w.@-]+$/.test(text) && /^[a-z]/.test(text)) return false;
	if (/^[A-Z][A-Z0-9_]+$/.test(text)) return false;
	if (/^[a-z]+(\.[a-z]+)+$/i.test(text) && !/\s/.test(text)) return false;
	return true;
}

/**
 * Copy that is not behind a known property name (e.g. `return "Please use nerdfont"`):
 * a sentence a person reads, not an identifier, path, SQL snippet or code line.
 */
function sentence(text: string): boolean {
	if (!interesting(text)) return false;
	if (!/\s/.test(text)) return false;
	const words = text.split(/\s+/).filter(Boolean);
	if (words.length < 2) return false;
	if (!/^[A-Z]/.test(text)) return false;
	// SQL statements and schema snippets are not chrome copy.
	if (/^(SELECT|INSERT|UPDATE|DELETE|CREATE|DROP|ALTER|PRAGMA)\b/.test(text)) return false;
	if (/[;{}<>]|=>|\bconst\b|\bfunction\b|\breturn\b/.test(text)) return false;
	return true;
}

function stringValue(node: unknown): string | undefined {
	const n = node as AstNode | null;
	if (n === null || typeof n !== "object") return undefined;
	if (n.type === "StringLiteral") return typeof n.value === "string" ? n.value : undefined;
	if (n.type === "TemplateLiteral") {
		const expressions = n.expressions as readonly unknown[] | undefined;
		const quasis = n.quasis as readonly { value?: { cooked?: unknown } }[] | undefined;
		if (expressions?.length !== 0 || quasis?.length !== 1) return undefined;
		const cooked = quasis[0]?.value?.cooked;
		return typeof cooked === "string" ? cooked : undefined;
	}
	return undefined;
}

function propertyName(node: AstNode): string | undefined {
	const key = node.key as AstNode | undefined;
	if (key === undefined) return undefined;
	if (key.type === "Identifier" && typeof key.name === "string") return key.name;
	if (key.type === "StringLiteral" && typeof key.value === "string") return key.value;
	return undefined;
}

const TYPE_ONLY_NODES: ReadonlySet<string> = new Set([
	"TSLiteralType",
	"TSUnionType",
	"TSIntersectionType",
	"TSTypeAliasDeclaration",
	"TSInterfaceDeclaration",
	"TSTypeAnnotation",
]);

/**
 * Objects whose arrays of string literals are section copy, not identifiers:
 * `TAB_GROUPS` names the headings the settings window draws.
 */
const ARRAY_COPY_OBJECTS: ReadonlySet<string> = new Set(["TAB_GROUPS"]);

function addArrayStrings(node: unknown, file: string): void {
	const n = node as AstNode | null;
	if (n === null || typeof n !== "object") return;
	if (n.type === "ArrayExpression" && Array.isArray(n.elements)) {
		for (const element of n.elements) {
			const value = stringValue(element);
			if (value !== undefined) add(`section:${value}`, file);
		}
		return;
	}
	if (n.type === "ObjectExpression" && Array.isArray(n.properties)) {
		for (const property of n.properties) addArrayStrings((property as AstNode).value, file);
	}
}

function walk(node: unknown, file: string, inType = false): void {
	if (node === null || typeof node !== "object") return;
	if (Array.isArray(node)) {
		for (const item of node) walk(item, file, inType);
		return;
	}
	const n = node as AstNode;
	if (typeof n.type !== "string") return;
	const typeContext = inType || TYPE_ONLY_NODES.has(n.type);

	if (n.type === "JSXText" && typeof n.value === "string") add(n.value, file);

	if (n.type === "ObjectProperty") {
		const name = propertyName(n);
		if (name !== undefined && COPY_KEYS.has(name)) {
			const value = stringValue(n.value);
			if (value !== undefined) add(value, file, name === "description" && SETTINGS_FILE.test(file));
		}
		if (name !== undefined && ARRAY_COPY_OBJECTS.has(name)) addArrayStrings(n.value, file);
	}

	if (n.type === "VariableDeclarator") {
		const id = n.id as AstNode | undefined;
		const name = typeof id?.name === "string" ? id.name : undefined;
		if (name !== undefined && ARRAY_COPY_OBJECTS.has(name)) addArrayStrings(n.init, file);
	}

	if (n.type === "JSXAttribute") {
		const key = n.name as AstNode | undefined;
		const name = typeof key?.name === "string" ? key.name : undefined;
		if (name !== undefined && COPY_KEYS.has(name)) {
			const value = stringValue(n.value);
			if (value !== undefined) add(value, file);
		}
	}

	const literal =
		n.type === "StringLiteral" && typeof n.value === "string"
			? n.value
			: n.type === "TemplateLiteral" &&
				  Array.isArray(n.expressions) &&
				  n.expressions.length === 0 &&
				  Array.isArray(n.quasis) &&
				  n.quasis.length === 1
				? ((n.quasis[0] as { value?: { cooked?: unknown } })?.value?.cooked as string | undefined)
				: undefined;
	if (!typeContext && literal !== undefined && sentence(literal)) add(literal, file);

	for (const key of Object.keys(n)) {
		if (key === "loc" || key === "leadingComments" || key === "trailingComments") continue;
		walk(n[key], file, typeContext);
	}
}

function sourceFiles(dir: string): string[] {
	const out: string[] = [];
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) out.push(...sourceFiles(full));
		else if (/\.tsx?$/.test(entry.name)) {
			const rel = path.relative(SRC, full);
			if (!SKIP_PATH.some(re => re.test(rel))) out.push(full);
		}
	}
	return out;
}

const files = new Set<string>([path.join(SRC, "debug", "menu.ts")]);
for (const dir of SCAN_DIRS) {
	const full = path.join(SRC, dir);
	if (fs.existsSync(full)) for (const file of sourceFiles(full)) files.add(file);
}
for (const file of sourceFiles(SRC)) {
	if (SETTINGS_FILE.test(path.relative(SRC, file))) files.add(file);
}

for (const file of files) {
	const code = fs.readFileSync(file, "utf-8");
	let ast: unknown;
	try {
		ast = parse(code, { sourceType: "module", plugins: ["typescript", "jsx"], errorRecovery: true });
	} catch {
		continue;
	}
	walk(ast, file);
}

const strings = [...found.entries()]
	.map(([text, where]) => ({ text, files: [...where].sort() }))
	.sort((a, b) => a.text.localeCompare(b.text));

const check = process.argv.includes("--check");
const dictionary = ZH_CN as Record<string, string>;
const missing = strings.filter(entry => dictionary[entry.text] === undefined);
const coverage = strings.length === 0 ? 100 : ((strings.length - missing.length) / strings.length) * 100;

if (check) {
	process.stdout.write(
		`chrome strings: ${strings.length} · translated: ${strings.length - missing.length} · ` +
			`missing: ${missing.length} · coverage: ${coverage.toFixed(1)}%\n`,
	);
	const report = path.join(SRC, "i18n", "untranslated.txt");
	fs.writeFileSync(report, `${missing.map(entry => entry.text).join("\n")}\n`);
	process.stdout.write(`missing entries written to ${path.relative(packageDir, report)}\n`);
} else {
	fs.writeFileSync(OUT, `${JSON.stringify({ strings }, null, "\t")}\n`);
	process.stdout.write(
		`wrote ${path.relative(packageDir, OUT)}: ${strings.length} strings ` +
			`(${missing.length} not yet translated)\n`,
	);
}
