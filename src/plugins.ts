// Plugin lists and the checks behind install, enable, and restricted mode.
// Nothing here talks to Obsidian. The version pick matches Obsidian's installer.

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

export const DECAF_PLUGIN_ID = 'decaf';

export const COMMUNITY_CATALOG_URL = 'https://raw.githubusercontent.com/obsidianmd/obsidian-releases/HEAD/community-plugins.json';

const PLUGIN_ID = /^[a-zA-Z0-9._-]+$/;
const WINDOWS_DEVICE = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i;
const RELEASE_VERSION = /^[A-Za-z0-9._+-]+$/;
const GITHUB_REPO = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;

export type PluginFilter = 'core' | 'community';

export type PluginActionName = 'install' | 'uninstall' | 'enable' | 'disable' | 'reload' | 'restrict';

export interface PluginChange {
	action: PluginActionName;
	title: string;
	detail: string;
	note: string;
	id: string;
	pluginKind: 'core' | 'community' | '';
	enable: boolean;
	restrict: 'on' | 'off' | '';
	repo: string;
	version: string;
	manifestName: string;
}

export interface CorePluginInfo {
	id: string;
	name: string;
	enabled: boolean;
	canEnable: boolean;
	canDisable: boolean;
}

export interface CommunityPluginInfo {
	id: string;
	name: string;
	version: string;
	author: string;
	description: string;
	enabled: boolean;
}

export interface PluginSnapshot {
	readable: boolean;
	core: readonly CorePluginInfo[];
	community: readonly CommunityPluginInfo[];
	restricted: boolean | null;
	canInstall: boolean;
	canUninstall: boolean;
	canEnableCommunity: boolean;
	canDisableCommunity: boolean;
	canReloadCommunity: boolean;
	canReadRestrict: boolean;
	canSetRestrict: boolean;
}

export interface PluginListItem {
	id: string;
	name: string;
	version: string;
	group: PluginFilter;
}

export interface ResolvedInstall {
	id: string;
	name: string;
	repo: string;
	version: string;
}

export function pluginIdError(id: string): string | null {
	if (!PLUGIN_ID.test(id) || id === '.' || id === '..' || id === '__proto__' || id.endsWith('.') || WINDOWS_DEVICE.test(id)) {
		return 'That plugin id is not valid.';
	}
	return null;
}

export function readPluginFilter(value: string | null): PluginFilter | null | { error: string } {
	if (value === null) return null;
	const text = value.trim();
	if (!text) return null;
	if (text === 'core' || text === 'community') return text;
	return { error: 'Pass filter as core or community.' };
}

export function githubPluginUrl(repo: string, file: 'manifest.json' | 'versions.json'): string | null {
	if (!GITHUB_REPO.test(repo)) return null;
	return `https://raw.githubusercontent.com/${repo}/HEAD/${file}`;
}

export function releaseVersion(value: string): string | null {
	if (!RELEASE_VERSION.test(value)) return null;
	if (value.includes('..') || value.startsWith('.') || value.endsWith('.')) return null;
	if (value === '__proto__' || value === 'constructor' || value === 'prototype') return null;
	return value;
}

// True when the running app is older than the version a plugin release requires.
export function appOlderThan(appVersion: string, minimum: string): boolean {
	const app = versionParts(appVersion);
	const required = versionParts(minimum);
	if (!required) return false;
	if (!app) return true;
	return compareParts(app, required) < 0;
}

export function compatiblePluginVersion(
	appVersion: string,
	manifest: { version?: string; minAppVersion?: string },
	versions: Record<string, unknown> | null,
): string | null {
	const current = releaseVersion(manifest.version?.trim() || '') ?? null;
	const minimum = manifest.minAppVersion?.trim() ?? '';
	if (!appVersion || !minimum || !appOlderThan(appVersion, minimum)) return current;
	if (!versions) return null;
	let chosen: string | null = null;
	for (const version of Object.keys(versions)) {
		if (!Object.prototype.hasOwnProperty.call(versions, version)) continue;
		const safe = releaseVersion(version);
		if (!safe) continue;
		if (requirementBlocks(appVersion, versions[version])) continue;
		if (!chosen || appOlderThan(chosen, safe)) chosen = safe;
	}
	return chosen;
}

