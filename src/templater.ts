// Template paths, list rows, and the merge Templater uses when it appends.
// Nothing here talks to Obsidian or runs a template.

import path from 'path';
import { capText } from './context';
import { cleanNotePath, CONFIG_PATH_ERROR, pathInConfigDir } from './note-text';

export const TEMPLATE_LIST_LIMIT = 40;

export const TEMPLATE_SIDE_EFFECT = 'The template can read other notes, create other notes, or ask a question while it runs.';

export interface TemplateEntry {
	path: string;
	kind: 'template' | 'folder' | 'file' | 'startup' | 'hotkey';
	applies: string;
}

export interface TemplaterCreate {
	template: string;
	folder: string;
	filename: string;
	extension: string;
}

export interface TemplaterApply {
	template: string;
	path: string;
}

export interface TemplaterInsert {
	template: string;
	path: string;
}

export interface TemplaterRun {
	path: string;
}

export function templateExtension(extension: string): string {
	const text = extension.trim().toLowerCase().replace(/^\./, '');
	if (/^[a-z0-9]+$/.test(text)) return text;
	return 'md';
}

export function templateLookup(raw: string, templatesFolder: string, configDir: string): { candidates: string[] } | { error: string } {
	const relative = vaultNotePath(raw, configDir, 'Name a template.');
	if ('error' in relative) return relative;
	const withMd = relative.path.toLowerCase().endsWith('.md') ? relative.path : `${relative.path}.md`;
	if (pathInConfigDir(withMd, configDir)) return { error: CONFIG_PATH_ERROR };
	const folder = folderName(templatesFolder);
	const candidates = [withMd];
	if (folder) {
		const nested = `${folder}/${withMd}`.replace(/\/+/g, '/');
		if (pathInConfigDir(nested, configDir)) return { error: CONFIG_PATH_ERROR };
		candidates.push(nested);
	}
	return { candidates };
}

export function createTarget(raw: string, extension: string, configDir: string): { folder: string; filename: string; extension: string } | { error: string } {
	const relative = vaultNotePath(raw, configDir, 'Name the new note.');
	if ('error' in relative) return relative;
	const ext = templateExtension(extension);
	const parts = relative.path.split('/');
	let filename = parts[parts.length - 1] ?? '';
	const folder = parts.slice(0, -1).join('/');
	filename = stripExtension(filename, ext);
	if (!filename) return { error: 'Name the new note.' };
	if (filename.startsWith('.')) return { error: 'Name a visible path inside the vault.' };
	const full = folder ? `${folder}/${filename}.${ext}` : `${filename}.${ext}`;
	if (pathInConfigDir(full, configDir)) return { error: CONFIG_PATH_ERROR };
	return { folder, filename, extension: ext };
}

export function vaultNotePath(raw: string, configDir: string, empty: string): { path: string } | { error: string } {
	const cleaned = cleanNotePath(raw);
	if (!cleaned) return { error: empty };
	if (path.win32.isAbsolute(cleaned) || path.posix.isAbsolute(cleaned)) return { error: 'Name a path inside the vault.' };
	const parts = cleaned.split('/').filter((part) => part.length > 0);
	if (parts.length === 0 || parts.some((part) => part === '.' || part === '..')) return { error: 'That path is outside the vault.' };
	const relative = parts.join('/');
	if (pathInConfigDir(relative, configDir)) return { error: CONFIG_PATH_ERROR };
	return { path: relative };
}

export function formatTemplateList(entries: readonly TemplateEntry[]): string {
	if (entries.length === 0) return 'Templater has no templates.';
	const shown = entries.slice(0, TEMPLATE_LIST_LIMIT);
	const lines = shown.map((entry) => `- ${entry.path}: ${entry.kind}, ${entry.applies}`);
	const extra = entries.length - shown.length;
	const more = extra > 0 ? `\n${extra} more ${extra === 1 ? 'is' : 'are'} not listed.` : '';
	return `Templates:\n${lines.join('\n')}${more}`;
}

export function formatTemplateRead(filePath: string, body: string): string {
	return `${filePath}\n${capText(body)}`;
}

export function folderTemplateEntry(value: unknown): TemplateEntry | null {
	const record = asRecord(value);
	if (!record) return null;
	const template = trimmedString(record.template);
	if (!template) return null;
	const folder = trimmedString(record.folder);
	return { path: template, kind: 'folder', applies: folder || 'folder' };
}

export function fileTemplateEntry(value: unknown): TemplateEntry | null {
	const record = asRecord(value);
	if (!record) return null;
	const template = trimmedString(record.template);
	if (!template) return null;
	const pattern = trimmedString(record.regex);
	return { path: template, kind: 'file', applies: pattern || 'file' };
}

export function startupEntry(value: unknown): TemplateEntry | null {
	const template = typeof value === 'string' ? value.trim() : '';
	if (!template) return null;
	return { path: template, kind: 'startup', applies: 'startup' };
}

