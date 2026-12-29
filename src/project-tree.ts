// Folder-based project nesting. Parent comes from the folder path.
// Nothing here talks to Obsidian.

import { folderPathForNote, type FolderNoteSettings } from './folder-note';

export function slashPath(path: string): string {
	return path.replace(/\\/g, '/').replace(/\/+$/u, '');
}

export function parentFolder(notePath: string): string {
	const path = slashPath(notePath);
	const cut = path.lastIndexOf('/');
	return cut < 0 ? '' : path.slice(0, cut);
}

export function projectScopeFolder(notePath: string, folderNote: FolderNoteSettings | null): string | null {
	const path = slashPath(notePath);
	if (folderNote) {
		const owned = folderPathForNote(path, folderNote);
		if (owned) return owned;
	}
	const folder = parentFolder(path);
	return folder ? folder : null;
}

export function noteInSubfolder(notePath: string, folder: string): boolean {
	const path = slashPath(notePath);
	const root = slashPath(folder);
	if (!root) return false;
	return path.startsWith(`${root}/`) && parentFolder(path) !== root;
}

export function isChildProject(childPath: string, parentPath: string, folderNote: FolderNoteSettings | null): boolean {
	const child = slashPath(childPath);
	const parent = slashPath(parentPath);
	if (!child || child === parent) return false;
	const scope = projectScopeFolder(parent, folderNote);
	if (!scope) return false;
	return noteInSubfolder(child, scope);
}

export function parentProject(childPath: string, projects: readonly string[], folderNote: FolderNoteSettings | null): string | null {
	let best: string | null = null;
	let bestLen = -1;
	for (const candidate of projects) {
		if (!isChildProject(childPath, candidate, folderNote)) continue;
		const scope = projectScopeFolder(candidate, folderNote);
		const len = scope?.length ?? -1;
		if (len > bestLen || (len === bestLen && best !== null && slashPath(candidate).localeCompare(slashPath(best)) < 0)) {
			best = candidate;
			bestLen = len;
		}
	}
	return best;
}

export function ancestorChain(projectPath: string, projects: readonly string[], folderNote: FolderNoteSettings | null): string[] {
	const chain: string[] = [];
	const seen = new Set<string>();
	let current: string | null = slashPath(projectPath);
	const listed = projects.map((path) => slashPath(path));
	while (current && !seen.has(current)) {
		seen.add(current);
		chain.push(current);
		current = parentProject(current, listed, folderNote);
	}
	return chain.reverse();
}