export function formatPluginList(plugins: readonly PluginListItem[], filter: PluginFilter | null, versions: boolean, limit = PLUGIN_LIMIT): string {
	const groups: PluginFilter[] = filter ? [filter] : ['community', 'core'];
	return groups.map((group) => formatListed(group, plugins, versions, limit)).join('\n\n');
}

export function formatPluginDetail(plugin: CommunityPluginInfo & { group: 'community' } | CorePluginInfo & { group: 'core' }): string {
	const name = pluginLabel(plugin.id, plugin.name).name;
	if (plugin.group === 'core') {
		return [`type: core`, `name: ${name}`, `enabled: ${plugin.enabled ? 'yes' : 'no'}`].join('\n');
	}
	const lines = [
		'type: community',
		`name: ${name}`,
		`version: ${plugin.version || 'unknown'}`,
		`author: ${plugin.author || 'unknown'}`,
		`enabled: ${plugin.enabled ? 'yes' : 'no'}`,
	];
	const description = plugin.description.trim();
	if (description) lines.push(`description: ${description.length > 1000 ? `${description.slice(0, 1000)}…` : description}`);
	return lines.join('\n');
}

export function describeInstalled(snapshot: PluginSnapshot, filter: PluginFilter | null, versions: boolean): string {
	if (!snapshot.readable) return 'Plugins could not be read.';
	const items: PluginListItem[] = [];
	if (filter !== 'community') {
		for (const plugin of snapshot.core) items.push({ id: plugin.id, name: plugin.name, version: '', group: 'core' });
	}
	if (filter !== 'core') {
		for (const plugin of snapshot.community) items.push({ id: plugin.id, name: plugin.name, version: plugin.version, group: 'community' });
	}
	return formatPluginList(items, filter, versions);
}

export function describePlugin(snapshot: PluginSnapshot, id: string): string {
	const target = findPlugin(snapshot, id, null);
	if ('error' in target) return target.error;
	if (target.kind === 'core') return formatPluginDetail({ ...target.plugin, group: 'core' });
	return formatPluginDetail({ ...target.plugin, group: 'community' });
}

export function restrictState(snapshot: PluginSnapshot): string {
	if (!snapshot.readable) return 'Plugins could not be read.';
	if (!snapshot.canReadRestrict || snapshot.restricted === null) return 'Restricted mode could not be read.';
	return snapshot.restricted ? 'Restricted mode is on.' : 'Restricted mode is off.';
}

export function planEnable(snapshot: PluginSnapshot, id: string, filter: PluginFilter | null): { change: PluginChange; text: string } | { error: string } {
	const problem = enableProblem(snapshot, id, filter);
	if (problem) return { error: problem };
	const target = findPlugin(snapshot, id, filter);
	if ('error' in target) return target;
	const name = pluginLabel(target.plugin.id, target.plugin.name).name;
	const change = blankChange({
		action: 'enable',
		title: `Enable ${name}`,
		detail: target.plugin.id,
		note: 'Accept turns this plugin on.',
		id: target.plugin.id,
		pluginKind: target.kind,
	});
	return { change, text: waiting(`enable ${name}`, 'The plugin is not changed yet.') };
}

export function planDisable(snapshot: PluginSnapshot, id: string, filter: PluginFilter | null): { change: PluginChange; text: string } | { error: string } {
	const problem = disableProblem(snapshot, id, filter);
	if (problem) return { error: problem };
	const target = findPlugin(snapshot, id, filter);
	if ('error' in target) return target;
	const name = pluginLabel(target.plugin.id, target.plugin.name).name;
	const change = blankChange({
		action: 'disable',
		title: `Disable ${name}`,
		detail: target.plugin.id,
		note: 'Accept turns this plugin off.',
		id: target.plugin.id,
		pluginKind: target.kind,
	});
	return { change, text: waiting(`disable ${name}`, 'The plugin is not changed yet.') };
}

