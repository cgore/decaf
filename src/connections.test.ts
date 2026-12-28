import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	chatCanSend,
	connectionCanSend,
	connectionLabel,
	connectionStatus,
	createConnection,
	nextAccountName,
	normalizeApproval,
	normalizeSettings,
	resolveChatConnection,
	settingsMigrated,
	usesServerModels,
	type Connection,
	type DecafSettings,
} from './connections';

test('an existing xAI key becomes one named account', () => {
	const settings = normalizeSettings({
		baseUrl: 'https://api.x.ai/v1',
		apiKey: 'xai-secret',
		model: 'grok-4.7',
	});
	assert.equal(settings.connections.length, 1);
	assert.equal(settings.connections[0]?.id, 'xai');
	assert.equal(settings.connections[0]?.name, 'xAI');
	assert.equal(settings.connections[0]?.apiKey, 'xai-secret');
	assert.equal(settings.defaultConnectionId, 'xai');
});

test('empty saved settings do not invent an account', () => {
	assert.deepEqual(normalizeSettings(null).connections, []);
	assert.deepEqual(normalizeSettings({ baseUrl: 'https://api.x.ai/v1', apiKey: '', model: 'grok-4.7' }).connections, []);
});

test('names get stable ids and a second copy is numbered', () => {
	const work = createConnection('Work', []);
	const personal = createConnection('Personal', [work.id]);
	const another = createConnection('Work', [work.id, personal.id]);
	assert.equal(work.id, 'work');
	assert.equal(personal.id, 'personal');
	assert.equal(another.id, 'work-2');
	assert.equal(nextAccountName([work], 'xai'), 'xAI');
	assert.equal(nextAccountName([{ ...work, name: 'xAI' }], 'xai'), 'xAI 2');
	assert.equal(nextAccountName([], 'lmstudio'), 'LM Studio');
	assert.equal(nextAccountName([], 'compatible'), 'OpenAI-compatible');
	assert.equal(nextAccountName([{ ...work, name: 'OpenAI-compatible', provider: 'compatible' }], 'compatible'), 'OpenAI-compatible 2');
});

test('labels show the name and the provider', () => {
	const work = createConnection('Work', []);
	const personal = createConnection('Personal', [work.id]);
	const namedXai = createConnection('xAI', []);
	assert.equal(connectionLabel(work, [work, personal]), 'Work · xAI');
	assert.equal(connectionLabel(namedXai, [namedXai]), 'xAI');
	const copy: Connection = { ...work, id: 'work-2', name: 'Work' };
	assert.equal(connectionLabel(copy, [work, copy]), 'Work · xAI (work-2)');
});

test('a folded account names its sign-in, model, and default', () => {
	const work = createConnection('Work', []);
	assert.equal(connectionStatus(work, false), 'Not signed in · Grok 4.7');
	assert.equal(connectionStatus({ ...work, apiKey: 'xai-secret' }, true), 'API key · Grok 4.7 · Default');
	const signed = {
		...work,
		oauth: { accessToken: 'token', refreshToken: 'refresh', expiresAt: 1, email: 'chris@example.com' },
	};
	assert.equal(connectionStatus(signed, false), 'Signed in as chris@example.com · Grok 4.7');
	const server = createConnection('OpenAI-compatible', [], { provider: 'compatible', baseUrl: 'https://gab.ai/v1' });
	assert.equal(connectionStatus(server, false), 'No model');
	assert.equal(connectionStatus({ ...server, model: 'qwen2.5-coder' }, true), 'qwen2.5-coder · Default');
	assert.equal(connectionStatus({ ...server, model: 'qwen2.5-coder', baseUrl: '' }, false), 'qwen2.5-coder · Not ready');
	const studio = createConnection('LM Studio', [], { provider: 'lmstudio' });
	assert.equal(connectionStatus(studio, false), 'No model');
	assert.equal(connectionStatus({ ...studio, model: 'qwen/qwen3.8-27b' }, true), 'qwen/qwen3.8-27b · Default');
});

test('a chat resolves its account id, then a unique name', () => {
	const work = createConnection('Work', []);
	const personal = createConnection('Personal', [work.id]);
	const settings: DecafSettings = { connections: [work, personal], defaultConnectionId: personal.id, defaultApproval: 'ask', permissions: [], hooks: [], vaultVersionControl: 'none', services: [], defaultServiceId: '' };
	assert.equal(resolveChatConnection(settings, null)?.id, 'personal');
	assert.equal(resolveChatConnection(settings, 'work')?.id, 'work');
	assert.equal(resolveChatConnection(settings, 'Work')?.name, 'Work');
	assert.equal(resolveChatConnection(settings, 'missing'), null);
});

