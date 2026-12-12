// Reads and changes Obsidian's installed plugins. The preview is accepted in the chat.

import { lookup } from 'dns/promises';
import { apiVersion, requestUrl, type App } from 'obsidian';
import type { NoteProposal } from './note-text';
import { ProposalGate, queuedPreviewLead } from './proposal-gate';
import {
	COMMUNITY_CATALOG_URL,
	confirmPluginAction,
	describeInstalled,
	describePlugin,
	installRequestError,
	planDisable,
	planEnable,
	planInstall,
	planReload,
	planRestrict,
	planUninstall,
	pluginIdError,
	readPluginFilter,
	resolveCommunityInstall,
	restrictState,
	type CommunityPluginInfo,
	type CorePluginInfo,
	type PluginChange,
	type PluginFilter,
	type PluginSnapshot,
} from './plugins';
import { argFlag, argString } from './tools';
import { publicUrl, refusePrivateHost } from './web';

const PLUGIN_TOOLS = new Set(['plugins', 'plugin', 'plugin_install', 'plugin_uninstall', 'plugin_enable', 'plugin_disable', 'plugin_reload', 'plugins_restrict']);

interface ManifestRecord {
	name?: string;
	version?: string;
	author?: string;
	description?: string;
}

interface CommunityHost {
	manifests?: Record<string, ManifestRecord | undefined>;
	enabledPlugins?: Set<string>;
	enablePluginAndSave?: (id: string) => Promise<unknown>;
	disablePluginAndSave?: (id: string) => Promise<unknown>;
	disablePlugin?: (id: string) => Promise<unknown>;
	enablePlugin?: (id: string) => Promise<unknown>;
	loadManifests?: () => Promise<unknown>;
	uninstallPlugin?: (id: string) => Promise<unknown>;
	installPlugin?: (repo: string, version: string, manifest: { id: string; name: string }) => Promise<unknown>;
	isEnabled?: () => boolean;
	setEnable?: (enabled: boolean) => Promise<unknown>;
}

interface CoreRecord {
	enabled?: boolean;
	instance?: { name?: string };
	enable?: (save: boolean) => Promise<unknown> | void;
	disable?: (save: boolean) => Promise<unknown> | void;
}

interface InternalHost {
	plugins?: Record<string, CoreRecord | undefined>;
	getPluginById?: (id: string) => CoreRecord | null;
}

export function isPluginTool(name: string): boolean {
	return PLUGIN_TOOLS.has(name);
}

export async function runPluginTool(
	name: string,
	app: App,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
	allowFetch: (url: string) => Promise<string | null>,
	proposals: ProposalGate,
): Promise<string> {
	if (name === 'plugins') return listPlugins(app, args);
	if (name === 'plugin') return onePlugin(app, args);
	if (name === 'plugins_restrict' && !argFlag(args, 'on', false) && !argFlag(args, 'off', false)) return restrictState(readPluginSnapshot(app));
	if (name === 'plugin_install') {
		const early = installEarly(app, args);
		if (early) return early;
		const allowed = await allowFetch(COMMUNITY_CATALOG_URL);
		if (allowed) return allowed;
	}
	const result = await proposals.run(() => proposePlugin(name, app, args, onProposal));
	return result.text;
}

export async function applyPlugin(app: App, change: PluginChange): Promise<void> {
	const problem = confirmPluginAction(readPluginSnapshot(app), change);
	if (problem) throw new Error(problem);
	if (change.action === 'install') {
		await installCommunity(app, change);
		return;
	}
	if (change.action === 'uninstall') {
		await uninstallCommunity(app, change.id);
		return;
	}
	if (change.action === 'enable') {
		await enableOne(app, change);
		return;
	}
	if (change.action === 'disable') {
		await disableOne(app, change);
		return;
	}
	if (change.action === 'reload') {
		await reloadOne(app, change);
		return;
	}
	if (change.action === 'restrict') {
		await setRestricted(app, change.restrict === 'on');
		return;
	}
	throw new Error('That plugin change is not recognized.');
}

