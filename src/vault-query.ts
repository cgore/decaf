// Pure helpers for vault listings. Nothing here talks to Obsidian or the disk.

import path from 'path';
import { contextBudgetLabel } from './models';
import { cleanNotePath, CONFIG_PATH_ERROR, pathInConfigDir } from './note-text';

// An empty path, `/`, or `.` is the vault root. Anything else is one folder inside it.
export function listFolder(raw: string, configDir: string): { folder: string } | { error: string } {
	const trimmed = raw.trim();
	if (!trimmed || trimmed === '/' || trimmed === '.') return { folder: '' };
	return vaultFolder(raw, configDir);
}

export function vaultFolder(raw: string, configDir: string): { folder: string } | { error: string } {
	const cleaned = cleanNotePath(raw).replace(/\/+$/, '');
	if (!cleaned) return { error: 'Name a folder.' };
	if (path.win32.isAbsolute(cleaned) || path.posix.isAbsolute(cleaned)) return { error: 'Name a folder inside the vault.' };
	const parts = cleaned.split('/').filter((part) => part.length > 0);
	if (parts.length === 0 || parts.some((part) => part === '.' || part === '..')) return { error: 'That path is outside the vault.' };
	if (pathInConfigDir(parts.join('/'), configDir)) return { error: CONFIG_PATH_ERROR };
	return { folder: parts.join('/') };
}

export function pathInFolder(notePath: string, folder: string): boolean {
	return notePath.startsWith(`${folder}/`);
}

export function noteInFolder(notePath: string, folder: string, nested: boolean, configDir: string): boolean {
	if (!notePath || pathInConfigDir(notePath, configDir)) return false;
	if (nested) return pathInFolder(notePath, folder);
	const slash = notePath.lastIndexOf('/');
	const parent = slash < 0 ? '' : notePath.slice(0, slash);
	return parent === folder;
}

export const FOLDER_LINK_LIMIT = 40;
export const ORPHAN_LIMIT = 40;
export const TREE_LIMIT = 40;
export const LIST_LIMIT = 40;

export interface ListedFile {
	name: string;
	kind: 'file' | 'folder';
	size: number | null;
}

export function formatFileList(entries: readonly ListedFile[], configDir: string, limit = LIST_LIMIT): string {
	const unique: ListedFile[] = [];
	const seen = new Set<string>();
	for (const entry of entries) {
		const name = entry.name.trim();
		if (!name || name === '.' || name === '..' || pathInConfigDir(name, configDir) || seen.has(name)) continue;
		seen.add(name);
		unique.push({ name, kind: entry.kind, size: entry.kind === 'file' ? entry.size : null });
	}
	unique.sort((a, b) => {
		if (a.kind !== b.kind) return a.kind === 'folder' ? -1 : 1;
		return a.name.localeCompare(b.name);
	});
	if (unique.length === 0) return 'That folder is empty.';
	const shown = unique.slice(0, limit);
	const lines = shown.map((entry) => {
		if (entry.kind === 'folder') return `- folder ${entry.name}`;
		const size = entry.size !== null && Number.isFinite(entry.size) && entry.size >= 0 ? ` (${contextBudgetLabel(entry.size)})` : '';
		return `- file ${entry.name}${size}`;
	});
	if (unique.length > shown.length) lines.push(`${unique.length - shown.length} more items are not listed.`);
	return lines.join('\n');
}

export interface TreeEntry {
	path: string;
	kind: 'folder' | 'note';
}

export const GREP_DEFAULT = 20;
export const GREP_MAX = 100;
export const GREP_LINE = 200;

export interface GrepHit {
	path: string;
	line: number;
	text: string;
}

export function grepLimit(value: unknown): number {
	const raw = typeof value === 'number' ? value : typeof value === 'string' && value.trim() ? Number(value) : Number.NaN;
	if (!Number.isFinite(raw)) return GREP_DEFAULT;
	return Math.min(GREP_MAX, Math.max(1, Math.floor(raw)));
}

