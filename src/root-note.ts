// Root notes and the text saved into an extra root. Nothing here talks to Obsidian or the disk.

import { frontmatterValue, setFrontmatterValue } from './chat-format';
import { normalizeNewlines, planHunks, settleHunks, type EditHunk } from './note-text';

export type RootType = 'vault' | 'code' | 'folder';
export type RootVersionControl = 'none' | 'git';
export type RootWrites = 'allow' | 'refuse';

export interface RootNote {
	name: string;
	type: RootType;
	versionControl: RootVersionControl;
	writes: RootWrites;
	paths: Record<string, string>;
}

export interface RootSuggestion {
	type: RootType;
	versionControl: RootVersionControl;
}

export function suggestRootKind(hasObsidianDir: boolean, isRepo: boolean): RootSuggestion {
	if (hasObsidianDir) return { type: 'vault', versionControl: 'none' };
	if (isRepo) return { type: 'code', versionControl: 'git' };
	return { type: 'folder', versionControl: 'none' };
}

export function isDecafRootMarkdown(markdown: string): boolean {
	return frontmatterValue(markdown, 'decaf') === 'root';
}

export function rootPageKeepsFile(extension: string, root: boolean): boolean {
	return extension === 'md' && root;
}

export function readRootNote(markdown: string): { note: RootNote } | { error: string } {
	const lines = frontmatterLines(markdown);
	if (!lines) return { error: 'That note is not a Decaf root.' };
	const kind = scalar(lines, 'decaf');
	if (kind !== 'root') return { error: 'That note is not a Decaf root.' };
	const name = scalar(lines, 'decaf-root-name') ?? '';
	const type = oneOf(scalar(lines, 'decaf-root-type'), ['vault', 'code', 'folder'] as const, 'folder', 'That root type is not vault, code, or folder.');
	if (typeof type !== 'string') return type;
	const versionControl = oneOf(scalar(lines, 'decaf-version-control'), ['none', 'git'] as const, 'none', 'That version control is not none or git.');
	if (typeof versionControl !== 'string') return versionControl;
	const writes = oneOf(scalar(lines, 'decaf-writes'), ['allow', 'refuse'] as const, 'allow', 'That writes setting is not allow or refuse.');
	if (typeof writes !== 'string') return writes;
	const paths = pathBlock(lines);
	if (!('paths' in paths)) return paths;
	return { note: { name, type, versionControl, writes, paths: paths.paths } };
}

export function newRootDocument(note: RootNote): string {
	const lines = [
		'---',
		'decaf: root',
		`decaf-root-name: ${quoteScalar(note.name)}`,
		`decaf-root-type: ${note.type}`,
		`decaf-version-control: ${note.versionControl}`,
		`decaf-writes: ${note.writes}`,
		...pathLines(note.paths),
		'---',
		'',
	];
	return lines.join('\n');
}

export function adoptRootDocument(markdown: string, note: RootNote): { text: string } | { error: string } {
	const kind = frontmatterValue(markdown, 'decaf');
	if (kind === 'chat') return { error: 'That file is a Decaf chat. Leave the chat note unchanged.' };
	if (kind === 'skill') return { error: 'That file is a Decaf skill. Leave the skill note unchanged.' };
	if (kind && kind !== 'root') return { error: 'That note is already marked for Decaf.' };
	const existingName = kind === 'root' ? frontmatterValue(markdown, 'decaf-root-name')?.trim() ?? '' : '';
	const marked = setFrontmatterValue(setFrontmatterValue(markdown, 'decaf', 'root'), 'decaf-root-name', existingName || note.name);
	return { text: writeRootFields(marked, note) };
}

export function rootNameProblem(name: string): string | null {
	const trimmed = name.trim();
	if (!trimmed) return 'Enter a root name.';
	if (trimmed.toLowerCase() === 'vault') return 'The name vault is the running vault.';
	if (/[\r\n]/.test(trimmed)) return 'That name cannot contain a new line.';
	return null;
}

export function writeRootNote(markdown: string, note: RootNote): string {
	return writeRootFields(setFrontmatterValue(markdown, 'decaf-root-name', note.name.trim()), note);
}

export function writeRootFields(markdown: string, note: Pick<RootNote, 'type' | 'versionControl' | 'writes' | 'paths'>): string {
	const source = markdown.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
	const newline = markdown.includes('\r\n') ? '\r\n' : '\n';
	const match = /^---\n([\s\S]*?)\n---/.exec(source);
	const body = match?.[1] ?? '';
	const kept = stripPathBlock(body)
		.split('\n')
		.filter((line) => !/^decaf-root-type\s*:/.test(line) && !/^decaf-version-control\s*:/.test(line) && !/^decaf-writes\s*:/.test(line));
	const insertAt = Math.max(kept.findIndex((line) => /^decaf-root-name\s*:/.test(line)), kept.findIndex((line) => /^decaf\s*:/.test(line)));
	const fields = [
		`decaf-root-type: ${note.type}`,
		`decaf-version-control: ${note.versionControl}`,
		`decaf-writes: ${note.writes}`,
		...pathLines(note.paths),
	];
	if (insertAt >= 0) kept.splice(insertAt + 1, 0, ...fields);
	else kept.push(...fields);
	const next = match && match.index === 0
		? `---\n${kept.join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n|\n$/g, '')}\n---${source.slice(match[0].length)}`
		: `---\n${fields.join('\n')}\n---\n${source}`;
	return newline === '\r\n' ? next.replace(/\n/g, '\r\n') : next;
}