export function readPluginSnapshot(app: App): PluginSnapshot {
	const community = communityHost(app);
	const internal = internalHost(app);
	const core: CorePluginInfo[] = [];
	for (const [id, record] of Object.entries(internal?.plugins ?? {})) {
		if (!record) continue;
		const name = typeof record.instance?.name === 'string' ? record.instance.name : '';
		core.push({
			id,
			name,
			enabled: record.enabled === true,
			canEnable: typeof record.enable === 'function',
			canDisable: typeof record.disable === 'function',
		});
	}
	const enabled = community?.enabledPlugins instanceof Set ? community.enabledPlugins : null;
	const installed: CommunityPluginInfo[] = [];
	for (const [id, manifest] of Object.entries(community?.manifests ?? {})) {
		if (!manifest) continue;
		installed.push({
			id,
			name: typeof manifest.name === 'string' ? manifest.name : '',
			version: typeof manifest.version === 'string' ? manifest.version : '',
			author: typeof manifest.author === 'string' ? manifest.author : '',
			description: typeof manifest.description === 'string' ? manifest.description : '',
			enabled: enabled?.has(id) === true,
		});
	}
	let restricted: boolean | null = null;
	if (typeof community?.isEnabled === 'function') {
		try {
			const enabledPlugins = community.isEnabled();
			restricted = enabledPlugins === true ? false : enabledPlugins === false ? true : null;
		} catch {
			restricted = null;
		}
	}
	return {
		readable: community !== undefined || internal !== undefined,
		core,
		community: installed,
		restricted,
		canInstall: typeof community?.installPlugin === 'function',
		canUninstall: typeof community?.uninstallPlugin === 'function',
		canEnableCommunity: typeof community?.enablePluginAndSave === 'function',
		canDisableCommunity: typeof community?.disablePluginAndSave === 'function',
		canReloadCommunity: typeof community?.disablePlugin === 'function' && typeof community.loadManifests === 'function' && typeof community.enablePlugin === 'function',
		canReadRestrict: typeof community?.isEnabled === 'function',
		canSetRestrict: typeof community?.setEnable === 'function',
	};
}

async function proposePlugin(
	name: string,
	app: App,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
): Promise<{ text: string; proposed: boolean }> {
	const snapshot = readPluginSnapshot(app);
	if (name === 'plugin_install') return proposeInstall(app, args, onProposal);
	if (name === 'plugins_restrict') return finishPlan(planRestrict(snapshot, argFlag(args, 'on', false) ? 'on' : 'off'), onProposal);
	const id = pluginId(args);
	if ('error' in id) return { text: id.error, proposed: false };
	const filter = pluginFilter(args);
	if ('error' in filter) return { text: filter.error, proposed: false };
	if (name === 'plugin_enable') return finishPlan(planEnable(snapshot, id.value, filter.value), onProposal);
	if (name === 'plugin_disable') return finishPlan(planDisable(snapshot, id.value, filter.value), onProposal);
	if (name === 'plugin_reload') return finishPlan(planReload(snapshot, id.value), onProposal);
	if (name === 'plugin_uninstall') return finishPlan(planUninstall(snapshot, id.value), onProposal);
	return { text: `Unknown tool ${name}.`, proposed: false };
}

async function proposeInstall(
	app: App,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
): Promise<{ text: string; proposed: boolean }> {
	const id = pluginId(args);
	if ('error' in id) return { text: id.error, proposed: false };
	const resolved = await resolveCommunityInstall(id.value, apiVersion, (url) => fetchPublicJson(url));
	if ('error' in resolved) return { text: resolved.error, proposed: false };
	return finishPlan(planInstall(readPluginSnapshot(app), resolved, argFlag(args, 'enable', false)), onProposal);
}

function installEarly(app: App, args: Record<string, unknown>): string | null {
	const id = pluginId(args);
	if ('error' in id) return id.error;
	return installRequestError(readPluginSnapshot(app), id.value);
}

function listPlugins(app: App, args: Record<string, unknown>): string {
	const filter = pluginFilter(args);
	if ('error' in filter) return filter.error;
	return describeInstalled(readPluginSnapshot(app), filter.value, argFlag(args, 'versions', false));
}

function onePlugin(app: App, args: Record<string, unknown>): string {
	const id = pluginId(args);
	if ('error' in id) return id.error;
	return describePlugin(readPluginSnapshot(app), id.value);
}

function finishPlan(
	plan: { change: PluginChange; text: string } | { error: string },
	onProposal: (proposal: NoteProposal) => number,
): { text: string; proposed: boolean } {
	if ('error' in plan) return { text: plan.error, proposed: false };
	const behind = onProposal({ kind: 'plugin', ...plan.change });
	return { text: `${queuedPreviewLead(behind)}${plan.text}`, proposed: true };
}

async function installCommunity(app: App, change: PluginChange): Promise<void> {
	const plugins = communityHost(app);
	if (typeof plugins?.installPlugin !== 'function') throw new Error('This Obsidian cannot install a community plugin.');
	const installed = await plugins.installPlugin(change.repo, change.version, { id: change.id, name: change.manifestName || change.id });
	if (!installed) throw new Error(`Could not install ${change.id}.`);
	if (!change.enable) return;
	if (typeof plugins.enablePluginAndSave !== 'function') throw new Error(`Installed ${change.id}, and it did not turn on.`);
	const enabled = await plugins.enablePluginAndSave(change.id);
	if (!enabled) throw new Error(`Installed ${change.id}, and it did not turn on.`);
}