export function planReload(snapshot: PluginSnapshot, id: string): { change: PluginChange; text: string } | { error: string } {
	const problem = reloadProblem(snapshot, id);
	if (problem) return { error: problem };
	const target = findPlugin(snapshot, id, null);
	if ('error' in target) return target;
	const name = pluginLabel(target.plugin.id, target.plugin.name).name;
	const change = blankChange({
		action: 'reload',
		title: `Reload ${name}`,
		detail: target.plugin.id,
		note: 'Accept reloads this plugin.',
		id: target.plugin.id,
		pluginKind: target.kind,
	});
	return { change, text: waiting(`reload ${name}`, 'The plugin is not reloaded yet.') };
}

export function planUninstall(snapshot: PluginSnapshot, id: string): { change: PluginChange; text: string } | { error: string } {
	const problem = uninstallProblem(snapshot, id);
	if (problem) return { error: problem };
	const plugin = snapshot.community.find((item) => item.id === id);
	if (!plugin) return { error: `Plugin "${id}" is not installed.` };
	const name = pluginLabel(plugin.id, plugin.name).name;
	const version = plugin.version ? `\n${plugin.version}` : '';
	const change = blankChange({
		action: 'uninstall',
		title: `Uninstall ${name}`,
		detail: `${plugin.id}${version}`,
		note: 'Accept removes this community plugin. Undo does not bring it back.',
		id: plugin.id,
		pluginKind: 'community',
		version: plugin.version,
	});
	return { change, text: waiting(`uninstall ${name}`, 'The plugin is not removed yet.') };
}

export function planInstall(snapshot: PluginSnapshot, resolved: ResolvedInstall, enable: boolean): { change: PluginChange; text: string } | { error: string } {
	const problem = installProblem(snapshot, resolved);
	if (problem) return { error: problem };
	const name = pluginLabel(resolved.id, resolved.name).name;
	const versionLabel = resolved.version ? ` ${resolved.version}` : '';
	const change = blankChange({
		action: 'install',
		title: enable ? `Install and enable ${name}` : `Install ${name}`,
		detail: `${resolved.id}\n${name}${versionLabel}\n${resolved.repo}`,
		note: enable
			? 'Accept downloads this community plugin and turns it on. Undo does not remove it.'
			: 'Accept downloads this community plugin into the vault. Undo does not remove it.',
		id: resolved.id,
		pluginKind: 'community',
		enable,
		repo: resolved.repo,
		version: resolved.version,
		manifestName: resolved.name || resolved.id,
	});
	const verb = enable ? 'install and enable' : 'install';
	return { change, text: waiting(`${verb} ${name}${versionLabel}`, 'The plugin is not installed yet.') };
}

export function planRestrict(snapshot: PluginSnapshot, mode: 'on' | 'off'): { change: PluginChange; text: string } | { error: string } {
	const problem = restrictProblem(snapshot, mode);
	if (problem) return { error: problem };
	const turningOn = mode === 'on';
	const change = blankChange({
		action: 'restrict',
		title: turningOn ? 'Turn restricted mode on' : 'Turn restricted mode off',
		detail: turningOn
			? 'Community plugins stop. Obsidian reloads.'
			: 'Community plugins that were enabled start again. Obsidian reloads.',
		note: turningOn
			? 'Accept turns restricted mode on and reloads Obsidian. Community plugins stay off until restricted mode is turned off.'
			: 'Accept turns restricted mode off and reloads Obsidian.',
		restrict: mode,
	});
	return { change, text: waiting(`turn restricted mode ${mode}`, 'Obsidian reloads only after Accept.') };
}