export function grepLines(notePath: string, text: string, pattern: string, remaining: number): { hits: GrepHit[]; more: boolean } {
	const needle = pattern.toLowerCase();
	if (!needle || remaining <= 0) return { hits: [], more: remaining <= 0 };
	const lines = text.replace(/\r\n/g, '\n').split('\n');
	const hits: GrepHit[] = [];
	for (let index = 0; index < lines.length; index += 1) {
		const line = lines[index] ?? '';
		if (!line.toLowerCase().includes(needle)) continue;
		if (hits.length >= remaining) return { hits, more: true };
		hits.push({ path: notePath, line: index + 1, text: grepExcerpt(line) });
	}
	return { hits, more: false };
}

function grepExcerpt(line: string): string {
	const trimmed = line.trim();
	if (trimmed.length <= GREP_LINE) return trimmed;
	return `${trimmed.slice(0, GREP_LINE)}…`;
}

export function formatGrep(label: string, pattern: string, hits: readonly GrepHit[], more: boolean): string {
	if (hits.length === 0) return `No matches for "${pattern}" in ${label}.`;
	const lines = [`Matches for "${pattern}" in ${label}:`, ...hits.map((hit) => `- ${hit.path}:${hit.line}: ${hit.text}`)];
	if (more) lines.push(`Showing ${hits.length} matches.`);
	return lines.join('\n');
}

export const META_LIMIT = 40;

export interface MetaRow {
	key: string;
	value: string;
}

export interface NoteMeta {
	path: string;
	size: number;
	created: string;
	modified: string;
	words: number;
	headings: number;
	frontmatter: readonly MetaRow[];
	tags: readonly string[];
	aliases: readonly string[];
	links: readonly string[];
}

const META_ASIDE = new Set(['position', 'tags', 'tag', 'aliases', 'alias']);

export function wordCount(text: string): number {
	const normalized = text.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
	const body = normalized.replace(/^---\n[\s\S]*?\n---\n?/, '');
	return body.split(/\s+/).filter((word) => word.length > 0).length;
}

export function frontmatterRows(frontmatter: Record<string, unknown> | null): MetaRow[] {
	if (!frontmatter) return [];
	const rows: MetaRow[] = [];
	for (const key of Object.keys(frontmatter)) {
		if (META_ASIDE.has(key) || !key.trim()) continue;
		const value = metaValue(frontmatter[key]);
		if (!value) continue;
		rows.push({ key, value });
	}
	return rows;
}

function metaValue(value: unknown): string {
	let text = '';
	if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') text = String(value);
	else if (Array.isArray(value)) text = value.map((item) => metaValue(item)).filter((item) => item.length > 0).join(', ');
	else if (value && typeof value === 'object') text = JSON.stringify(value);
	text = text.replace(/\s+/g, ' ').trim();
	return text.length > 120 ? `${text.slice(0, 117)}…` : text;
}

export function formatNoteMetadata(meta: NoteMeta): string {
	const words = `${meta.words} ${meta.words === 1 ? 'word' : 'words'}`;
	const headings = `${meta.headings} ${meta.headings === 1 ? 'heading' : 'headings'}`;
	const lines = [
		meta.path,
		`Size ${contextBudgetLabel(Math.max(0, meta.size))}. Created ${meta.created}. Modified ${meta.modified}. ${words}. ${headings}.`,
	];
	appendMeta(lines, 'Frontmatter', meta.frontmatter.map((row) => `${row.key}: ${row.value}`));
	appendMeta(lines, 'Tags', meta.tags);
	appendMeta(lines, 'Aliases', meta.aliases);
	appendMeta(lines, 'Links', meta.links);
	return lines.join('\n');
}

function appendMeta(lines: string[], title: string, items: readonly string[]): void {
	const unique: string[] = [];
	const seen = new Set<string>();
	for (const item of items) {
		const text = item.trim();
		if (!text || seen.has(text)) continue;
		seen.add(text);
		unique.push(text);
	}
	if (unique.length === 0) return;
	lines.push(`${title}:`);
	for (const item of unique.slice(0, META_LIMIT)) lines.push(`- ${item}`);
	if (unique.length > META_LIMIT) lines.push(`${unique.length - META_LIMIT} more ${title.toLowerCase()} are not listed.`);
}

