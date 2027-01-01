// Builds a repository file tree and reads blame and history. Nothing here talks to Obsidian or runs Git.

import { formatStamp } from './date-format';

export const GIT_FILES_WORK_TREE = 'Work tree';
export const GIT_FILES_TEXT_LIMIT = 100_000;
export const GIT_FILES_IMAGE_LIMIT = 10 * 1024 * 1024;
export const GIT_FILES_HISTORY_FORMAT = '%x1e%H%x1f%h%x1f%an%x1f%aI%x1f%s';
export const GIT_FILES_REF_FORMAT = '%(refname:short)';

export type GitFilesMark = 'unstaged' | 'staged' | 'untracked' | 'ignored' | 'conflict';
export type GitFilesView = 'contents' | 'blame' | 'diff' | 'history';
export type GitFilesKind = 'text' | 'image' | 'binary';

export interface GitFilesEntry {
	name: string;
	path: string;
	kind: 'dir' | 'file';
	children: GitFilesEntry[];
	files: string[];
}

export interface GitFilesBlameLine {
	commit: string;
	short: string;
	author: string;
	date: string;
	text: string;
}

export interface GitFilesHistoryCommit {
	id: string;
	short: string;
	author: string;
	date: string;
	subject: string;
	path: string;
}

const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg', 'bmp']);

export function gitFilesIsWorkTree(rev: string): boolean {
	const text = rev.trim();
	return text.length === 0 || text.toLowerCase() === GIT_FILES_WORK_TREE.toLowerCase();
}

export function gitFilesRevLabel(rev: string): string {
	return gitFilesIsWorkTree(rev) ? GIT_FILES_WORK_TREE : rev.trim();
}

export function gitFilesView(saved: unknown): GitFilesView {
	if (saved === 'blame' || saved === 'diff' || saved === 'history' || saved === 'contents') return saved;
	return 'contents';
}

export function gitFilesTree(paths: readonly string[]): GitFilesEntry[] {
	const root: GitFilesEntry = { name: '', path: '', kind: 'dir', children: [], files: [] };
	for (const raw of paths) {
		const path = raw.replace(/\\/g, '/').replace(/\/+$/, '');
		if (!path) continue;
		const parts = path.split('/').filter((part) => part.length > 0);
		if (parts.length === 0) continue;
		let node = root;
		root.files.push(path);
		for (let index = 0; index < parts.length; index += 1) {
			const name = parts[index] ?? '';
			const childPath = parts.slice(0, index + 1).join('/');
			const kind = index === parts.length - 1 ? 'file' : 'dir';
			let child = node.children.find((item) => item.name === name && item.kind === kind);
			if (!child) {
				child = { name, path: childPath, kind, children: [], files: [] };
				node.children.push(child);
			}
			child.files.push(path);
			node = child;
		}
	}
	sortFiles(root);
	return root.children;
}

export function filterGitFilesTree(entries: readonly GitFilesEntry[], query: string): GitFilesEntry[] {
	const needle = query.trim().toLowerCase();
	if (!needle) return [...entries];
	const kept: GitFilesEntry[] = [];
	for (const entry of entries) {
		if (entry.kind === 'file') {
			if (entry.path.toLowerCase().includes(needle) || entry.name.toLowerCase().includes(needle)) kept.push(entry);
			continue;
		}
		const children = filterGitFilesTree(entry.children, needle);
		if (children.length === 0) continue;
		kept.push({
			...entry,
			children,
			files: children.flatMap((child) => child.files),
		});
	}
	return kept;
}

export function gitFilesFilterOpens(entries: readonly GitFilesEntry[], query: string): Set<string> {
	const open = new Set<string>();
	if (!query.trim()) return open;
	collectDirs(filterGitFilesTree(entries, query), open);
	return open;
}

