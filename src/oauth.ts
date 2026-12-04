// Device-code sign-in for auth.x.ai (RFC 8628). The client id is the public
// grok client. A session is stored on the account; this file does not call the network.

export const XAI_ISSUER = 'https://auth.x.ai';
export const XAI_DEVICE_URL = `${XAI_ISSUER}/oauth2/device/code`;
export const XAI_TOKEN_URL = `${XAI_ISSUER}/oauth2/token`;
export const XAI_OAUTH_CLIENT_ID = 'b1a00492-073a-47ea-816f-4c329264a828';
export const XAI_OAUTH_SCOPES = 'openid profile email offline_access grok-cli:access api:access';
export const XAI_CLIENT_VERSION = '0.1.0';
export const DEVICE_GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:device_code';

const REFRESH_SKEW_MS = 5 * 60 * 1000;
const DEFAULT_TOKEN_LIFETIME_MS = 30 * 24 * 60 * 60 * 1000;
const DEFAULT_POLL_SECONDS = 5;
const DEFAULT_DEVICE_LIFETIME_SECONDS = 10 * 60;

export interface DeviceAuthorization {
	deviceCode: string;
	userCode: string;
	verificationUri: string;
	verificationUriComplete: string | null;
	intervalSeconds: number;
	expiresInSeconds: number;
}

export interface OAuthTokens {
	accessToken: string;
	refreshToken: string;
	expiresInSeconds: number | null;
	idToken: string | null;
}

export interface OAuthSession {
	accessToken: string;
	refreshToken: string;
	expiresAt: number;
	email: string;
}

export type TokenPoll =
	| { kind: 'tokens'; tokens: OAuthTokens }
	| { kind: 'pending' }
	| { kind: 'slow_down' }
	| { kind: 'denied'; message: string }
	| { kind: 'expired'; message: string }
	| { kind: 'failed'; message: string };

export function deviceCodeForm(): URLSearchParams {
	return new URLSearchParams({
		client_id: XAI_OAUTH_CLIENT_ID,
		scope: XAI_OAUTH_SCOPES,
		referrer: 'decaf',
	});
}

export function deviceGrantForm(deviceCode: string): URLSearchParams {
	return new URLSearchParams({
		grant_type: DEVICE_GRANT_TYPE,
		device_code: deviceCode,
		client_id: XAI_OAUTH_CLIENT_ID,
	});
}

export function refreshTokenForm(refreshToken: string): URLSearchParams {
	return new URLSearchParams({
		grant_type: 'refresh_token',
		refresh_token: refreshToken,
		client_id: XAI_OAUTH_CLIENT_ID,
	});
}

export function interpretDeviceHttp(status: number, body: unknown): DeviceAuthorization {
	const record = asRecord(parsedBody(body));
	if (status < 200 || status >= 300 || !record) {
		throw new Error(failureMessage(record ?? parsedBody(body), status));
	}
	const deviceCode = typeof record.device_code === 'string' ? record.device_code.trim() : '';
	const userCode = typeof record.user_code === 'string' ? record.user_code.trim() : '';
	const verificationUri = typeof record.verification_uri === 'string' ? record.verification_uri.trim() : '';
	const complete = typeof record.verification_uri_complete === 'string' ? record.verification_uri_complete.trim() : '';
	if (!deviceCode || !/^[A-Za-z0-9-]{1,128}$/.test(userCode) || !isSafeVerificationUrl(verificationUri)) {
		throw new Error('The sign-in service returned an unexpected response.');
	}
	if (complete && !isSafeVerificationUrl(complete)) {
		throw new Error('The sign-in service returned an unsafe verification address.');
	}
	return {
		deviceCode,
		userCode,
		verificationUri,
		verificationUriComplete: complete || null,
		intervalSeconds: pollInterval(record.interval),
		expiresInSeconds: deviceLifetime(record.expires_in),
	};
}

export function displayVerificationUrl(device: DeviceAuthorization): string {
	if (device.verificationUriComplete && isSafeVerificationUrl(device.verificationUriComplete)) {
		return device.verificationUriComplete;
	}
	if (!isSafeVerificationUrl(device.verificationUri)) {
		throw new Error('The sign-in service returned an unsafe verification address.');
	}
	const separator = device.verificationUri.includes('?') ? '&' : '?';
	return `${device.verificationUri}${separator}user_code=${encodeURIComponent(device.userCode)}`;
}

export function interpretTokenHttp(status: number, body: unknown): TokenPoll {
	const parsed = parsedBody(body);
	const record = asRecord(parsed);
	if (status >= 200 && status < 300) {
		const tokens = record ? parseTokens(record) : null;
		return tokens ? { kind: 'tokens', tokens } : { kind: 'failed', message: 'The sign-in service returned an unexpected response.' };
	}
	const error = record && typeof record.error === 'string' ? record.error : '';
	const message = failureMessage(parsed, status);
	if (error === 'authorization_pending') return { kind: 'pending' };
	if (error === 'slow_down') return { kind: 'slow_down' };
	if (error === 'access_denied') return { kind: 'denied', message: 'The sign-in was declined.' };
	if (error === 'expired_token') return { kind: 'expired', message: 'That code expired. Sign in again.' };
	return { kind: 'failed', message };
}

