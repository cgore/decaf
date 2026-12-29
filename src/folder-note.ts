// Folder-note paths from Folder Note Revamped's configured type and name.
// Nothing here talks to Obsidian.

export type FolderNoteType = 'inside' | 'outside' | 'index';

export interface FolderNoteSettings {
	type: FolderNoteType;
	name: string;
}

export const FOLDER_NOTE_PLUGIN_ID = 'folder-note-revamped';

export function normalizeFolderNoteSettings(type: unknown, name: unknown): FolderNoteSettings {
	const kind = type === 'outside' || type === 'index' || type === 'inside' ? type : 'inside';
	const base = typeof name === 'string' && name.trim() ? name.trim().replace(/\.md$/i, '') : '_about_';
	return { type: kind, name: base };
}

export function folderNotePath(folderPath: string, settings: FolderNoteSettings): string {
	const folder = folderPath.replace(/\\/g, '/').replace(/\/+$/u, '');
	const base = folder.split('/').pop() ?? folder;
	if (settings.type === 'index') return `${folder}/${settings.name}.md`;
	if (settings.type === 'outside') return `${folder}.md`;
	return `${folder}/${base}.md`;
}

export function folderPathForNote(notePath: string, settings: FolderNoteSettings): string | null {
	const path = notePath.replace(/\\/g, '/');
	if (!path.toLowerCase().endsWith('.md')) return null;
	const trimmed = path.slice(0, -3);
	if (settings.type === 'outside') return trimmed;
	const slash = trimmed.lastIndexOf('/');
	if (slash < 0) return null;
	const folder = trimmed.slice(0, slash);
	const base = trimmed.slice(slash + 1);
	if (settings.type === 'index') return base === settings.name ? folder : null;
	const folderName = folder.split('/').pop() ?? '';
	return base === folderName ? folder : null;
}

export function folderNoteFolder(notePath: string, settings: FolderNoteSettings): string | null {
	return folderPathForNote(notePath, settings);
}