export function confirmPluginAction(snapshot: PluginSnapshot, change: PluginChange): string | null {
	if (change.action === 'enable') return enableProblem(snapshot, change.id, change.pluginKind || null);
	if (change.action === 'disable') return disableProblem(snapshot, change.id, change.pluginKind || null);
	if (change.action === 'reload') return reloadProblem(snapshot, change.id);
	if (change.action === 'uninstall') return uninstallProblem(snapshot, change.id);
	if (change.action === 'install') {
		return installProblem(snapshot, { id: change.id, name: change.manifestName, repo: change.repo, version: change.version });
	}
	if (change.action === 'restrict') return restrictProblem(snapshot, change.restrict === 'off' ? 'off' : 'on');
	return 'That plugin change is not recognized.';
}

export async function resolveCommunityInstall(
	id: string,
	appVersion: string,
	fetchJson: (url: string) => Promise<unknown>,
): Promise<ResolvedInstall | { error: string }> {
	const idError = pluginIdError(id);
	if (idError) return { error: idError };
	let catalog: unknown;
	try {
		catalog = await fetchJson(COMMUNITY_CATALOG_URL);
	} catch (error) {
		return { error: fetchFailure(error, 'The community plugin directory could not be read.') };
	}
	const entry = catalogEntry(catalog, id);
	if ('error' in entry) return entry;
	const manifestUrl = githubPluginUrl(entry.repo, 'manifest.json');
	if (!manifestUrl) return { error: 'That plugin has no public GitHub repository.' };
	let manifestData: unknown;
	try {
		manifestData = await fetchJson(manifestUrl);
	} catch (error) {
		return { error: fetchFailure(error, 'The plugin manifest could not be read.') };
	}
	const manifest = readManifest(manifestData, id);
	if ('error' in manifest) return manifest;
	let versions: Record<string, unknown> | null = null;
	if (appVersion && manifest.minAppVersion && appOlderThan(appVersion, manifest.minAppVersion)) {
		const versionsUrl = githubPluginUrl(entry.repo, 'versions.json');
		if (!versionsUrl) return { error: 'No compatible version was found for this Obsidian version.' };
		try {
			const body = await fetchJson(versionsUrl);
			versions = asRecord(body);
		} catch {
			versions = null;
		}
	}
	const version = compatiblePluginVersion(appVersion, manifest, versions);
	if (!version) return { error: 'No compatible version was found for this Obsidian version.' };
	const name = manifest.name || entry.name || id;
	return { id, name, repo: entry.repo, version };
}

function enableProblem(snapshot: PluginSnapshot, id: string, filter: PluginFilter | null): string | null {
	const target = findPlugin(snapshot, id, filter);
	if ('error' in target) return target.error;
	if (target.plugin.enabled) return `Plugin "${id}" is already enabled.`;
	if (target.kind === 'core') {
		if (!target.plugin.canEnable) return 'This Obsidian cannot enable that plugin.';
		return null;
	}
	if (!snapshot.canEnableCommunity) return 'This Obsidian cannot enable that plugin.';
	return null;
}

function disableProblem(snapshot: PluginSnapshot, id: string, filter: PluginFilter | null): string | null {
	const refused = selfRefusal('disable', id);
	if (refused) return refused;
	const target = findPlugin(snapshot, id, filter);
	if ('error' in target) return target.error;
	if (!target.plugin.enabled) return `Plugin "${id}" is already disabled.`;
	if (target.kind === 'core') {
		if (!target.plugin.canDisable) return 'This Obsidian cannot disable that plugin.';
		return null;
	}
	if (!snapshot.canDisableCommunity) return 'This Obsidian cannot disable that plugin.';
	return null;
}

function reloadProblem(snapshot: PluginSnapshot, id: string): string | null {
	const refused = selfRefusal('reload', id);
	if (refused) return refused;
	const target = findPlugin(snapshot, id, null);
	if ('error' in target) return target.error;
	if (!target.plugin.enabled) return `Plugin "${id}" is not enabled.`;
	if (target.kind === 'core') {
		if (!target.plugin.canDisable || !target.plugin.canEnable) return 'This Obsidian cannot reload that plugin.';
		return null;
	}
	if (!snapshot.canReloadCommunity) return 'This Obsidian cannot reload that plugin.';
	return null;
}

