import { requestUrl } from 'obsidian';
import type { Connection } from './connections';
import {
	accessTokenFresh,
	deviceCodeForm,
	deviceGrantForm,
	interpretDeviceHttp,
	interpretTokenHttp,
	refreshTokenForm,
	sessionFromTokens,
	XAI_CLIENT_VERSION,
	XAI_DEVICE_URL,
	XAI_TOKEN_URL,
	type DeviceAuthorization,
	type OAuthSession,
	type TokenPoll,
} from './oauth';

const inflight = new Map<string, Promise<OAuthSession>>();

export async function requestDeviceAuthorization(): Promise<DeviceAuthorization> {
	const response = await postForm(XAI_DEVICE_URL, deviceCodeForm());
	return interpretDeviceHttp(response.status, responseBody(response));
}

export async function exchangeDeviceCode(deviceCode: string): Promise<TokenPoll> {
	const response = await postForm(XAI_TOKEN_URL, deviceGrantForm(deviceCode));
	return interpretTokenHttp(response.status, responseBody(response));
}

export async function resolveBearer(connection: Connection, save: () => Promise<void>): Promise<{ token: string; via: 'oauth' | 'key' | 'none' }> {
	if (connection.provider === 'compatible' || connection.provider === 'lmstudio') {
		const apiKey = connection.apiKey.trim();
		return apiKey ? { token: apiKey, via: 'key' } : { token: '', via: 'none' };
	}
	const session = connection.oauth;
	const name = connection.name.trim() || 'this account';
	if (session?.accessToken) {
		if (accessTokenFresh(session, Date.now())) return { token: session.accessToken, via: 'oauth' };
		if (!session.refreshToken) throw new Error(`Sign in again for ${name} in Decaf settings.`);
		try {
			const next = await refreshShared(connection.id, session);
			connection.oauth = next;
			await save();
			return { token: next.accessToken, via: 'oauth' };
		} catch (error) {
			const detail = error instanceof Error && error.message ? scrub(error.message, session.refreshToken) : 'The saved sign-in could not be refreshed.';
			const key = connection.apiKey.trim() ? ` Sign out of ${name} to send with its API key.` : '';
			throw new Error(`Sign in again for ${name} in Decaf settings.${key} ${detail}`, { cause: error });
		}
	}
	const apiKey = connection.apiKey.trim();
	if (apiKey) return { token: apiKey, via: 'key' };
	throw new Error(`Sign in for ${name} in Decaf settings, or add an API key.`);
}

function refreshShared(id: string, session: OAuthSession): Promise<OAuthSession> {
	const existing = inflight.get(id);
	if (existing) return existing;
	const pending = refreshOnce(session).finally(() => {
		if (inflight.get(id) === pending) inflight.delete(id);
	});
	inflight.set(id, pending);
	return pending;
}

async function refreshOnce(session: OAuthSession): Promise<OAuthSession> {
	const response = await postForm(XAI_TOKEN_URL, refreshTokenForm(session.refreshToken));
	const result = interpretTokenHttp(response.status, responseBody(response));
	if (result.kind !== 'tokens') {
		const message = result.kind === 'pending' || result.kind === 'slow_down' ? 'The saved sign-in could not be refreshed.' : result.message;
		throw new Error(scrub(message, session.refreshToken));
	}
	return sessionFromTokens(result.tokens, Date.now(), session);
}

interface FormResponse {
	status: number;
	json: unknown;
	text: string;
}

function responseBody(response: FormResponse): unknown {
	if (typeof response.json === 'object' && response.json !== null) return response.json;
	if (typeof response.json === 'string' && response.json.trim()) return response.json;
	return response.text;
}

async function postForm(url: string, body: URLSearchParams): Promise<FormResponse> {
	try {
		const response = await requestUrl({
			url,
			method: 'POST',
			throw: false,
			contentType: 'application/x-www-form-urlencoded',
			headers: {
				'Content-Type': 'application/x-www-form-urlencoded',
				'x-grok-client-version': XAI_CLIENT_VERSION,
				'x-grok-client-surface': 'ui',
			},
			body: body.toString(),
		});
		return { status: response.status, json: response.json, text: response.text };
	} catch (error) {
		const message = error instanceof Error && error.message ? error.message : 'The sign-in request failed.';
		throw new Error(message, { cause: error });
	}
}

function scrub(message: string, secret: string): string {
	if (!secret) return message;
	return message.split(secret).join('…');
}
