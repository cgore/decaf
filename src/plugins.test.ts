import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	appOlderThan,
	COMMUNITY_CATALOG_URL,
	compatiblePluginVersion,
	confirmPluginAction,
	describeInstalled,
	describePlugin,
	formatPluginDetail,
	formatPluginList,
	formatPlugins,
	githubPluginUrl,
	planDisable,
	planEnable,
	planInstall,
	planReload,
	planRestrict,
	planUninstall,
	pluginIdError,
	pluginLabel,
	readPluginFilter,
	resolveCommunityInstall,
	restrictState,
	type PluginSnapshot,
} from './plugins';
import { DECAF_TOOLS } from './tools';

test('enabled plugins list the id and the name', () => {
	const text = formatPlugins(
		[pluginLabel('dataview', 'Dataview'), pluginLabel('decaf', 'Decaf'), pluginLabel('decaf', 'Decaf again')],
		[pluginLabel('daily-notes', ''), pluginLabel('bookmarks', 'Bookmarks')],
	);
	assert.match(text, /Community plugins:\n- dataview: Dataview\n- decaf: Decaf/);
	assert.match(text, /Core plugins:\n- bookmarks: Bookmarks\n- daily-notes: Daily notes/);
	assert.equal(formatPlugins([], []), 'Community plugins:\nNone.\n\nCore plugins:\nNone.');
});

function host(partial: Partial<PluginSnapshot> = {}): PluginSnapshot {
	return {
		readable: true,
		core: [],
		community: [],
		restricted: false,
		canInstall: true,
		canUninstall: true,
		canEnableCommunity: true,
		canDisableCommunity: true,
		canReloadCommunity: true,
		canReadRestrict: true,
		canSetRestrict: true,
		...partial,
	};
}

test('installed plugins can be filtered and include versions', () => {
	const snapshot = host({
		core: [{ id: 'daily-notes', name: '', enabled: true, canEnable: true, canDisable: true }, { id: 'bookmarks', name: 'Bookmarks', enabled: false, canEnable: true, canDisable: true }],
		community: [{ id: 'decaf', name: 'Decaf', version: '1.0.6', author: 'Christopher', description: 'A chat beside your notes.', enabled: true }, { id: 'dataview', name: 'Dataview', version: '0.5.68', author: 'Michael', description: '', enabled: false }],
	});
	const listed = describeInstalled(snapshot, null, true);
	assert.match(listed, /Community plugins:\n- dataview: Dataview \(0\.5\.68\)\n- decaf: Decaf \(1\.0\.6\)/);
	assert.match(listed, /Core plugins:\n- bookmarks: Bookmarks\n- daily-notes: Daily notes/);
	assert.equal(describeInstalled(snapshot, 'core', false).startsWith('Core plugins:'), true);
	assert.equal(describeInstalled(snapshot, 'core', false).includes('Community plugins:'), false);
	assert.equal(formatPluginList([], 'community', false), 'Community plugins:\nNone.');
	const capped = formatPluginList(
		[{ id: 'a', name: 'A', version: '', group: 'community' }, { id: 'b', name: 'B', version: '', group: 'community' }],
		'community',
		false,
		1,
	);
	assert.match(capped, /1 more plugins are not listed\./);
	assert.equal(readPluginFilter('community'), 'community');
	const filter = readPluginFilter('themes');
	assert.equal(filter !== null && typeof filter === 'object' && 'error' in filter, true);
});

test('plugin info names the type, version, and author', () => {
	const snapshot = host({
		core: [{ id: 'bookmarks', name: 'Bookmarks', enabled: true, canEnable: true, canDisable: true }],
		community: [{ id: 'dataview', name: 'Dataview', version: '0.5.68', author: 'Michael Brenan', description: 'Query notes.', enabled: false }],
	});
	assert.equal(describePlugin(snapshot, 'bookmarks'), 'type: core\nname: Bookmarks\nenabled: yes');
	assert.match(describePlugin(snapshot, 'dataview'), /type: community\nname: Dataview\nversion: 0\.5\.68\nauthor: Michael Brenan\nenabled: no\ndescription: Query notes\./);
	assert.equal(describePlugin(snapshot, 'missing'), 'Plugin "missing" is not installed.');
	assert.equal(formatPluginDetail({ group: 'community', id: 'dataview', name: 'Dataview', version: '', author: '', description: '', enabled: true }).includes('version: unknown'), true);
});