export function gitFilesMarks(
	paths: readonly string[],
	status: {
		conflicts: readonly { path: string }[];
		untracked: readonly { path: string }[];
		unstaged: readonly { path: string }[];
		staged: readonly { path: string }[];
	},
	ignored: readonly string[],
): Record<string, GitFilesMark[]> {
	const marks: Record<string, GitFilesMark[]> = {};
	const add = (path: string, mark: GitFilesMark) => {
		const list = marks[path] ?? [];
		if (!list.includes(mark)) list.push(mark);
		marks[path] = list;
	};
	for (const file of status.conflicts) add(file.path, 'conflict');
	for (const file of status.unstaged) add(file.path, 'unstaged');
	for (const file of status.staged) add(file.path, 'staged');
	for (const file of status.untracked) add(file.path, 'untracked');
	const ignoredSet = new Set(ignored);
	for (const path of paths) {
		if (ignoredSet.has(path)) add(path, 'ignored');
	}
	return marks;
}

export function gitFilesMarkText(marks: readonly GitFilesMark[] | undefined): string {
	if (!marks || marks.length === 0) return '';
	return marks.map((mark) => markLabel(mark)).join(', ');
}

export function gitFilesHasPath(paths: readonly string[], path: string): boolean {
	return paths.includes(path);
}

export function gitFilesKind(path: string, bytes: Uint8Array): GitFilesKind {
	if (gitFilesImageMime(path)) return 'image';
	if (gitFilesIsBinary(bytes)) return 'binary';
	return 'text';
}

export function gitFilesImageMime(path: string): string | null {
	const name = path.replace(/\\/g, '/');
	const dot = name.lastIndexOf('.');
	if (dot < 0) return null;
	const ext = name.slice(dot + 1).toLowerCase();
	if (!IMAGE_EXT.has(ext)) return null;
	if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
	if (ext === 'svg') return 'image/svg+xml';
	return `image/${ext}`;
}

export function gitFilesIsBinary(bytes: Uint8Array): boolean {
	const limit = Math.min(bytes.length, 8000);
	for (let index = 0; index < limit; index += 1) {
		if (bytes[index] === 0) return true;
	}
	return false;
}

export function gitFilesText(bytes: Uint8Array, limit = GIT_FILES_TEXT_LIMIT): { text: string; cut: boolean } {
	const text = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
	if (text.length <= limit) return { text, cut: false };
	return { text: text.slice(0, limit), cut: true };
}

export function parseGitFilesBlame(stdout: string): GitFilesBlameLine[] {
	const lines: GitFilesBlameLine[] = [];
	const rows = stdout.split(/\r?\n/);
	let commit = '';
	let author = '';
	let date = '';
	for (const row of rows) {
		if (!row) continue;
		if (row.startsWith('\t')) {
			lines.push({
				commit,
				short: commit.slice(0, 7),
				author,
				date,
				text: row.slice(1),
			});
			continue;
		}
		const header = /^([0-9a-f]{7,40})\s+\d+\s+\d+/.exec(row);
		if (header) {
			commit = header[1] ?? '';
			author = '';
			date = '';
			continue;
		}
		if (row.startsWith('author ')) {
			author = row.slice(7);
			continue;
		}
		if (row.startsWith('author-time ')) {
			const seconds = Number(row.slice(12));
			date = Number.isFinite(seconds) ? formatStamp('YYYY-MM-DD HH:mm', seconds * 1000) : '';
		}
	}
	return lines;
}

export function parseGitFilesHistory(stdout: string, fallbackPath: string): GitFilesHistoryCommit[] {
	const commits: GitFilesHistoryCommit[] = [];
	for (const block of stdout.split('\x1e')) {
		const text = block.replace(/^\r?\n/, '');
		if (!text.trim()) continue;
		const lines = text.split(/\r?\n/);
		const head = lines[0] ?? '';
		const parts = head.split('\x1f');
		const id = (parts[0] ?? '').trim();
		if (!id) continue;
		commits.push({
			id,
			short: (parts[1] ?? '').trim() || id.slice(0, 7),
			author: (parts[2] ?? '').trim(),
			date: formatHistoryDate(parts[3] ?? ''),
			subject: (parts[4] ?? '').trim(),
			path: historyPath(lines.slice(1), fallbackPath),
		});
	}
	return commits;
}

