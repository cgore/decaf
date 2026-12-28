// Named accounts. xAI is the Grok catalog. `lmstudio` talks to LM Studio
// with its native model list, load, and unload, and still chats through
// chat completions. `compatible` is any other OpenAI-compatible chat
// server. A chat stores the account id, not the provider.

import type { ApprovalMode } from './chat-format';
import { isLmStudioBaseUrl } from './lmstudio';
import { normalizeStoredChoice, summarizeChoice } from './models';
import { normalizeOAuthSession, type OAuthSession } from './oauth';
import { normalizeHooks, normalizePermissionRules, type PermissionRule } from './permissions';
import { serviceSettings, type ServiceAccount } from './service-account';

export type ProviderId = 'xai' | 'lmstudio' | 'compatible';

export interface ProviderDefinition {
	id: ProviderId;
	label: string;
	defaultName: string;
	defaultBaseUrl: string;
	defaultModel: string;
	keyPlaceholder: string;
}

export const PROVIDERS: readonly ProviderDefinition[] = [
	{
		id: 'xai',
		label: 'xAI',
		defaultName: 'xAI',
		defaultBaseUrl: 'https://api.x.ai/v1',
		defaultModel: 'grok-4.7',
		keyPlaceholder: 'xai-...',
	},
	{
		id: 'lmstudio',
		label: 'LM Studio',
		defaultName: 'LM Studio',
		defaultBaseUrl: 'http://localhost:1234/v1',
		defaultModel: '',
		keyPlaceholder: 'Token, if Require Authentication is on',
	},
	{
		id: 'compatible',
		label: 'OpenAI-compatible',
		defaultName: 'OpenAI-compatible',
		defaultBaseUrl: '',
		defaultModel: '',
		keyPlaceholder: 'Token, if the server requires one',
	},
];

export interface Connection {
	id: string;
	name: string;
	provider: ProviderId;
	baseUrl: string;
	apiKey: string;
	model: string;
	context: number | null;
	effort: string | null;
	oauth: OAuthSession | null;
}

export type VaultVersionControl = 'none' | 'git';

export interface DecafSettings {
	connections: Connection[];
	defaultConnectionId: string;
	defaultApproval: ApprovalMode;
	permissions: PermissionRule[];
	hooks: string[];
	vaultVersionControl: VaultVersionControl;
	services: ServiceAccount[];
	defaultServiceId: string;
}

export const EMPTY_SETTINGS: DecafSettings = {
	connections: [],
	defaultConnectionId: '',
	defaultApproval: 'ask',
	permissions: [],
	hooks: [],
	vaultVersionControl: 'none',
	services: [],
	defaultServiceId: '',
};

export function normalizeApproval(value: unknown): ApprovalMode {
	if (value === 'ask' || value === 'smart' || value === 'always') return value;
	return 'ask';
}

export function providerById(id: string): ProviderDefinition | null {
	return PROVIDERS.find((provider) => provider.id === id) ?? null;
}

export function isProviderId(value: string): value is ProviderId {
	return providerById(value) !== null;
}

export function defaultConnection(settings: DecafSettings): Connection | null {
	const chosen = settings.connections.find((connection) => connection.id === settings.defaultConnectionId);
	return chosen ?? settings.connections[0] ?? null;
}

// A note may store the id (`work`) or, if edited by hand, the account name.
// An id that matches nothing stays unresolved so the chat does not silently
// move to a different account.
export function resolveChatConnection(settings: DecafSettings, accountId: string | null): Connection | null {
	if (!accountId) return defaultConnection(settings);
	const token = accountId.trim();
	const byId = settings.connections.find((connection) => connection.id === token);
	if (byId) return byId;
	const lowered = token.toLowerCase();
	const byName = settings.connections.filter((connection) => connection.name.trim().toLowerCase() === lowered || connection.id === lowered);
	return byName.length === 1 ? byName[0] ?? null : null;
}

export function usesServerModels(provider: ProviderId): boolean {
	return provider === 'compatible' || provider === 'lmstudio';
}

export function connectionCanSend(connection: Connection): boolean {
	if (usesServerModels(connection.provider)) return chatCanSend(connection, connection.model);
	return Boolean(connection.oauth?.accessToken) || connection.apiKey.trim().length > 0;
}

