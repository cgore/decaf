// Resolves a chat's extra roots. Link lists read root notes. An older map stays a folder list.
// This file does not import turn-context or git-tools.

import { TFile, type App } from 'obsidian';
import { pathInConfigDir } from './note-text';
import { inspectRootFolder } from './root-path';
import type { RootType, RootVersionControl, RootWrites } from './root-note';
import { mergeRootLinks } from './project-roots';
import { readRoots } from './roots';

export interface ExtraRoot {
	id: string;
	folder: string | null;
	type: RootType;
	versionControl: RootVersionControl;
	writes: RootWrites;
	notePath: string | null;
	legacy: boolean;
	problem: string | null;
	pathProblem: string | null;
	link: string;
}

export interface RootNoteRow {
	path: string;
	name: string;
	id: string;
	mtime: number;
}

const VAULT_NAME = 'The name vault is the running vault.';
const CLASH = 'That root name is used more than once.';
const MISSING_NOTE = 'That root note is missing.';
const NOT_ROOT = 'That note is not a Decaf root.';
const UNNAMED = 'That root note has no name.';
const BAD_TYPE = 'That root type is not vault, code, or folder.';
const BAD_VERSION = 'That version control is not none or git.';
const BAD_WRITES = 'That writes setting is not allow or refuse.';
const BAD_PATHS = 'decaf-root-paths could not be read.';

export function extraRoots(app: App, markdown: string, sourcePath: string, machine: string, vaultPath: string): { roots: ExtraRoot[] } | { error: string } {
	const read = readRoots(markdown);
	if (read.error) return { error: read.error };
	if (read.links === null) {
		const legacy = legacyRoots(read.map.ids, read.map.byId, machine, vaultPath);
		if ('error' in legacy) return legacy;
		return { roots: legacy };
	}
	return extraRootsFromLinks(app, read.links, sourcePath, machine, vaultPath);
}

export function extraRootsForChat(app: App, chatMarkdown: string, projectMarkdown: string | readonly string[] | null, sourcePath: string, machine: string, vaultPath: string): { roots: ExtraRoot[] } | { error: string } {
	if (!projectMarkdown || (typeof projectMarkdown !== 'string' && projectMarkdown.length === 0)) return extraRoots(app, chatMarkdown, sourcePath, machine, vaultPath);
	const merged = mergeRootLinks(projectMarkdown, chatMarkdown);
	if (merged.error) return { error: merged.error };
	const linked = extraRootsFromLinks(app, merged.links, sourcePath, machine, vaultPath);
	if ('error' in linked) return linked;
	if (!merged.legacy) return linked;
	const older = extraRoots(app, chatMarkdown, sourcePath, machine, vaultPath);
	if ('error' in older) return older;
	return { roots: [...linked.roots, ...older.roots] };
}

function extraRootsFromLinks(app: App, links: readonly string[], sourcePath: string, machine: string, vaultPath: string): { roots: ExtraRoot[] } {
	const counts = rootNameCounts(app);
	return { roots: links.map((link) => resolveLink(app, link, sourcePath, counts, machine, vaultPath)) };
}

export function listRootNotes(app: App): RootNoteRow[] {
	const rows: RootNoteRow[] = [];
	for (const file of app.vault.getMarkdownFiles()) {
		if (pathInConfigDir(file.path, app.vault.configDir)) continue;
		const fm = frontmatterOf(app, file);
		if (!fm || fm.decaf !== 'root') continue;
		const id = fmString(fm, 'decaf-root-name') ?? '';
		rows.push({ path: file.path, name: file.basename, id, mtime: file.stat.mtime });
	}
	rows.sort((left, right) => left.name.localeCompare(right.name) || left.path.localeCompare(right.path));
	return rows;
}

export function rootChipText(root: ExtraRoot, machine: string): string {
	if (root.problem === CLASH) return 'Used more than once';
	if (root.problem === MISSING_NOTE) return 'Missing note';
	if (root.problem) return root.problem;
	if (root.folder) return root.folder;
	if (root.pathProblem) return root.pathProblem;
	return `Missing on ${machine}`;
}

function legacyRoots(ids: readonly string[], byId: Readonly<Record<string, { paths: Record<string, string> } | undefined>>, machine: string, vaultPath: string): ExtraRoot[] | { error: string } {
	const roots: ExtraRoot[] = [];
	for (const id of ids) {
		if (id === 'vault') return { error: VAULT_NAME };
		const raw = byId[id]?.paths[machine] ?? '';
		const checked = raw ? inspectRootFolder(raw, vaultPath) : null;
		roots.push({
			id,
			folder: checked && 'path' in checked ? checked.path : null,
			type: 'folder',
			versionControl: 'none',
			writes: 'allow',
			notePath: null,
			legacy: true,
			problem: null,
			pathProblem: null,
			link: '',
		});
	}
	return roots;
}