export interface OpenNote {
	path: string;
	active: boolean;
}

export function formatOpenNotes(notes: readonly OpenNote[], configDir: string): string {
	const unique: OpenNote[] = [];
	const seen = new Set<string>();
	for (const note of notes) {
		if (!note.path || pathInConfigDir(note.path, configDir)) continue;
		const existing = unique.find((item) => item.path === note.path);
		if (existing) {
			if (note.active) existing.active = true;
			continue;
		}
		if (seen.has(note.path)) continue;
		seen.add(note.path);
		unique.push({ path: note.path, active: note.active });
	}
	unique.sort((left, right) => Number(right.active) - Number(left.active) || left.path.localeCompare(right.path));
	if (unique.length === 0) return 'No notes are open.';
	const lines = ['Open notes:', ...unique.map((note) => `- ${note.path}${note.active ? ' (active)' : ''}`)];
	return lines.join('\n');
}

export function formatTree(entries: readonly TreeEntry[], configDir: string, limit = TREE_LIMIT): string {
	const unique: TreeEntry[] = [];
	const seen = new Set<string>();
	for (const entry of entries) {
		if (!entry.path || pathInConfigDir(entry.path, configDir) || seen.has(entry.path)) continue;
		seen.add(entry.path);
		unique.push(entry);
	}
	unique.sort((a, b) => a.path.localeCompare(b.path) || a.kind.localeCompare(b.kind));
	if (unique.length === 0) return 'Nothing is below that folder.';
	const shown = unique.slice(0, limit);
	const lines = shown.map((entry) => `- ${entry.kind} ${entry.path}`);
	if (unique.length > shown.length) lines.push(`${unique.length - shown.length} more items are not listed.`);
	return lines.join('\n');
}

export function orphanPaths(notes: readonly string[], links: readonly { source: string; destination: string }[], configDir: string): string[] {
	const linked = new Set<string>();
	for (const link of links) {
		if (link.source && link.destination && link.source !== link.destination) linked.add(link.destination);
	}
	return notes.filter((notePath) => notePath && !pathInConfigDir(notePath, configDir) && !linked.has(notePath));
}

export function formatOrphans(paths: readonly string[], configDir: string, limit = ORPHAN_LIMIT): string {
	const unique: string[] = [];
	const seen = new Set<string>();
	for (const notePath of paths) {
		if (!notePath || pathInConfigDir(notePath, configDir) || seen.has(notePath)) continue;
		seen.add(notePath);
		unique.push(notePath);
	}
	unique.sort((a, b) => a.localeCompare(b));
	if (unique.length === 0) return 'No notes are unlinked.';
	const shown = unique.slice(0, limit);
	const lines = [`Notes nothing links to:`, ...shown.map((notePath) => `- ${notePath}`)];
	if (unique.length > shown.length) lines.push(`${unique.length - shown.length} more notes are not listed.`);
	return lines.join('\n');
}

export function formatFolderLinks(destinations: readonly string[], configDir: string, limit = FOLDER_LINK_LIMIT): string {
	const unique: string[] = [];
	const seen = new Set<string>();
	for (const destination of destinations) {
		if (!destination || pathInConfigDir(destination, configDir) || seen.has(destination)) continue;
		seen.add(destination);
		unique.push(destination);
	}
	unique.sort((a, b) => a.localeCompare(b));
	if (unique.length === 0) return 'No links out of that folder.';
	const shown = unique.slice(0, limit);
	const lines = shown.map((destination) => `- ${destination}`);
	if (unique.length > shown.length) lines.push(`${unique.length - shown.length} more links are not listed.`);
	return lines.join('\n');
}

export const FIND_LIMIT = 40;

export interface NamedNote {
	path: string;
	aliases: readonly string[];
}