async function uninstallCommunity(app: App, id: string): Promise<void> {
	const plugins = communityHost(app);
	if (typeof plugins?.uninstallPlugin !== 'function') throw new Error('This Obsidian cannot uninstall a community plugin.');
	try {
		await plugins.uninstallPlugin(id);
	} catch (error) {
		const message = error instanceof Error && error.message ? error.message : '';
		throw new Error(message || `Could not uninstall ${id}.`, { cause: error });
	}
}

async function enableOne(app: App, change: PluginChange): Promise<void> {
	if (change.pluginKind === 'core') {
		const record = coreRecord(app, change.id);
		if (typeof record?.enable !== 'function') throw new Error('This Obsidian cannot enable that plugin.');
		await record.enable(true);
		return;
	}
	const plugins = communityHost(app);
	if (typeof plugins?.enablePluginAndSave !== 'function') throw new Error('This Obsidian cannot enable that plugin.');
	const enabled = await plugins.enablePluginAndSave(change.id);
	if (!enabled) throw new Error(`Could not enable ${change.id}.`);
}

async function disableOne(app: App, change: PluginChange): Promise<void> {
	if (change.pluginKind === 'core') {
		const record = coreRecord(app, change.id);
		if (typeof record?.disable !== 'function') throw new Error('This Obsidian cannot disable that plugin.');
		await record.disable(true);
		return;
	}
	const plugins = communityHost(app);
	if (typeof plugins?.disablePluginAndSave !== 'function') throw new Error('This Obsidian cannot disable that plugin.');
	await plugins.disablePluginAndSave(change.id);
}

async function reloadOne(app: App, change: PluginChange): Promise<void> {
	if (change.pluginKind === 'core') {
		const record = coreRecord(app, change.id);
		if (typeof record?.disable !== 'function' || typeof record.enable !== 'function') throw new Error('This Obsidian cannot reload that plugin.');
		await record.disable(false);
		await record.enable(false);
		return;
	}
	const plugins = communityHost(app);
	if (typeof plugins?.disablePlugin !== 'function' || typeof plugins.loadManifests !== 'function' || typeof plugins.enablePlugin !== 'function') {
		throw new Error('This Obsidian cannot reload that plugin.');
	}
	await plugins.disablePlugin(change.id);
	await plugins.loadManifests();
	const enabled = await plugins.enablePlugin(change.id);
	if (!enabled) throw new Error(`Could not reload ${change.id}.`);
}

async function setRestricted(app: App, restricted: boolean): Promise<void> {
	const plugins = communityHost(app);
	if (typeof plugins?.setEnable !== 'function') throw new Error('This Obsidian cannot change restricted mode.');
	await plugins.setEnable(!restricted);
	// The setting is stored first. Obsidian then reloads the window, which unloads every plugin.
	window.setTimeout(() => {
		window.location.reload();
	}, 10);
}

function communityHost(app: App): CommunityHost | undefined {
	return (app as App & { plugins?: CommunityHost }).plugins;
}

function internalHost(app: App): InternalHost | undefined {
	return (app as App & { internalPlugins?: InternalHost }).internalPlugins;
}

function coreRecord(app: App, id: string): CoreRecord | undefined {
	const internal = internalHost(app);
	if (typeof internal?.getPluginById === 'function') {
		const found = internal.getPluginById(id);
		if (found) return found;
	}
	return internal?.plugins?.[id];
}

function pluginId(args: Record<string, unknown>): { value: string } | { error: string } {
	const raw = argString(args, 'id');
	if (raw === null) return { error: 'Pass an id.' };
	const id = raw.trim();
	if (!id) return { error: 'Pass an id.' };
	const error = pluginIdError(id);
	if (error) return { error };
	return { value: id };
}

function pluginFilter(args: Record<string, unknown>): { value: PluginFilter | null } | { error: string } {
	const filter = readPluginFilter(argString(args, 'filter'));
	if (filter && typeof filter === 'object') return filter;
	return { value: filter };
}

async function fetchPublicJson(url: string): Promise<unknown> {
	const parsed = publicUrl(url);
	if (!parsed.ok) throw new Error(parsed.error);
	const blocked = await refusePrivateHost(parsed.hostname, resolveHost);
	if (blocked) throw new Error(blocked);
	const response = await requestUrl({
		url: parsed.url,
		method: 'GET',
		throw: false,
		headers: { Accept: 'application/json' },
	});
	if (response.status < 200 || response.status > 299) throw new Error(`The server returned ${response.status}.`);
	try {
		return JSON.parse(response.text);
	} catch {
		throw new Error('That response was not JSON.');
	}
}

async function resolveHost(hostname: string): Promise<string[]> {
	const records = await lookup(hostname, { all: true, order: 'verbatim' });
	return records.map((record) => record.address);
}