function resolveLink(app: App, link: string, sourcePath: string, counts: ReadonlyMap<string, number>, machine: string, vaultPath: string): ExtraRoot {
	const blank = (problem: string, notePath: string | null): ExtraRoot => ({
		id: '',
		folder: null,
		type: 'folder',
		versionControl: 'none',
		writes: 'allow',
		notePath,
		legacy: false,
		problem,
		pathProblem: null,
		link,
	});
	const dest = app.metadataCache.getFirstLinkpathDest(link, sourcePath);
	if (!(dest instanceof TFile)) return blank(MISSING_NOTE, null);
	if (pathInConfigDir(dest.path, app.vault.configDir)) return blank('That path is inside the configuration folder.', dest.path);
	const fm = frontmatterOf(app, dest);
	if (!fm || fm.decaf !== 'root') return blank(NOT_ROOT, dest.path);
	const name = fmString(fm, 'decaf-root-name') ?? '';
	if (!name) return blank(UNNAMED, dest.path);
	const type = oneField(fm, 'decaf-root-type', ['vault', 'code', 'folder'] as const, 'folder', BAD_TYPE);
	if (typeof type !== 'string') return { ...blank(type.error, dest.path), id: name };
	const versionControl = oneField(fm, 'decaf-version-control', ['none', 'git'] as const, 'none', BAD_VERSION);
	if (typeof versionControl !== 'string') return { ...blank(versionControl.error, dest.path), id: name, type };
	const writes = oneField(fm, 'decaf-writes', ['allow', 'refuse'] as const, 'allow', BAD_WRITES);
	if (typeof writes !== 'string') return { ...blank(writes.error, dest.path), id: name, type, versionControl };
	const paths = pathMap(fm['decaf-root-paths']);
	if ('error' in paths) return { ...blank(paths.error, dest.path), id: name, type, versionControl, writes };
	let problem: string | null = null;
	if (name === 'vault') problem = VAULT_NAME;
	else if ((counts.get(name) ?? 0) > 1) problem = CLASH;
	const raw = paths[machine]?.trim() ?? '';
	if (!raw) {
		return { id: name, folder: null, type, versionControl, writes, notePath: dest.path, legacy: false, problem, pathProblem: null, link };
	}
	const checked = inspectRootFolder(raw, vaultPath);
	if ('error' in checked) {
		return { id: name, folder: null, type, versionControl, writes, notePath: dest.path, legacy: false, problem, pathProblem: checked.error, link };
	}
	return { id: name, folder: checked.path, type, versionControl, writes, notePath: dest.path, legacy: false, problem, pathProblem: null, link };
}

function rootNameCounts(app: App): Map<string, number> {
	const counts = new Map<string, number>();
	for (const row of listRootNotes(app)) {
		if (!row.id || row.id === 'vault') continue;
		counts.set(row.id, (counts.get(row.id) ?? 0) + 1);
	}
	return counts;
}

function frontmatterOf(app: App, file: TFile): Record<string, unknown> | null {
	const fm = app.metadataCache.getFileCache(file)?.frontmatter;
	if (!fm || typeof fm !== 'object') return null;
	return fm;
}

function fmString(fm: Record<string, unknown>, key: string): string | null {
	if (!Object.prototype.hasOwnProperty.call(fm, key)) return null;
	const value = fm[key];
	if (typeof value === 'string') {
		const text = value.trim();
		return text ? text : null;
	}
	if (typeof value === 'number' && Number.isFinite(value)) return String(value);
	if (typeof value === 'boolean') return String(value);
	return null;
}

function oneField<T extends string>(fm: Record<string, unknown>, key: string, allowed: readonly T[], fallback: T, invalid: string): T | { error: string } {
	if (!Object.prototype.hasOwnProperty.call(fm, key)) return fallback;
	const value = fm[key];
	if (value === null || value === '') return fallback;
	const text = typeof value === 'string' ? value.trim() : typeof value === 'number' && Number.isFinite(value) ? String(value) : typeof value === 'boolean' ? String(value) : null;
	if (text === null || text === '') return text === '' ? fallback : { error: invalid };
	if ((allowed as readonly string[]).includes(text)) return text as T;
	return { error: invalid };
}

function pathMap(value: unknown): Record<string, string> | { error: string } {
	if (value === undefined || value === null) return {};
	if (typeof value !== 'object' || Array.isArray(value)) return { error: BAD_PATHS };
	const paths: Record<string, string> = {};
	for (const [key, item] of Object.entries(value)) {
		if (typeof item !== 'string') return { error: BAD_PATHS };
		paths[key] = item;
	}
	return paths;
}