// A local or compatible server can omit the key. The model may come from the note.
export function chatCanSend(connection: Connection, model: string): boolean {
	if (!usesServerModels(connection.provider)) return connectionCanSend(connection);
	return connection.baseUrl.trim().length > 0 && model.trim().length > 0;
}

export function connectionLabel(connection: Connection, all: readonly Connection[]): string {
	const provider = providerById(connection.provider)?.label ?? connection.provider;
	const name = connection.name.trim() || 'Untitled account';
	const duplicates = all.filter((item) => item.name.trim() === connection.name.trim() && item.provider === connection.provider);
	const suffix = duplicates.length > 1 ? ` (${connection.id})` : '';
	if (name.toLowerCase() === provider.toLowerCase()) return `${provider}${suffix}`;
	return `${name} · ${provider}${suffix}`;
}

export function connectionStatus(connection: Connection, isDefault: boolean): string {
	const parts: string[] = [];
	if (connection.provider === 'xai') {
		const email = connection.oauth?.email.trim() ?? '';
		if (connection.oauth?.accessToken) parts.push(email ? `Signed in as ${email}` : 'Signed in');
		else if (connection.apiKey.trim()) parts.push('API key');
		else parts.push('Not signed in');
		parts.push(summarizeChoice(normalizeStoredChoice(connection)).name);
	} else {
		if (connection.apiKey.trim()) parts.push('API key');
		const model = connection.model.trim();
		parts.push(model || 'No model');
		if (model && !connectionCanSend(connection)) parts.push('Not ready');
	}
	if (isDefault) parts.push('Default');
	return parts.join(' · ');
}

export function nextAccountName(connections: readonly Connection[], provider: ProviderId = 'xai'): string {
	const label = providerById(provider)?.defaultName ?? 'Account';
	const taken = new Set(connections.map((connection) => connection.name.trim().toLowerCase()));
	if (!taken.has(label.toLowerCase())) return label;
	for (let n = 2; n < 1000; n += 1) {
		const name = `${label} ${n}`;
		if (!taken.has(name.toLowerCase())) return name;
	}
	return `${label} ${connections.length + 1}`;
}

export function createConnection(
	name: string,
	existingIds: readonly string[],
	fields?: Partial<Pick<Connection, 'baseUrl' | 'apiKey' | 'model' | 'provider' | 'context' | 'effort'>>,
): Connection {
	const provider = fields?.provider ?? 'xai';
	const definition = providerById(provider);
	if (!definition) throw new Error(`Unknown provider: ${provider}`);
	const trimmed = name.trim() || definition.defaultName;
	const choice = choiceForProvider(provider, nonEmpty(fields?.model) ?? definition.defaultModel, fields?.context ?? null, fields?.effort ?? null);
	return {
		id: uniqueId(slugId(trimmed), existingIds),
		name: trimmed,
		provider,
		baseUrl: fields?.baseUrl?.trim() || definition.defaultBaseUrl,
		apiKey: fields?.apiKey?.trim() ?? '',
		model: choice.model,
		context: choice.context,
		effort: choice.effort,
		oauth: null,
	};
}

export function normalizeSettings(raw: unknown): DecafSettings {
	if (!raw || typeof raw !== 'object') return { ...EMPTY_SETTINGS, connections: [] };
	const record = raw as Record<string, unknown>;
	if (Array.isArray(record.connections)) {
		const ids: string[] = [];
		const connections = record.connections.flatMap((entry) => {
			const connection = normalizeConnection(entry, ids);
			return connection ? [connection] : [];
		});
		const requested = typeof record.defaultConnectionId === 'string' ? record.defaultConnectionId : '';
		const defaultConnectionId = connections.some((connection) => connection.id === requested) ? requested : connections[0]?.id ?? '';
		return {
			connections,
			defaultConnectionId,
			defaultApproval: normalizeApproval(record.defaultApproval),
			permissions: normalizePermissionRules(record.permissions),
			hooks: normalizeHooks(record.hooks),
			vaultVersionControl: normalizeVersionControl(record.vaultVersionControl),
			...serviceSettings(record),
		};
	}
	return migrateLegacySettings(record);
}