export function hotkeyEntry(value: unknown): TemplateEntry | null {
	if (typeof value === 'string') {
		const template = value.trim();
		if (!template) return null;
		return { path: template, kind: 'hotkey', applies: 'Insert, Create' };
	}
	const record = asRecord(value);
	if (!record) return null;
	const template = trimmedString(record.template);
	if (!template) return null;
	const insert = record.insert_enabled !== false;
	const create = record.create_enabled !== false;
	const parts: string[] = [];
	if (insert) parts.push('Insert');
	if (create) parts.push('Create');
	return { path: template, kind: 'hotkey', applies: parts.length > 0 ? parts.join(', ') : 'None' };
}

export function describeTemplaterCreate(create: TemplaterCreate): string {
	const folder = create.folder ? `${create.folder}/` : '';
	return [
		`Template: ${create.template}`,
		`New note: ${folder}${create.filename}.${create.extension}`,
		'Templater keeps an existing file and writes the next name, such as Name, Name_0, or Name_1.',
		'The extension comes from the template.',
		TEMPLATE_SIDE_EFFECT,
	].join('\n');
}

export function describeTemplaterApply(edit: TemplaterApply): string {
	return [
		`Template: ${edit.template}`,
		`Note: ${edit.path}`,
		'The note stays first. The template output is appended after it. Frontmatter is merged.',
		TEMPLATE_SIDE_EFFECT,
	].join('\n');
}

export function describeTemplaterInsert(edit: TemplaterInsert): string {
	return [
		`Template: ${edit.template}`,
		`Note: ${edit.path}`,
		'The rendered template replaces the selection in the open note.',
		TEMPLATE_SIDE_EFFECT,
	].join('\n');
}

export function describeTemplaterRun(edit: TemplaterRun): string {
	return [
		`Note: ${edit.path}`,
		'Templater commands in this note run again, and the result replaces the note.',
		TEMPLATE_SIDE_EFFECT,
	].join('\n');
}

export function mergeFrontmatter(existing: Record<string, unknown>, incoming: Record<string, unknown>): Record<string, unknown> {
	const merged = cloneValue(existing);
	if (!isRecord(merged)) return {};
	overlay(merged, incoming);
	return merged;
}

export function joinMergedNote(
	existingBody: string,
	templateBody: string,
	frontmatter: Record<string, unknown>,
	stringify: (value: Record<string, unknown>) => string,
): string {
	if (Object.keys(frontmatter).length === 0) return existingBody + templateBody;
	const yaml = stringify(frontmatter);
	const block = yaml.endsWith('\n') ? yaml : `${yaml}\n`;
	return `---\n${block}---\n${existingBody}${templateBody}`;
}

export function mergeTemplateOutput(existing: string, rendered: string, markdown = true): string {
	if (!markdown) return existing + rendered;
	const left = splitTemplateDocument(existing);
	const right = splitTemplateDocument(rendered);
	const frontmatter = mergeFrontmatter(left.frontmatter, right.frontmatter);
	return joinMergedNote(left.body, right.body, frontmatter, stringifySimple);
}

function splitTemplateDocument(text: string): { frontmatter: Record<string, unknown>; body: string } {
	const normalized = text.replace(/\r\n/g, '\n');
	if (!normalized.startsWith('---\n')) return { frontmatter: {}, body: normalized };
	let close = normalized.indexOf('\n---\n', 3);
	let bodyStart = close + '\n---\n'.length;
	if (close < 0 && normalized.endsWith('\n---')) {
		close = normalized.length - 4;
		bodyStart = normalized.length;
	}
	if (close < 0) return { frontmatter: {}, body: normalized };
	const parsed = parseSimpleYaml(normalized.slice(4, close));
	if (!parsed) return { frontmatter: {}, body: normalized };
	return { frontmatter: parsed, body: normalized.slice(bodyStart) };
}

function parseSimpleYaml(text: string): Record<string, unknown> | null {
	const lines = text.split('\n');
	const root: Record<string, unknown> = {};
	let index = 0;
	while (index < lines.length) {
		const line = lines[index] ?? '';
		if (!line.trim()) {
			index += 1;
			continue;
		}
		if (line.startsWith(' ') || line.startsWith('\t')) return null;
		const key = splitKey(line);
		if (!key) return null;
		if (key.value !== undefined) {
			root[key.name] = key.value;
			index += 1;
			continue;
		}
		const block = readBlock(lines, index + 1);
		if (!block) return null;
		root[key.name] = block.value;
		index = block.next;
	}
	return root;
}

function readBlock(lines: readonly string[], start: number): { value: unknown; next: number } | null {
	let index = start;
	while (index < lines.length && !(lines[index] ?? '').trim()) index += 1;
	const first = lines[index] ?? '';
	if (first.startsWith('  - ') || first === '  -') return readList(lines, index);
	if (first.startsWith('  ') && !first.startsWith('   ')) return readObject(lines, index);
	return null;
}

function readList(lines: readonly string[], start: number): { value: unknown; next: number } | null {
	const items: unknown[] = [];
	let index = start;
	while (index < lines.length) {
		const line = lines[index] ?? '';
		if (!line.trim()) {
			index += 1;
			continue;
		}
		if (!line.startsWith('  - ') && line !== '  -') break;
		if (line === '  -') return null;
		const scalar = scalarValue(line.slice(4).trim());
		if (!scalar.ok) return null;
		items.push(scalar.value);
		index += 1;
	}
	return { value: items, next: index };
}