test('an OpenAI-compatible server can send without an API key once it has a model', () => {
	const server = createConnection('Gab', [], { provider: 'compatible', baseUrl: 'https://gab.ai/v1' });
	assert.equal(server.id, 'gab');
	assert.equal(server.provider, 'compatible');
	assert.equal(server.baseUrl, 'https://gab.ai/v1');
	assert.equal(server.model, '');
	assert.equal(server.apiKey, '');
	assert.equal(server.effort, null);
	assert.equal(connectionCanSend(server), false);
	const ready = { ...server, model: 'arya', context: 32768 };
	assert.equal(connectionCanSend(ready), true);
	assert.equal(chatCanSend(ready, 'other-model'), true);
	assert.equal(chatCanSend(server, 'arya'), true);
	assert.equal(connectionLabel(ready, [ready]), 'Gab · OpenAI-compatible');
	const saved = normalizeSettings({
		connections: [ready],
		defaultConnectionId: 'gab',
	});
	assert.equal(saved.connections[0]?.model, 'arya');
	assert.equal(saved.connections[0]?.context, 32768);
	assert.equal(saved.connections[0]?.baseUrl, 'https://gab.ai/v1');
	assert.equal(createConnection('OpenAI-compatible', [], { provider: 'compatible' }).baseUrl, '');
});

test('an LM Studio account can send without an API key once it has a model', () => {
	const studio = createConnection('LM Studio', [], { provider: 'lmstudio' });
	assert.equal(studio.id, 'lm-studio');
	assert.equal(studio.provider, 'lmstudio');
	assert.equal(studio.baseUrl, 'http://localhost:1234/v1');
	assert.equal(studio.model, '');
	assert.equal(studio.effort, null);
	assert.equal(usesServerModels('lmstudio'), true);
	assert.equal(connectionCanSend(studio), false);
	const ready = { ...studio, model: 'qwen/qwen3.8-27b', context: 32768 };
	assert.equal(connectionCanSend(ready), true);
	assert.equal(chatCanSend(studio, 'qwen/qwen3.8-27b'), true);
	assert.equal(connectionLabel(ready, [ready]), 'LM Studio');
	const saved = normalizeSettings({
		connections: [{ ...ready, provider: 'lmstudio' }],
		defaultConnectionId: 'lm-studio',
	});
	assert.equal(saved.connections[0]?.provider, 'lmstudio');
	assert.equal(saved.connections[0]?.model, 'qwen/qwen3.8-27b');
	assert.equal(saved.connections[0]?.baseUrl, 'http://localhost:1234/v1');
});

test('an older compatible LM Studio account becomes an LM Studio account', () => {
	const raw = {
		defaultConnectionId: 'lm-studio',
		connections: [
			{
				id: 'lm-studio',
				name: 'Habakkuk LM Studio',
				provider: 'compatible',
				baseUrl: 'http://localhost:1234/v1',
				apiKey: '',
				model: 'qwen4-35b-a3b-uncensored@q4_k_m',
				context: 131072,
			},
			{
				id: 'lm-studio-2',
				name: 'cgore Gab.AI',
				provider: 'compatible',
				baseUrl: 'https://gab.ai/v1',
				apiKey: 'gab-key',
				model: 'auto',
			},
			{
				id: 'other',
				name: 'Other server',
				provider: 'compatible',
				baseUrl: 'http://localhost:8080/v1',
				apiKey: '',
				model: 'local-model',
			},
		],
	};
	const settings = normalizeSettings(raw);
	assert.equal(settings.connections[0]?.id, 'lm-studio');
	assert.equal(settings.connections[0]?.name, 'Habakkuk LM Studio');
	assert.equal(settings.connections[0]?.provider, 'lmstudio');
	assert.equal(settings.connections[0]?.model, 'qwen4-35b-a3b-uncensored@q4_k_m');
	assert.equal(settings.connections[0]?.context, 131072);
	assert.equal(settings.connections[1]?.provider, 'compatible');
	assert.equal(settings.connections[1]?.baseUrl, 'https://gab.ai/v1');
	assert.equal(settings.connections[2]?.provider, 'compatible');
	assert.equal(settingsMigrated(raw, settings), true);
	assert.equal(settingsMigrated({ connections: settings.connections }, settings), false);
});

test('saved accounts are kept and unknown providers are dropped', () => {
	const settings = normalizeSettings({
		defaultConnectionId: 'personal',
		connections: [
			{ id: 'work', name: 'Work', provider: 'xai', baseUrl: 'https://api.x.ai/v1', apiKey: 'a', model: 'grok-4.7' },
			{ id: 'personal', name: 'Personal', provider: 'xai', baseUrl: 'https://api.x.ai/v1', apiKey: 'b', model: 'grok-4.7' },
			{ id: 'claude', name: 'Claude', provider: 'anthropic', baseUrl: 'https://api.anthropic.com', apiKey: 'c', model: 'claude' },
		],
	});
	assert.deepEqual(settings.connections.map((connection) => connection.id), ['work', 'personal']);
	assert.equal(settings.defaultConnectionId, 'personal');
	assert.equal(settings.connections[0]?.oauth, null);
});

