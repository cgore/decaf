// Enabled plugin names. Nothing here talks to Obsidian.

export const PLUGIN_LIMIT = 200;

export interface PluginName {
	id: string;
	name: string;
}

export function formatPlugins(community: readonly PluginName[], core: readonly PluginName[], limit = PLUGIN_LIMIT): string {
	return [formatGroup('Community plugins', community, limit), formatGroup('Core plugins', core, limit)].join('\n\n');
}

export function pluginLabel(id: string, name: string | null | undefined): PluginName {
	const cleanId = id.trim();
	const cleanName = name?.trim() ?? '';
	return { id: cleanId, name: cleanName && cleanName !== cleanId ? cleanName : labelFromId(cleanId) };
}

function formatGroup(title: string, plugins: readonly PluginName[], limit: number): string {
	const unique: PluginName[] = [];
	const seen = new Set<string>();
	for (const plugin of plugins) {
		if (!plugin.id || seen.has(plugin.id)) continue;
		seen.add(plugin.id);
		unique.push(plugin);
	}
	unique.sort((a, b) => a.id.localeCompare(b.id) || a.name.localeCompare(b.name));
	if (unique.length === 0) return `${title}:\nNone.`;
	const shown = unique.slice(0, limit);
	const lines = shown.map((plugin) => `- ${plugin.id}: ${plugin.name}`);
	if (unique.length > shown.length) lines.push(`${unique.length - shown.length} more plugins are not listed.`);
	return `${title}:\n${lines.join('\n')}`;
}

function labelFromId(id: string): string {
	const words = id.split(/[-_\s]+/).filter((part) => part.length > 0).join(' ');
	if (!words) return id;
	return words.charAt(0).toUpperCase() + words.slice(1);
}