export function findNamedNotes(notes: readonly NamedNote[], query: string, limit = FIND_LIMIT): string {
	const wanted = query.trim().toLowerCase();
	if (!wanted) return 'Name a note.';
	const ranked = notes
		.map((note) => ({ note, rank: nameRank(note, wanted) }))
		.filter((item) => item.rank >= 0)
		.sort((a, b) => a.rank - b.rank || a.note.path.localeCompare(b.note.path));
	if (ranked.length === 0) return `No notes named "${query.trim()}".`;
	const shown = ranked.slice(0, limit);
	const lines = shown.map((item) => `- ${item.note.path}`);
	const more = ranked.length > shown.length ? `\n${ranked.length - shown.length} more notes are not listed.` : '';
	return `Notes named "${query.trim()}":\n${lines.join('\n')}${more}`;
}

function nameRank(note: NamedNote, wanted: string): number {
	const name = fileTitle(note.path).toLowerCase();
	const aliases = note.aliases.map((alias) => alias.trim().toLowerCase()).filter((alias) => alias.length > 0);
	if (name === wanted) return 0;
	if (aliases.some((alias) => alias === wanted)) return 1;
	if (name.startsWith(wanted)) return 2;
	if (aliases.some((alias) => alias.startsWith(wanted))) return 3;
	if (name.includes(wanted)) return 4;
	if (aliases.some((alias) => alias.includes(wanted))) return 5;
	return -1;
}

function fileTitle(notePath: string): string {
	const base = notePath.split('/').pop() ?? notePath;
	return base.toLowerCase().endsWith('.md') ? base.slice(0, -3) : base;
}

export const PROPERTY_LIMIT = 200;
export const PROPERTY_VALUE_LIMIT = 40;

export interface PropertyNote {
	path: string;
	frontmatter: Record<string, unknown> | null;
}

export function formatPropertyNames(notes: readonly PropertyNote[], prefix: string | null, limit = PROPERTY_LIMIT): string {
	const counts = new Map<string, { name: string; notes: number }>();
	for (const note of notes) {
		const seen = new Set<string>();
		for (const name of propertyNames(note.frontmatter)) {
			const key = name.toLowerCase();
			if (seen.has(key)) continue;
			seen.add(key);
			const existing = counts.get(key);
			if (existing) existing.notes += 1;
			else counts.set(key, { name, notes: 1 });
		}
	}
	const needle = prefix?.trim().toLowerCase() ?? '';
	const rows = [...counts.values()].filter((row) => !needle || row.name.toLowerCase().startsWith(needle));
	rows.sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()));
	if (rows.length === 0) return needle ? `No properties under ${prefix?.trim()}.` : 'No properties.';
	const shown = rows.slice(0, limit);
	const title = needle ? `Properties under ${prefix?.trim()}:` : 'Properties:';
	const lines = shown.map((row) => `- ${row.name} (${row.notes} ${row.notes === 1 ? 'note' : 'notes'})`);
	const more = rows.length > shown.length ? `\n${rows.length - shown.length} more properties are not listed.` : '';
	return `${title}\n${lines.join('\n')}${more}`;
}

export function formatPropertyValues(notes: readonly PropertyNote[], property: string, limit = PROPERTY_VALUE_LIMIT): string {
	const wanted = property.trim();
	if (!wanted) return 'Name a property.';
	const counts = new Map<string, { value: string; notes: number }>();
	let used = 0;
	for (const note of notes) {
		const value = propertyByName(note.frontmatter, wanted);
		if (value === undefined) continue;
		used += 1;
		const seen = new Set<string>();
		for (const text of propertyValues(value)) {
			const key = text.toLowerCase();
			if (seen.has(key)) continue;
			seen.add(key);
			const existing = counts.get(key);
			if (existing) existing.notes += 1;
			else counts.set(key, { value: text, notes: 1 });
		}
	}
	if (used === 0) return `No notes have ${wanted}.`;
	const rows = [...counts.values()].sort((a, b) => a.value.toLowerCase().localeCompare(b.value.toLowerCase()));
	if (rows.length === 0) return `${wanted} is set on ${used} ${used === 1 ? 'note' : 'notes'} and the values are empty.`;
	const shown = rows.slice(0, limit);
	const lines = shown.map((row) => `- ${row.value} (${row.notes} ${row.notes === 1 ? 'note' : 'notes'})`);
	const more = rows.length > shown.length ? `\n${rows.length - shown.length} more values are not listed.` : '';
	return `Values of ${wanted}:\n${lines.join('\n')}${more}`;
}

