// Pure helpers for vault listings. Nothing here talks to Obsidian or the disk.

import path from 'path';
import { cleanNotePath } from './note-text';

export function vaultFolder(raw: string): { folder: string } | { error: string } {
	const cleaned = cleanNotePath(raw).replace(/\/+$/, '');
	if (!cleaned) return { error: 'Name a folder.' };
	if (path.win32.isAbsolute(cleaned) || path.posix.isAbsolute(cleaned)) return { error: 'Name a folder inside the vault.' };
	const parts = cleaned.split('/').filter((part) => part.length > 0);
	if (parts.length === 0 || parts.some((part) => part === '.' || part === '..')) return { error: 'That path is outside the vault.' };
	if (parts[0] === '.obsidian') return { error: 'That path is inside .obsidian.' };
	return { folder: parts.join('/') };
}

export function pathInFolder(notePath: string, folder: string): boolean {
	return notePath.startsWith(`${folder}/`);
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