function uninstallProblem(snapshot: PluginSnapshot, id: string): string | null {
	const refused = selfRefusal('uninstall', id);
	if (refused) return refused;
	const idError = requirePluginId(snapshot, id);
	if (idError) return idError;
	if (snapshot.core.some((plugin) => plugin.id === id) && !snapshot.community.some((plugin) => plugin.id === id)) {
		return 'Core plugins stay with Obsidian.';
	}
	if (!snapshot.community.some((plugin) => plugin.id === id)) return `Plugin "${id}" is not installed.`;
	if (!snapshot.canUninstall) return 'This Obsidian cannot uninstall a community plugin.';
	return null;
}

export function installRequestError(snapshot: PluginSnapshot, id: string): string | null {
	const idError = requirePluginId(snapshot, id);
	if (idError) return idError;
	if (snapshot.core.some((plugin) => plugin.id === id)) return 'Core plugins stay with Obsidian.';
	if (snapshot.community.some((plugin) => plugin.id === id)) return `Plugin "${id}" is already installed.`;
	if (!snapshot.canInstall) return 'This Obsidian cannot install a community plugin.';
	return null;
}

function installProblem(snapshot: PluginSnapshot, resolved: ResolvedInstall): string | null {
	const local = installRequestError(snapshot, resolved.id);
	if (local) return local;
	if (!releaseVersion(resolved.version) || !GITHUB_REPO.test(resolved.repo)) return 'That plugin could not be installed.';
	return null;
}

function restrictProblem(snapshot: PluginSnapshot, mode: 'on' | 'off'): string | null {
	if (!snapshot.readable) return 'Plugins could not be read.';
	if (!snapshot.canReadRestrict || snapshot.restricted === null) return 'Restricted mode could not be read.';
	if (!snapshot.canSetRestrict) return 'This Obsidian cannot change restricted mode.';
	if (mode === 'on' && snapshot.restricted) return 'Restricted mode is already on.';
	if (mode === 'off' && !snapshot.restricted) return 'Restricted mode is already off.';
	return null;
}

function selfRefusal(action: 'disable' | 'uninstall' | 'reload', id: string): string | null {
	if (id !== DECAF_PLUGIN_ID) return null;
	if (action === 'disable') return 'Decaf will not disable itself. Turn it off under Settings, Community plugins.';
	if (action === 'uninstall') return 'Decaf will not uninstall itself. Turn it off under Settings, Community plugins, then remove its folder.';
	return 'Decaf will not reload itself. Use Reload app without saving.';
}

function findPlugin(
	snapshot: PluginSnapshot,
	id: string,
	filter: PluginFilter | null,
): { kind: 'core'; plugin: CorePluginInfo } | { kind: 'community'; plugin: CommunityPluginInfo } | { error: string } {
	const idError = requirePluginId(snapshot, id);
	if (idError) return { error: idError };
	const core = snapshot.core.find((plugin) => plugin.id === id);
	const community = snapshot.community.find((plugin) => plugin.id === id);
	if (filter === 'core') return core ? { kind: 'core', plugin: core } : { error: `Core plugin "${id}" is not installed.` };
	if (filter === 'community') return community ? { kind: 'community', plugin: community } : { error: `Community plugin "${id}" is not installed.` };
	if (core) return { kind: 'core', plugin: core };
	if (community) return { kind: 'community', plugin: community };
	return { error: `Plugin "${id}" is not installed.` };
}

function requirePluginId(snapshot: PluginSnapshot, id: string): string | null {
	if (!snapshot.readable) return 'Plugins could not be read.';
	return pluginIdError(id);
}

