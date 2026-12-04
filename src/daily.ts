// Today's daily-note path. The date string is already formatted.

import { noteCreatePath } from './note-text';

export function dailyNotePath(folder: string, formatted: string, configDir: string): { path: string } | { error: string } {
	const name = formatted.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
	if (!name) return { error: 'The daily note date is empty.' };
	const prefix = folder.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
	return noteCreatePath(prefix ? `${prefix}/${name}` : name, configDir);
}