export const PROPERTY_NOTE_LIMIT = 40;
export const PROPERTY_FIELD_LIMIT = 12;

export interface PropertyMatch {
	property: string;
	value: string | null;
	missing: boolean;
}

export function formatPropertyNotes(notes: readonly PropertyNote[], match: PropertyMatch, scope: string | null = null, limit = PROPERTY_NOTE_LIMIT): string {
	const name = match.property.trim();
	if (!name || name.toLowerCase() === 'position') return 'Name a property.';
	if (name.includes('\n') || name.includes(':')) return 'A property name has no colon or line break.';
	const wanted = comparableProperty(match.value ?? '');
	if (match.missing && wanted) return 'Pass a value, or set missing to true.';
	if (!match.missing && !wanted) return 'Pass a value, or set missing to true.';
	const matched = notes
		.filter((note) => noteHasProperty(note.frontmatter, name, wanted, match.missing))
		.sort((a, b) => a.path.localeCompare(b.path));
	const title = propertyMatchTitle(name, wanted, match.missing, scope);
	if (matched.length === 0) return `No notes match. ${title.replace(/:$/, '')}.`;
	const shown = matched.slice(0, limit);
	const lines = [title];
	for (const note of shown) {
		lines.push(`- ${note.path}`);
		for (const field of propertyFields(note.frontmatter)) lines.push(field);
	}
	if (matched.length > shown.length) lines.push(`${matched.length - shown.length} more notes match.`);
	return lines.join('\n');
}

function propertyMatchTitle(name: string, value: string, missing: boolean, scope: string | null): string {
	const where = scope ? ` in ${scope}` : '';
	if (missing) return `Notes${where} with no ${name}:`;
	return `Notes${where} where ${name} is ${value}:`;
}

function noteHasProperty(frontmatter: Record<string, unknown> | null, name: string, value: string, missing: boolean): boolean {
	const found = propertyByName(frontmatter, name);
	if (missing) return found === undefined;
	if (found === undefined) return false;
	return propertyValues(found).some((text) => comparableProperty(text) === value);
}

function propertyFields(frontmatter: Record<string, unknown> | null): string[] {
	if (!frontmatter) return [];
	const lines: string[] = [];
	for (const key of Object.keys(frontmatter)) {
		if (key === 'position') continue;
		const value = propertyField(frontmatter[key]);
		if (!value) continue;
		lines.push(`  ${key}: ${value}`);
		if (lines.length >= PROPERTY_FIELD_LIMIT) break;
	}
	return lines;
}

function propertyField(value: unknown): string {
	let text = '';
	if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') text = String(value);
	else if (Array.isArray(value)) text = value.map((item) => propertyField(item)).filter((item) => item.length > 0).join(', ');
	else if (value && typeof value === 'object') text = JSON.stringify(value);
	text = text.replace(/\s+/g, ' ').trim();
	return text.length > 120 ? `${text.slice(0, 117)}…` : text;
}