export function relativeFileProblem(text: string): string | null {
	if (!text.trim()) return 'Pass a path.';
	if (text.includes('\0') || /[\r\n]/.test(text)) return 'That path cannot contain a new line.';
	if (/^[A-Za-z]:/.test(text) || text.startsWith('/') || text.startsWith('\\')) return 'That path must stay inside the root.';
	const segments = text.split(/[\\/]+/);
	if (segments.some((segment) => segment.length === 0 || segment === '.' || segment === '..' || segment === '.git')) return 'That path cannot leave the root.';
	return null;
}

export function planRootWrite(input: { exists: boolean; current: string; text: string | null; hunks: EditHunk[] | null; relative: string }): { after: string; hunks: EditHunk[] | null } | { error: string } {
	if (input.text !== null && input.hunks !== null) return { error: 'Pass text or hunks, not both.' };
	if (input.text === null && input.hunks === null) return { error: 'Pass text or hunks.' };
	if (containsNull(input.text) || (input.hunks ?? []).some((hunk) => containsNull(hunk.oldString) || containsNull(hunk.newString))) return { error: 'That text cannot contain a null.' };
	if (!input.exists) {
		if (input.hunks) return { error: 'That file is missing. Pass text.' };
		return { after: input.text ?? '', hunks: null };
	}
	if (input.text !== null) return { error: 'That file already exists. Pass hunks.' };
	const settled = settleHunks(input.current, input.hunks ?? [], input.relative);
	if ('error' in settled) return settled;
	if (normalizeNewlines(settled.text) === normalizeNewlines(input.current)) {
		const planned = planHunks(input.current, input.hunks ?? [], input.relative);
		return 'error' in planned ? planned : { error: 'That edit is already in the file.' };
	}
	return { after: settled.text, hunks: input.hunks };
}

export function previewFileText(text: string): string {
	if (!text) return '(empty file)';
	if (text.length <= 8000) return text;
	return `${text.slice(0, 8000)}\nThe preview was cut.`;
}

function containsNull(text: string | null): boolean {
	return text?.includes('\0') ?? false;
}

function oneOf<T extends string>(value: string | null, allowed: readonly T[], fallback: T, invalid: string): T | { error: string } {
	if (value === null) return fallback;
	if ((allowed as readonly string[]).includes(value)) return value as T;
	return { error: invalid };
}

function frontmatterLines(markdown: string): string[] | null {
	const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(markdown.replace(/^\uFEFF/, ''));
	return match?.[1]?.replace(/\r\n/g, '\n').split('\n') ?? null;
}

function scalar(lines: readonly string[], key: string): string | null {
	const line = lines.find((item) => new RegExp(`^${key}\\s*:`).test(item));
	if (!line) return null;
	const raw = line.slice(line.indexOf(':') + 1).trim();
	if (!raw) return null;
	return unquote(raw);
}

function pathBlock(lines: readonly string[]): { paths: Record<string, string> } | { error: string } {
	const start = lines.findIndex((line) => /^decaf-root-paths\s*:/.test(line));
	if (start < 0) return { paths: {} };
	const inline = lines[start]?.replace(/^decaf-root-paths\s*:/, '').trim() ?? '';
	if (inline === '{}') return { paths: {} };
	if (inline) return { error: 'decaf-root-paths could not be read.' };
	const paths: Record<string, string> = {};
	for (let index = start + 1; index < lines.length; index += 1) {
		const line = lines[index] ?? '';
		if (line.trim() === '') continue;
		if (!/^\s/.test(line)) break;
		const split = splitKey(line.trim());
		if (!split || split.value === null || paths[split.key] !== undefined) return { error: 'decaf-root-paths could not be read.' };
		paths[split.key] = split.value;
	}
	return { paths };
}

function pathLines(paths: Record<string, string>): string[] {
	const machines = Object.keys(paths);
	if (machines.length === 0) return [];
	return ['decaf-root-paths:', ...machines.map((machine) => `  ${quoteKey(machine)}: ${quoteScalar(paths[machine] ?? '')}`)];
}

function stripPathBlock(body: string): string {
	const lines = body.split('\n');
	const start = lines.findIndex((line) => /^decaf-root-paths\s*:/.test(line));
	if (start < 0) return body;
	let end = start + 1;
	while (end < lines.length && /^\s+\S/.test(lines[end] ?? '')) end += 1;
	return [...lines.slice(0, start), ...lines.slice(end)].join('\n');
}

function splitKey(text: string): { key: string; value: string | null } | null {
	const colon = text.indexOf(':');
	if (colon <= 0) return null;
	const key = unquote(text.slice(0, colon).trim());
	if (!key) return null;
	const raw = text.slice(colon + 1).trim();
	if (!raw) return { key, value: null };
	const value = unquote(raw);
	if (value === null) return null;
	return { key, value };
}

function unquote(raw: string): string | null {
	if ((raw.startsWith("'") && raw.endsWith("'")) || (raw.startsWith('"') && raw.endsWith('"'))) {
		if (raw.length < 2) return null;
		return raw.slice(1, -1).replace(/''/g, "'");
	}
	if (raw === '|' || raw === '>' || raw.startsWith('|') || raw.startsWith('>')) return null;
	return raw;
}

function quoteScalar(value: string): string {
	if (/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(value)) return value;
	return `'${value.replace(/'/g, "''")}'`;
}

function quoteKey(key: string): string {
	if (/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(key)) return key;
	return quoteScalar(key);
}