function blankChange(change: Partial<PluginChange> & Pick<PluginChange, 'action' | 'title' | 'detail' | 'note'>): PluginChange {
	return {
		action: change.action,
		title: change.title,
		detail: change.detail,
		note: change.note,
		id: change.id ?? '',
		pluginKind: change.pluginKind ?? '',
		enable: change.enable ?? false,
		restrict: change.restrict ?? '',
		repo: change.repo ?? '',
		version: change.version ?? '',
		manifestName: change.manifestName ?? '',
	};
}

function waiting(action: string, pending: string): string {
	return `A preview is waiting to ${action}. The user accepts or rejects it in the chat. ${pending}`;
}

function formatListed(group: PluginFilter, plugins: readonly PluginListItem[], versions: boolean, limit: number): string {
	const title = group === 'core' ? 'Core plugins' : 'Community plugins';
	const unique: PluginListItem[] = [];
	const seen = new Set<string>();
	for (const plugin of plugins) {
		if (plugin.group !== group || !plugin.id || seen.has(plugin.id)) continue;
		seen.add(plugin.id);
		unique.push(plugin);
	}
	unique.sort((a, b) => a.id.localeCompare(b.id) || a.name.localeCompare(b.name));
	if (unique.length === 0) return `${title}:\nNone.`;
	const shown = unique.slice(0, limit);
	const lines = shown.map((plugin) => {
		const name = pluginLabel(plugin.id, plugin.name).name;
		const version = versions && plugin.version ? ` (${plugin.version})` : '';
		return `- ${plugin.id}: ${name}${version}`;
	});
	if (unique.length > shown.length) lines.push(`${unique.length - shown.length} more plugins are not listed.`);
	return `${title}:\n${lines.join('\n')}`;
}

function requirementBlocks(appVersion: string, required: unknown): boolean {
	if (typeof required !== 'string') return false;
	return appOlderThan(appVersion, required);
}

function versionParts(value: string): number[] | null {
	if (!value || typeof value !== 'string') return null;
	let valid = true;
	const parts = value.split('.').map((part) => {
		const parsed = parseInt(part, 10);
		if (Number.isNaN(parsed)) valid = false;
		return parsed;
	});
	return valid ? parts : null;
}

function compareParts(left: readonly number[], right: readonly number[]): number {
	const length = Math.min(left.length, right.length);
	for (let index = 0; index < length; index += 1) {
		const a = left[index] ?? 0;
		const b = right[index] ?? 0;
		if (a !== b) return a < b ? -1 : 1;
	}
	return Math.sign(left.length - right.length);
}

function catalogEntry(data: unknown, id: string): { name: string; repo: string } | { error: string } {
	if (!Array.isArray(data)) return { error: 'The community plugin directory could not be read.' };
	for (const item of data) {
		const record = asRecord(item);
		if (!record || record.id !== id) continue;
		const repo = typeof record.repo === 'string' ? record.repo : '';
		const name = typeof record.name === 'string' ? record.name.trim() : '';
		if (!repo) return { error: 'That plugin has no public GitHub repository.' };
		return { name, repo };
	}
	return { error: `Plugin "${id}" is not in the community plugin directory.` };
}

function readManifest(data: unknown, id: string): { name: string; version: string; minAppVersion: string } | { error: string } {
	const record = asRecord(data);
	if (!record || typeof record.id !== 'string') return { error: 'The plugin manifest could not be read.' };
	if (record.id !== id) return { error: 'The plugin manifest id does not match.' };
	return {
		name: typeof record.name === 'string' ? record.name.trim() : '',
		version: typeof record.version === 'string' ? record.version.trim() : '',
		minAppVersion: typeof record.minAppVersion === 'string' ? record.minAppVersion.trim() : '',
	};
}

function asRecord(value: unknown): Record<string, unknown> | null {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
	return value as Record<string, unknown>;
}

function fetchFailure(error: unknown, fallback: string): string {
	if (error instanceof Error && error.message) return error.message;
	return fallback;
}
