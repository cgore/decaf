// Reads a tag list. Nothing here talks to Obsidian or runs Git.

import { formatStamp } from './date-format';

export const GIT_TAG_FORMAT = '%(refname:short)%00%(objecttype)%00%(subject)%00%(creatordate:unix)';
export const GIT_TAG_SORT_KEY = 'decaf-git-tag-sort';
export const GIT_TAG_DIR_KEY = 'decaf-git-tag-dir';

export type GitTagSort = 'date' | 'version' | 'name';
export type GitTagDir = 'asc' | 'desc';

export interface GitTagRef {
	name: string;
	subject: string;
	date: number;
	annotated: boolean;
}

export function parseGitTags(stdout: string): GitTagRef[] {
	const tags: GitTagRef[] = [];
	for (const line of stdout.split(/\r?\n/)) {
		if (!line) continue;
		const parts = line.split('\0');
		const name = parts[0]?.trim() ?? '';
		if (!name) continue;
		const date = Number(parts[3] ?? '');
		tags.push({
			name,
			subject: (parts[2] ?? '').trim(),
			date: Number.isFinite(date) ? date : 0,
			annotated: parts[1] === 'tag',
		});
	}
	return tags;
}

export function gitTagSort(saved: unknown): GitTagSort {
	if (saved === 'version' || saved === 'name' || saved === 'date') return saved;
	return 'date';
}

export function gitTagDefaultDir(sort: GitTagSort): GitTagDir {
	return sort === 'name' ? 'asc' : 'desc';
}

export function gitTagDir(saved: unknown, sort: GitTagSort): GitTagDir {
	if (saved === 'asc' || saved === 'desc') return saved;
	return gitTagDefaultDir(sort);
}

export function gitTagVersionCompare(left: string, right: string): number {
	const a = versionParts(left);
	const b = versionParts(right);
	const n = Math.max(a.length, b.length);
	for (let i = 0; i < n; i++) {
		const x = a[i];
		const y = b[i];
		if (x === undefined) return -1;
		if (y === undefined) return 1;
		if (typeof x === 'number' && typeof y === 'number') {
			if (x !== y) return x - y;
			continue;
		}
		const xs = String(x);
		const ys = String(y);
		if (xs !== ys) return xs < ys ? -1 : 1;
	}
	return 0;
}

export function sortGitTags(tags: readonly GitTagRef[], sort: GitTagSort, dir: GitTagDir): GitTagRef[] {
	const sign = dir === 'asc' ? 1 : -1;
	return [...tags].sort((left, right) => {
		const primary = sort === 'date'
			? left.date - right.date
			: sort === 'version'
				? gitTagVersionCompare(left.name, right.name)
				: left.name < right.name ? -1 : left.name > right.name ? 1 : 0;
		const order = primary !== 0 ? primary : left.name < right.name ? -1 : left.name > right.name ? 1 : 0;
		return order * sign;
	});
}

export function gitTagDefaultSelection(tags: readonly GitTagRef[]): string | null {
	return sortGitTags(tags, 'date', 'desc')[0]?.name ?? null;
}

export function gitTagNamed(tags: readonly GitTagRef[], name: string): GitTagRef | null {
	return tags.find((tag) => tag.name === name) ?? null;
}

export function formatGitTagDate(unix: number): string {
	if (!Number.isFinite(unix) || unix <= 0) return '';
	return formatStamp('YYYY-MM-DD HH:mm', unix * 1000);
}

export function gitTagNameWidth(tags: readonly GitTagRef[]): number {
	return tags.reduce((width, tag) => Math.max(width, tag.name.length), 4);
}

function versionParts(name: string): (string | number)[] {
	return name.split(/(\d+)/).filter((part) => part.length > 0).map((part) => /^\d+$/.test(part) ? Number(part) : part.toLowerCase());
}