export function sessionFromTokens(tokens: OAuthTokens, now: number, previous?: Pick<OAuthSession, 'refreshToken' | 'email'> | null): OAuthSession {
	const lifetime = tokens.expiresInSeconds !== null && tokens.expiresInSeconds > 0
		? tokens.expiresInSeconds * 1000
		: DEFAULT_TOKEN_LIFETIME_MS;
	return {
		accessToken: tokens.accessToken,
		refreshToken: tokens.refreshToken || previous?.refreshToken || '',
		expiresAt: now + lifetime,
		email: idTokenEmail(tokens.idToken) || previous?.email || '',
	};
}

export function accessTokenFresh(session: OAuthSession, now: number): boolean {
	return session.accessToken.length > 0 && session.expiresAt - REFRESH_SKEW_MS > now;
}

export function idTokenEmail(idToken: string | null): string {
	if (!idToken) return '';
	const payload = idToken.split('.')[1];
	if (!payload) return '';
	try {
		const parsed = JSON.parse(decodeBase64Url(payload)) as unknown;
		const record = asRecord(parsed);
		const email = record && typeof record.email === 'string' ? record.email.trim() : '';
		return email;
	} catch {
		return '';
	}
}

export function normalizeOAuthSession(value: unknown): OAuthSession | null {
	const record = asRecord(value);
	if (!record) return null;
	const accessToken = typeof record.accessToken === 'string' ? record.accessToken.trim() : '';
	if (!accessToken) return null;
	const expiresAt = typeof record.expiresAt === 'number' && Number.isFinite(record.expiresAt) ? record.expiresAt : 0;
	return {
		accessToken,
		refreshToken: typeof record.refreshToken === 'string' ? record.refreshToken.trim() : '',
		expiresAt,
		email: typeof record.email === 'string' ? record.email.trim() : '',
	};
}

function parseTokens(record: Record<string, unknown>): OAuthTokens | null {
	const accessToken = typeof record.access_token === 'string' ? record.access_token.trim() : '';
	if (!accessToken) return null;
	const expires = finiteNumber(record.expires_in);
	return {
		accessToken,
		refreshToken: typeof record.refresh_token === 'string' ? record.refresh_token.trim() : '',
		expiresInSeconds: expires !== null && expires > 0 ? Math.floor(expires) : null,
		idToken: typeof record.id_token === 'string' ? record.id_token : null,
	};
}

function parsedBody(body: unknown): unknown {
	if (typeof body !== 'string') return body;
	const trimmed = body.trim();
	if (!trimmed || trimmed.startsWith('<')) return body;
	try {
		return JSON.parse(trimmed) as unknown;
	} catch {
		return body;
	}
}

function failureMessage(body: unknown, status: number): string {
	const record = asRecord(body);
	const description = record && typeof record.error_description === 'string' ? record.error_description.trim() : '';
	const message = record && typeof record.message === 'string' ? record.message.trim() : '';
	const error = record && typeof record.error === 'string' ? record.error.trim() : '';
	const chosen = description || message || (error && error !== 'authorization_pending' && error !== 'slow_down' ? error : '');
	if (!chosen || chosen.startsWith('<')) return `Sign-in failed (${status}).`;
	return clip(chosen);
}

function pollInterval(value: unknown): number {
	const parsed = finiteNumber(value);
	if (parsed === null || parsed < 1) return DEFAULT_POLL_SECONDS;
	return Math.min(Math.floor(parsed), 300);
}

function deviceLifetime(value: unknown): number {
	const parsed = finiteNumber(value);
	if (parsed === null || parsed < 1) return DEFAULT_DEVICE_LIFETIME_SECONDS;
	return Math.min(Math.floor(parsed), 60 * 60);
}

function hasControlCharacter(value: string): boolean {
	for (let i = 0; i < value.length; i += 1) {
		const code = value.charCodeAt(i);
		if (code <= 31 || code === 127) return true;
	}
	return false;
}

export function isSafeVerificationUrl(value: string): boolean {
	if (!value || hasControlCharacter(value)) return false;
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		return false;
	}
	if (url.username || url.password) return false;
	if (url.protocol === 'https:') return true;
	const loopback = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
	return url.protocol === 'http:' && loopback;
}

function finiteNumber(value: unknown): number | null {
	return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
	return value && typeof value === 'object' ? value as Record<string, unknown> : null;
}

function clip(value: string): string {
	return value.length > 300 ? `${value.slice(0, 300)}…` : value;
}

function decodeBase64Url(value: string): string {
	const padded = value.replace(/-/g, '+').replace(/_/g, '/');
	const pad = padded.length % 4 === 0 ? padded : padded + '='.repeat(4 - (padded.length % 4));
	const binary = atob(pad);
	const bytes = new Uint8Array(binary.length);
	for (let index = 0; index < binary.length; index += 1) {
		const code = binary.charCodeAt(index);
		bytes[index] = code;
	}
	return new TextDecoder().decode(bytes);
}