test('a saved sign-in stays on the account and a blank one is dropped', () => {
	const settings = normalizeSettings({
		defaultConnectionId: 'work',
		connections: [
			{
				id: 'work',
				name: 'Work',
				provider: 'xai',
				baseUrl: 'https://api.x.ai/v1',
				apiKey: '',
				model: 'grok-4.7',
				oauth: { accessToken: 'access', refreshToken: 'refresh', expiresAt: 1_700_000_000_000, email: 'a@example.com' },
			},
			{
				id: 'personal',
				name: 'Personal',
				provider: 'xai',
				baseUrl: 'https://api.x.ai/v1',
				apiKey: 'xai-secret',
				model: 'grok-4.7',
				oauth: { accessToken: ' ', refreshToken: 'refresh', expiresAt: 1, email: 'b@example.com' },
			},
		],
	});
	assert.equal(settings.connections[0]?.oauth?.email, 'a@example.com');
	assert.equal(settings.connections[0]?.oauth?.refreshToken, 'refresh');
	assert.equal(connectionCanSend(settings.connections[0]!), true);
	assert.equal(settings.connections[1]?.oauth, null);
	assert.equal(settings.connections[1]?.apiKey, 'xai-secret');
	assert.equal(connectionCanSend(settings.connections[1]!), true);
	assert.equal(connectionCanSend(createConnection('Empty', [])), false);
});

test('permission rules are kept and a broken rule is dropped', () => {
	const settings = normalizeSettings({
		connections: [],
		permissions: [
			{ kind: 'domain', effect: 'deny', pattern: 'example.com' },
			{ kind: 'path', effect: 'allow', pattern: '' },
		],
	});
	assert.deepEqual(settings.permissions, [{ kind: 'domain', effect: 'deny', pattern: 'example.com' }]);
	assert.deepEqual(normalizeSettings({ connections: [], hooks: ['  git status  ', '', 4] }).hooks, ['git status']);
	assert.equal(normalizeSettings({ connections: [] }).defaultApproval, 'ask');
	assert.equal(normalizeSettings({ connections: [], defaultApproval: 'smart' }).defaultApproval, 'smart');
	assert.equal(normalizeSettings({ connections: [], defaultApproval: 'always' }).defaultApproval, 'always');
	assert.equal(normalizeApproval('later'), 'ask');
	assert.equal(normalizeSettings({ connections: [] }).vaultVersionControl, 'none');
	assert.equal(normalizeSettings({ connections: [], vaultVersionControl: 'git' }).vaultVersionControl, 'git');
	assert.equal(normalizeSettings({ connections: [], vaultVersionControl: 'other' }).vaultVersionControl, 'none');
	assert.deepEqual(normalizeSettings(null).permissions, []);
});

test('an account stores its model, window, and effort', () => {
	const settings = normalizeSettings({
		connections: [{
			id: 'work',
			name: 'Work',
			provider: 'xai',
			baseUrl: 'https://api.x.ai/v1',
			apiKey: 'a',
			model: 'grok-4.7',
			context: 500000,
			effort: 'xhigh',
		}],
	});
	assert.equal(settings.connections[0]?.context, 500000);
	assert.equal(settings.connections[0]?.effort, 'xhigh');
	const fresh = createConnection('Personal', ['work']);
	assert.equal(fresh.model, 'grok-4.7');
	assert.equal(fresh.context, 256000);
	assert.equal(fresh.effort, 'high');
	const repaired = normalizeSettings({
		connections: [{
			id: 'old',
			name: 'Old',
			provider: 'xai',
			baseUrl: 'https://api.x.ai/v1',
			apiKey: '',
			model: 'grok-4.5',
			context: 999,
			effort: 'xhigh',
		}],
	});
	assert.equal(repaired.connections[0]?.effort, 'high');
	assert.equal(repaired.connections[0]?.context, 256000);
});

test('mail sign-ins stay separate from model accounts', () => {
	const settings = normalizeSettings({
		connections: [],
		services: [{
			id: 'ada',
			name: 'Ada',
			provider: 'google',
			address: 'ada@example.com',
			mail: true,
			calendar: false,
			session: {
				accessToken: 'access',
				refreshToken: 'refresh',
				expiresAt: 10,
				email: 'ada@example.com',
				scopes: ['email'],
			},
			calendars: [],
			defaultCalendarId: '',
		}, { provider: 'other', name: 'Nope' }],
		defaultServiceId: 'missing',
	});
	assert.equal(settings.services.length, 1);
	assert.equal(settings.services[0]?.address, 'ada@example.com');
	assert.equal('clientSecret' in (settings.services[0] ?? {}), false);
	assert.equal(settings.defaultServiceId, 'ada');
	assert.equal(settings.connections.length, 0);
	assert.equal(normalizeSettings({ connections: [] }).services.length, 0);
	assert.equal(normalizeSettings(null).defaultServiceId, '');
});