function migrateLegacySettings(record: Record<string, unknown>): DecafSettings {
	const apiKey = typeof record.apiKey === 'string' ? record.apiKey.trim() : '';
	const baseUrl = typeof record.baseUrl === 'string' ? record.baseUrl.trim() : '';
	const model = typeof record.model === 'string' ? record.model.trim() : '';
	const definition = providerById('xai');
	if (!definition) return { ...EMPTY_SETTINGS, connections: [] };
	const untouched = !apiKey && (!baseUrl || baseUrl === definition.defaultBaseUrl) && (!model || model === definition.defaultModel);
	if (untouched) return { ...EMPTY_SETTINGS, connections: [] };
	const connection = createConnection(definition.label, [], { provider: 'xai', apiKey, baseUrl, model });
	return {
		connections: [connection],
		defaultConnectionId: connection.id,
		defaultApproval: normalizeApproval(record.defaultApproval),
		permissions: normalizePermissionRules(record.permissions),
		hooks: normalizeHooks(record.hooks),
		vaultVersionControl: normalizeVersionControl(record.vaultVersionControl),
		...serviceSettings(record),
	};
}

function normalizeVersionControl(value: unknown): 'none' | 'git' {
	return value === 'git' ? 'git' : 'none';
}

function normalizeConnection(value: unknown, existingIds: string[]): Connection | null {
	if (!value || typeof value !== 'object') return null;
	const record = value as Record<string, unknown>;
	if (typeof record.provider !== 'string' || !isProviderId(record.provider)) return null;
	const storedBase = nonEmpty(typeof record.baseUrl === 'string' ? record.baseUrl : null);
	const provider = migratedProvider(record.provider, storedBase ?? providerById(record.provider)?.defaultBaseUrl ?? '');
	const definition = providerById(provider);
	if (!definition) return null;
	const name = typeof record.name === 'string' && record.name.trim() ? record.name.trim() : definition.defaultName;
	let id = typeof record.id === 'string' ? record.id.trim() : '';
	if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || existingIds.includes(id)) id = uniqueId(slugId(name), existingIds);
	existingIds.push(id);
	const choice = choiceForProvider(
		provider,
		nonEmpty(typeof record.model === 'string' ? record.model : null) ?? definition.defaultModel,
		storedContext(record.context),
		typeof record.effort === 'string' ? record.effort : null,
	);
	return {
		id,
		name,
		provider,
		baseUrl: storedBase ?? definition.defaultBaseUrl,
		apiKey: typeof record.apiKey === 'string' ? record.apiKey.trim() : '',
		model: choice.model,
		context: choice.context,
		effort: choice.effort,
		oauth: normalizeOAuthSession(record.oauth),
	};
}

function migratedProvider(provider: ProviderId, baseUrl: string): ProviderId {
	if (provider === 'compatible' && isLmStudioBaseUrl(baseUrl)) return 'lmstudio';
	return provider;
}

export function settingsMigrated(raw: unknown, settings: DecafSettings): boolean {
	if (!raw || typeof raw !== 'object') return false;
	const record = raw as Record<string, unknown>;
	if (!Array.isArray(record.connections)) return false;
	const byId = new Map(settings.connections.map((connection) => [connection.id, connection.provider]));
	return record.connections.some((entry) => {
		if (!entry || typeof entry !== 'object') return false;
		const saved = entry as { id?: unknown; provider?: unknown };
		if (typeof saved.id !== 'string' || typeof saved.provider !== 'string') return false;
		const provider = byId.get(saved.id);
		return provider !== undefined && provider !== saved.provider;
	});
}

function choiceForProvider(provider: ProviderId, model: string, context: number | null, effort: string | null): { model: string; context: number | null; effort: string | null } {
	if (provider === 'xai') return normalizeStoredChoice({ model, context, effort });
	return { model: model.trim(), context, effort: null };
}

function storedContext(value: unknown): number | null {
	if (typeof value === 'number' && Number.isSafeInteger(value) && value > 0) return value;
	if (typeof value === 'string') {
		const parsed = Number(value.trim());
		return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
	}
	return null;
}

function slugId(name: string): string {
	const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
	return slug || 'account';
}

function uniqueId(base: string, existing: readonly string[]): string {
	if (!existing.includes(base)) return base;
	for (let n = 2; n < 1000; n += 1) {
		const id = `${base}-${n}`;
		if (!existing.includes(id)) return id;
	}
	return `${base}-${existing.length + 1}`;
}

function nonEmpty(value: string | null | undefined): string | null {
	const trimmed = value?.trim() ?? '';
	return trimmed.length > 0 ? trimmed : null;
}
