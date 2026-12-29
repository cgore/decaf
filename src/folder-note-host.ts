import type { App } from 'obsidian';
import { FOLDER_NOTE_PLUGIN_ID, normalizeFolderNoteSettings, type FolderNoteSettings } from './folder-note';

interface PluginHost {
	plugins?: {
		enabledPlugins?: { has?: (id: string) => boolean };
		plugins?: Record<string, { settings?: { folderNoteType?: unknown; folderNoteName?: unknown } } | undefined>;
	};
}

export function folderNoteSettings(app: App): FolderNoteSettings | null {
	const host = app as App & PluginHost;
	const enabled = host.plugins?.enabledPlugins;
	const on = enabled instanceof Set ? enabled.has(FOLDER_NOTE_PLUGIN_ID) : typeof enabled?.has === 'function' && enabled.has(FOLDER_NOTE_PLUGIN_ID);
	if (!on) return null;
	const settings = host.plugins?.plugins?.[FOLDER_NOTE_PLUGIN_ID]?.settings;
	return normalizeFolderNoteSettings(settings?.folderNoteType, settings?.folderNoteName);
}
