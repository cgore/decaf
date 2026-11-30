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