test('plugin ids reject paths and device names', () => {
	assert.equal(pluginIdError('dataview'), null);
	assert.equal(pluginIdError('decaf'), null);
	assert.equal(pluginIdError('../secret') === null, false);
	assert.equal(pluginIdError('con') === null, false);
	assert.equal(pluginIdError('__proto__') === null, false);
	assert.equal(pluginIdError('decaf.') === null, false);
	assert.equal(pluginIdError('.'), 'That plugin id is not valid.');
});

test('a compatible manifest version is kept, and an older release is chosen when it is not', () => {
	assert.equal(appOlderThan('1.8.7', '1.8.7'), false);
	assert.equal(appOlderThan('1.8', '1.8.0'), true);
	assert.equal(appOlderThan('1.8.0', '1.8'), false);
	assert.equal(appOlderThan('1.9.0', '1.10.0'), true);
	assert.equal(appOlderThan('1.10.0', '1.9.0'), false);
	assert.equal(compatiblePluginVersion('1.8.7', { version: '2.0.0', minAppVersion: '0.15.0' }, { '9.9.9': '0.1.0' }), '2.0.0');
	assert.equal(compatiblePluginVersion('1.5.0', { version: '2.0.0', minAppVersion: '1.8.0' }, {
		'1.0.0': '1.4.0',
		'1.2.0': '1.6.0',
		'1.9.0': '1.8.0',
	}), '1.0.0');
	assert.equal(compatiblePluginVersion('1.7.0', { version: '3.0.0', minAppVersion: '1.9.0' }, {
		'1.0.0': '1.4.0',
		'1.2.0': '1.6.0',
		'1.9.0': '1.4.0',
		'1.10.0': '1.4.0',
	}), '1.10.0');
	assert.equal(compatiblePluginVersion('1.0.0', { version: '3.0.0', minAppVersion: '1.9.0' }, { '1.2.0': '1.6.0' }), null);
	assert.equal(compatiblePluginVersion('1.0.0', { version: '3.0.0', minAppVersion: '1.9.0' }, null), null);
	assert.equal(compatiblePluginVersion('', { version: '3.0.0', minAppVersion: '1.9.0' }, { '1.0.0': '0.1.0' }), '3.0.0');
	assert.equal(compatiblePluginVersion('1.7.0', { version: '3.0.0', minAppVersion: '1.9.0' }, {
		'../secret': '0.1.0',
		'1.2.0': '1.0.0',
	}), '1.2.0');
	const protoKey = recordFromJson('{"__proto__":"0.1.0"}');
	assert.equal(Object.prototype.hasOwnProperty.call(protoKey, '__proto__'), true);
	assert.equal(compatiblePluginVersion('1.7.0', { version: '3.0.0', minAppVersion: '1.9.0' }, protoKey), null);
});

test('install resolution reads the manifest and versions.json only when the manifest is too new', async () => {
	const calls: string[] = [];
	const resolved = await resolveCommunityInstall('dataview', '1.8.7', async (url) => {
		calls.push(url);
		if (url === COMMUNITY_CATALOG_URL) return [{ id: 'dataview', name: 'Dataview', repo: 'blacksmithgu/obsidian-dataview' }];
		if (url.endsWith('/manifest.json')) return { id: 'dataview', name: 'Dataview', version: '0.5.68', minAppVersion: '0.15.0' };
		throw new Error(`unexpected ${url}`);
	});
	assert.deepEqual(resolved, { id: 'dataview', name: 'Dataview', repo: 'blacksmithgu/obsidian-dataview', version: '0.5.68' });
	assert.equal(calls.some((url) => url.endsWith('/versions.json')), false);

	const older = await resolveCommunityInstall('dataview', '1.4.0', async (url) => {
		if (url === COMMUNITY_CATALOG_URL) return [{ id: 'dataview', name: 'Dataview', repo: 'blacksmithgu/obsidian-dataview' }];
		if (url.endsWith('/manifest.json')) return { id: 'dataview', name: 'Dataview', version: '0.5.68', minAppVersion: '1.5.0' };
		if (url.endsWith('/versions.json')) return { '0.4.0': '0.9.0', '0.5.0': '1.5.0' };
		throw new Error(`unexpected ${url}`);
	});
	assert.deepEqual(older, { id: 'dataview', name: 'Dataview', repo: 'blacksmithgu/obsidian-dataview', version: '0.4.0' });
	assert.deepEqual(await resolveCommunityInstall('missing', '1.8.7', async () => []), { error: 'Plugin "missing" is not in the community plugin directory.' });
	const missingManifest = await resolveCommunityInstall('dataview', '1.8.7', async () => {
		throw new Error('The server returned 404.');
	});
	assert.equal('error' in missingManifest && missingManifest.error, 'The server returned 404.');
	assert.equal(githubPluginUrl('blacksmithgu/obsidian-dataview', 'manifest.json'), 'https://raw.githubusercontent.com/blacksmithgu/obsidian-dataview/HEAD/manifest.json');
	assert.equal(githubPluginUrl('https://evil.example/plugin', 'manifest.json'), null);
	const badId = await resolveCommunityInstall('../secret', '1.8.7', async () => {
		throw new Error('should not fetch');
	});
	assert.equal('error' in badId && badId.error, 'That plugin id is not valid.');
});