function readObject(lines: readonly string[], start: number): { value: unknown; next: number } | null {
	const value: Record<string, unknown> = {};
	let index = start;
	while (index < lines.length) {
		const line = lines[index] ?? '';
		if (!line.trim()) {
			index += 1;
			continue;
		}
		if (!line.startsWith('  ') || line.startsWith('   ') || line.startsWith('  -')) break;
		const key = splitKey(line.trim());
		if (!key || key.value === undefined) return null;
		value[key.name] = key.value;
		index += 1;
	}
	return { value, next: index };
}

function splitKey(line: string): { name: string; value: unknown } | null {
	const match = /^([A-Za-z0-9_-]+):(.*)$/.exec(line);
	if (!match) return null;
	const name = match[1] ?? '';
	const rest = (match[2] ?? '').trim();
	if (!name) return null;
	if (!rest) return { name, value: undefined };
	const scalar = scalarValue(rest);
	if (!scalar.ok) return null;
	return { name, value: scalar.value };
}

function scalarValue(text: string): { ok: true; value: unknown } | { ok: false } {
	if (text === 'null' || text === '~') return { ok: true, value: null };
	if (text === 'true') return { ok: true, value: true };
	if (text === 'false') return { ok: true, value: false };
	if (/^-?\d+$/.test(text)) return { ok: true, value: Number(text) };
	if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
		return { ok: true, value: text.slice(1, -1) };
	}
	if (text.includes(': ') || text.startsWith('- ') || text.startsWith('{') || text.startsWith('[')) return { ok: false };
	return { ok: true, value: text };
}

function stringifySimple(value: Record<string, unknown>): string {
	const lines = dumpRecord(value);
	return lines.length > 0 ? `${lines.join('\n')}\n` : '\n';
}

function dumpRecord(value: Record<string, unknown>): string[] {
	const lines: string[] = [];
	for (const key of Object.keys(value)) {
		const item = value[key];
		if (Array.isArray(item)) {
			lines.push(`${key}:`);
			for (const entry of item) lines.push(`  - ${dumpScalar(entry)}`);
			continue;
		}
		if (isRecord(item)) {
			lines.push(`${key}:`);
			for (const child of Object.keys(item)) lines.push(`  ${child}: ${dumpScalar(item[child])}`);
			continue;
		}
		lines.push(`${key}: ${dumpScalar(item)}`);
	}
	return lines;
}

function dumpScalar(value: unknown): string {
	if (value === null || value === undefined) return 'null';
	if (typeof value === 'string') return value;
	if (typeof value === 'number' || typeof value === 'boolean') return String(value);
	return '';
}

function overlay(target: Record<string, unknown>, source: Record<string, unknown>): void {
	for (const key of Object.keys(source)) {
		if (!Object.prototype.hasOwnProperty.call(source, key)) continue;
		const incoming = source[key];
		if (!Object.prototype.hasOwnProperty.call(target, key)) {
			target[key] = cloneValue(incoming);
			continue;
		}
		const current = target[key];
		if (isList(current) || isList(incoming)) {
			const left = isList(current) ? current : [current];
			const right = isList(incoming) ? incoming : [incoming];
			target[key] = uniqueValues([...left, ...right.map((item) => cloneValue(item))]);
			continue;
		}
		if (isRecord(current) && isRecord(incoming)) {
			overlay(current, incoming);
			continue;
		}
		if (incoming != null && incoming !== '') target[key] = cloneValue(incoming);
	}
}

function uniqueValues(values: readonly unknown[]): unknown[] {
	const seen = new Set<unknown>();
	const result: unknown[] = [];
	for (const value of values) {
		if (seen.has(value)) continue;
		seen.add(value);
		result.push(value);
	}
	return result;
}

function cloneValue(value: unknown): unknown {
	if (Array.isArray(value)) return value.map((item) => cloneValue(item));
	if (!isRecord(value)) return value;
	const copy: Record<string, unknown> = {};
	for (const key of Object.keys(value)) copy[key] = cloneValue(value[key]);
	return copy;
}

function stripExtension(filename: string, extension: string): string {
	const lower = filename.toLowerCase();
	const suffix = `.${extension}`;
	if (lower.endsWith(suffix) && filename.length > suffix.length) return filename.slice(0, -suffix.length).trim();
	if (extension !== 'md' && lower.endsWith('.md') && filename.length > 3) return filename.slice(0, -3).trim();
	return filename.trim();
}

function folderName(value: string): string {
	const cleaned = value.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
	if (!cleaned || cleaned === '.' || cleaned === '..') return '';
	if (cleaned.split('/').some((part) => part === '.' || part === '..')) return '';
	return cleaned;
}

function trimmedString(value: unknown): string {
	return typeof value === 'string' ? value.trim() : '';
}

function isList(value: unknown): value is readonly unknown[] {
	return Array.isArray(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function asRecord(value: unknown): Record<string, unknown> | null {
	return isRecord(value) ? value : null;
}