function comparableProperty(value: string): string {
	return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

function propertyNames(frontmatter: Record<string, unknown> | null): string[] {
	if (!frontmatter) return [];
	return Object.keys(frontmatter).filter((key) => key !== 'position' && key.trim().length > 0);
}

function propertyByName(frontmatter: Record<string, unknown> | null, name: string): unknown {
	if (!frontmatter) return undefined;
	const key = Object.keys(frontmatter).find((item) => item.toLowerCase() === name.toLowerCase() && item !== 'position');
	return key ? frontmatter[key] : undefined;
}

function propertyValues(value: unknown): string[] {
	if (Array.isArray(value)) {
		const texts: string[] = [];
		for (const item of value) {
			const text = propertyText(item);
			if (text) texts.push(text);
		}
		return texts;
	}
	const text = propertyText(value);
	return text ? [text] : [];
}

export const LINK_LIST_LIMIT = 40;

export interface MissingLink {
	source: string;
	name: string;
}

export function formatUnresolved(links: readonly MissingLink[], limit = LINK_LIST_LIMIT): string {
	const rows = [...links].sort((a, b) => a.source.localeCompare(b.source) || a.name.localeCompare(b.name));
	if (rows.length === 0) return 'No unresolved links.';
	const shown = rows.slice(0, limit);
	const lines = shown.map((link) => `- ${link.source}: ${link.name}`);
	const more = rows.length > shown.length ? `\n${rows.length - shown.length} more links are not listed.` : '';
	return `Unresolved links:\n${lines.join('\n')}${more}`;
}

export interface HeadingLink {
	source: string;
	heading: string;
}

export function formatHeadingLinks(links: readonly HeadingLink[], heading: string, limit = LINK_LIST_LIMIT): string {
	const rows = [...links].sort((a, b) => a.source.localeCompare(b.source));
	const title = heading.trim();
	if (rows.length === 0) return `No notes link to ${title}.`;
	const shown = rows.slice(0, limit);
	const lines = shown.map((link) => `- ${link.source}: ${link.heading}`);
	const more = rows.length > shown.length ? `\n${rows.length - shown.length} more notes are not listed.` : '';
	return `Notes that link to ${title}:\n${lines.join('\n')}${more}`;
}

export function linkHeading(link: string, heading: string): string | null {
	const hash = link.indexOf('#');
	if (hash < 0) return null;
	const subpath = link.slice(hash + 1).split('#')[0] ?? '';
	if (!subpath || subpath.startsWith('^')) return null;
	let text = subpath;
	try {
		text = decodeURIComponent(subpath);
	} catch {
		text = subpath;
	}
	const found = text.trim().replace(/\s+/g, ' ');
	const wanted = heading.trim().replace(/^#+\s*/, '').replace(/\s+/g, ' ');
	if (!found || found.toLowerCase() !== wanted.toLowerCase()) return null;
	return found;
}

export function linkPath(link: string): string {
	const hash = link.indexOf('#');
	return (hash < 0 ? link : link.slice(0, hash)).trim();
}

export const RECENT_LIMIT = 20;

export interface DatedPath {
	path: string;
	time: number;
}

export function formatRecent(opened: readonly string[] | null, changed: readonly DatedPath[], created: readonly DatedPath[], configDir: string, limit = RECENT_LIMIT): string {
	return [
		opened === null ? 'Opened recently:\nNot available.' : formatPathList('Opened recently', opened, configDir, limit),
		formatPathList('Changed recently', newest(changed, limit), configDir, limit),
		formatPathList('Created recently', newest(created, limit), configDir, limit),
	].join('\n\n');
}

function formatPathList(title: string, paths: readonly string[], configDir: string, limit: number): string {
	const unique: string[] = [];
	const seen = new Set<string>();
	for (const path of paths) {
		if (!path || pathInConfigDir(path, configDir) || seen.has(path)) continue;
		seen.add(path);
		unique.push(path);
	}
	if (unique.length === 0) return `${title}:\nNone.`;
	const shown = unique.slice(0, limit);
	const more = unique.length > shown.length ? `\n${unique.length - shown.length} more notes are not listed.` : '';
	return `${title}:\n${shown.map((path) => `- ${path}`).join('\n')}${more}`;
}

function newest(items: readonly DatedPath[], limit: number): string[] {
	return [...items].sort((a, b) => b.time - a.time || a.path.localeCompare(b.path)).slice(0, limit).map((item) => item.path);
}

function propertyText(value: unknown): string {
	if (value === null || value === undefined) return '';
	if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
		return String(value).replace(/\s+/g, ' ').trim().slice(0, 120);
	}
	try {
		return JSON.stringify(value).replace(/\s+/g, ' ').trim().slice(0, 120);
	} catch {
		return '';
	}
}