export function gitFilesHistoryIndex(history: readonly GitFilesHistoryCommit[], rev: string, workTree: boolean): number {
	if (workTree) return -1;
	const needle = rev.trim().toLowerCase();
	if (!needle) return -1;
	return history.findIndex((commit) => commit.id.toLowerCase() === needle || commit.id.toLowerCase().startsWith(needle) || commit.short.toLowerCase() === needle);
}

export function gitFilesHistoryStep(
	history: readonly GitFilesHistoryCommit[],
	rev: string,
	workTree: boolean,
	step: -1 | 1,
): GitFilesHistoryCommit | 'work-tree' | null {
	if (history.length === 0) return null;
	if (workTree) return step < 0 ? history[0] ?? null : null;
	const index = gitFilesHistoryIndex(history, rev, false);
	if (index < 0) return step < 0 ? history[0] ?? null : 'work-tree';
	if (step > 0) return index === 0 ? 'work-tree' : history[index - 1] ?? null;
	return history[index + 1] ?? null;
}

export function gitFilesRevMatches(typed: string, names: readonly string[]): string[] {
	const needle = typed.trim().toLowerCase();
	const pool = [GIT_FILES_WORK_TREE, ...names];
	const seen = new Set<string>();
	const matches: string[] = [];
	for (const name of pool) {
		const key = name.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		if (!needle || key.startsWith(needle)) matches.push(name);
	}
	return matches;
}

export function gitFilesNextMatch(typed: string, names: readonly string[], current: string): string | null {
	const matches = gitFilesRevMatches(typed, names);
	if (matches.length === 0) return null;
	const index = matches.findIndex((name) => name === current);
	if (index < 0) return matches[0] ?? null;
	return matches[(index + 1) % matches.length] ?? null;
}

export function parseGitFilesRefs(stdout: string): string[] {
	const names: string[] = [];
	const seen = new Set<string>();
	for (const line of stdout.split(/\r?\n/)) {
		const name = line.trim();
		if (!name || name.endsWith('/HEAD') || seen.has(name)) continue;
		seen.add(name);
		names.push(name);
	}
	return names;
}

export function gitFilesDiffOther(current: string, asked: string): string {
	const text = asked.trim();
	if (text) return text;
	return gitFilesIsWorkTree(current) ? 'HEAD' : 'HEAD';
}

export function gitFilesCutNote(): string {
	return 'The file was cut at 100000 characters.';
}

function sortFiles(node: GitFilesEntry): void {
	node.children.sort((left, right) => {
		if (left.kind !== right.kind) return left.kind === 'dir' ? -1 : 1;
		return left.name.localeCompare(right.name);
	});
	for (const child of node.children) sortFiles(child);
}

function collectDirs(entries: readonly GitFilesEntry[], open: Set<string>): void {
	for (const entry of entries) {
		if (entry.kind !== 'dir') continue;
		open.add(entry.path);
		collectDirs(entry.children, open);
	}
}

function markLabel(mark: GitFilesMark): string {
	if (mark === 'unstaged') return 'unstaged';
	if (mark === 'staged') return 'staged';
	if (mark === 'untracked') return 'untracked';
	if (mark === 'ignored') return 'ignored';
	return 'conflict';
}

function formatHistoryDate(iso: string): string {
	const then = Date.parse(iso);
	if (!Number.isFinite(then)) return '';
	return formatStamp('YYYY-MM-DD HH:mm', then);
}

function historyPath(lines: readonly string[], fallback: string): string {
	for (const line of lines) {
		const text = line.trim();
		if (!text) continue;
		const parts = text.split('\t');
		const status = parts[0] ?? '';
		if (status.startsWith('R') || status.startsWith('C')) return (parts[2] ?? parts[1] ?? fallback).trim() || fallback;
		if (parts[1]) return parts[1].trim();
	}
	return fallback;
}