test('plugin changes preview, and Decaf refuses to disable itself', () => {
	const snapshot = host({
		core: [{ id: 'daily-notes', name: 'Daily notes', enabled: false, canEnable: true, canDisable: true }, { id: 'bookmarks', name: 'Bookmarks', enabled: true, canEnable: true, canDisable: true }],
		community: [
			{ id: 'decaf', name: 'Decaf', version: '1.0.6', author: '', description: '', enabled: true },
			{ id: 'dataview', name: 'Dataview', version: '0.5.68', author: '', description: '', enabled: false },
		],
	});
	const enable = planEnable(snapshot, 'daily-notes', null);
	assert.equal('error' in enable, false);
	if ('error' in enable) return;
	assert.equal(enable.change.title, 'Enable Daily notes');
	assert.match(enable.text, /The plugin is not changed yet/);
	assert.deepEqual(planEnable(snapshot, 'bookmarks', 'core'), { error: 'Plugin "bookmarks" is already enabled.' });
	assert.deepEqual(planEnable(snapshot, 'dataview', 'core'), { error: 'Core plugin "dataview" is not installed.' });
	const disable = planDisable(snapshot, 'decaf', null);
	const uninstall = planUninstall(snapshot, 'decaf');
	const reload = planReload(snapshot, 'decaf');
	assert.equal('error' in disable && /will not disable itself/.test(disable.error), true);
	assert.equal('error' in uninstall && /will not uninstall itself/.test(uninstall.error), true);
	assert.equal('error' in reload && /will not reload itself/.test(reload.error), true);
	assert.deepEqual(planUninstall(snapshot, 'daily-notes'), { error: 'Core plugins stay with Obsidian.' });
	const install = planInstall(snapshot, { id: 'calendar', name: 'Calendar', repo: 'liamcain/obsidian-calendar-plugin', version: '1.5.10' }, true);
	if ('error' in install) throw new Error(install.error);
	assert.equal(install.change.enable, true);
	assert.match(install.change.note, /Undo does not remove it/);
	assert.deepEqual(planInstall(snapshot, { id: 'dataview', name: 'Dataview', repo: 'blacksmithgu/obsidian-dataview', version: '0.5.68' }, false), { error: 'Plugin "dataview" is already installed.' });
	assert.deepEqual(planInstall(snapshot, { id: 'daily-notes', name: 'Daily notes', repo: 'someone/daily-notes', version: '1.0.0' }, false), { error: 'Core plugins stay with Obsidian.' });
	assert.equal(restrictState(snapshot), 'Restricted mode is off.');
	const restrict = planRestrict(snapshot, 'on');
	if ('error' in restrict) throw new Error(restrict.error);
	assert.match(restrict.change.note, /reloads Obsidian/);
	assert.match(restrict.text, /Obsidian reloads only after Accept/);
	assert.deepEqual(planRestrict(host({ restricted: true }), 'on'), { error: 'Restricted mode is already on.' });
	assert.equal(confirmPluginAction(snapshot, enable.change), null);
	assert.equal(confirmPluginAction(host({ ...snapshot, core: snapshot.core.map((plugin) => plugin.id === 'daily-notes' ? { ...plugin, enabled: true } : plugin) }), enable.change), 'Plugin "daily-notes" is already enabled.');
});

test('the plugin tools are registered', () => {
	const names = DECAF_TOOLS.map((tool) => tool.function.name);
	for (const name of ['plugins', 'plugin', 'plugin_install', 'plugin_uninstall', 'plugin_enable', 'plugin_disable', 'plugin_reload', 'plugins_restrict']) {
		assert.equal(names.includes(name), true);
	}
});

function recordFromJson(text: string): Record<string, unknown> {
	const parsed = JSON.parse(text) as unknown;
	if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
		throw new Error('expected a record');
	}
	return parsed as Record<string, unknown>;
}
