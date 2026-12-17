// Google desktop sign-in. Decaf ships one Desktop OAuth client.
// Sign-in shows the link, opens the browser, listens on 127.0.0.1, and
// exchanges the code with PKCE and the client secret. Other providers
// can sit beside this without using these URLs.

import { createHash, randomBytes } from 'crypto';
import { asRecord, type ServiceSession } from './service-account';

export const GOOGLE_OAUTH_CLIENT_ID = '571089286380-mgqu4dalbab8g490tgeorgdipvtrjkf9.apps.googleusercontent.com';
export const GOOGLE_OAUTH_CLIENT_SECRET = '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';
export const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const GOOGLE_USERINFO_URL = 'https://www.googleapis.com/oauth2/v2/userinfo';
export const GMAIL_READONLY = 'https://www.googleapis.com/auth/gmail.readonly';
export const GMAIL_SEND = 'https://www.googleapis.com/auth/gmail.send';
export const GMAIL_COMPOSE = 'https://www.googleapis.com/auth/gmail.compose';
export const GOOGLE_CALENDAR = 'https://www.googleapis.com/auth/calendar';
export const GOOGLE_EMAIL = 'https://www.googleapis.com/auth/userinfo.email';

const REFRESH_SKEW_MS = 60_000;

function hasControlCharacter(value: string): boolean {
	for (let index = 0; index < value.length; index += 1) {
		const code = value.charCodeAt(index);
		if (code <= 31 || code === 127) return true;
	}
	return false;
}

function hasControlOrWhitespace(value: string): boolean {
	return hasControlCharacter(value) || /\s/.test(value);
}

export function googleScopes(mail: boolean, calendar: boolean): string[] {
	const scopes = [GOOGLE_EMAIL];
	if (mail) scopes.push(GMAIL_READONLY, GMAIL_SEND, GMAIL_COMPOSE);
	if (calendar) scopes.push(GOOGLE_CALENDAR);
	return scopes;
}

export function createPkce(): { verifier: string; challenge: string } {
	const verifier = base64url(randomBytes(32));
	const challenge = base64url(createHash('sha256').update(verifier).digest());
	return { verifier, challenge };
}

export function createOAuthState(): string {
	return base64url(randomBytes(16));
}

export function googleAuthUrl(input: {
	clientId: string;
	redirectUri: string;
	scopes: readonly string[];
	challenge: string;
	state: string;
	loginHint?: string;
}): string {
	const params = new URLSearchParams({
		client_id: input.clientId,
		redirect_uri: input.redirectUri,
		response_type: 'code',
		scope: input.scopes.join(' '),
		code_challenge: input.challenge,
		code_challenge_method: 'S256',
		access_type: 'offline',
		prompt: 'consent',
		state: input.state,
	});
	const hint = input.loginHint?.trim() ?? '';
	if (hint.includes('@') && !hasControlOrWhitespace(hint)) params.set('login_hint', hint);
	return `${GOOGLE_AUTH_URL}?${params.toString()}`;
}

const SIGN_IN_AGAIN = 'Sign in again for this account in Decaf settings.';

export function googleSignInAgain(detail: string): string {
	const text = detail.trim() || 'The saved sign-in expired.';
	if (text.includes(SIGN_IN_AGAIN)) return text;
	const lower = text.toLowerCase();
	const expired = lower.includes('invalid_grant') || lower.includes('expired') || lower.includes('revoked');
	if (!expired) return text;
	return `${text} ${SIGN_IN_AGAIN}`;
}

export function isGoogleSignInUrl(value: string): boolean {
	if (!value || hasControlCharacter(value)) return false;
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		return false;
	}
	return url.protocol === 'https:'
		&& url.hostname === 'accounts.google.com'
		&& url.pathname === '/o/oauth2/v2/auth'
		&& url.username.length === 0
		&& url.password.length === 0;
}

export function tokenExchangeForm(input: {
	clientId: string;
	clientSecret: string;
	code: string;
	redirectUri: string;
	verifier: string;
}): URLSearchParams {
	const form = new URLSearchParams({
		grant_type: 'authorization_code',
		client_id: input.clientId,
		code: input.code,
		redirect_uri: input.redirectUri,
		code_verifier: input.verifier,
	});
	if (input.clientSecret.trim()) form.set('client_secret', input.clientSecret.trim());
	return form;
}

export function refreshForm(clientId: string, clientSecret: string, refreshToken: string): URLSearchParams {
	const form = new URLSearchParams({
		grant_type: 'refresh_token',
		client_id: clientId,
		refresh_token: refreshToken,
	});
	if (clientSecret.trim()) form.set('client_secret', clientSecret.trim());
	return form;
}

export function parseTokenResponse(status: number, body: unknown, previousRefresh = ''): ServiceSession | { error: string } {
	const record = asRecord(body);
	if (status < 200 || status >= 300 || !record) return { error: googleFailure(status, body) };
	const accessToken = text(record.access_token);
	const refreshToken = text(record.refresh_token) || previousRefresh;
	const email = emailFromIdToken(text(record.id_token));
	const expiresIn = typeof record.expires_in === 'number' && record.expires_in > 0 ? record.expires_in : 3600;
	if (!accessToken || !refreshToken) return { error: googleFailure(status, body) };
	const scope = text(record.scope);
	return {
		accessToken,
		refreshToken,
		expiresAt: Date.now() + expiresIn * 1000,
		email,
		scopes: scope ? scope.split(/\s+/).filter((item) => item.length > 0) : [],
	};
}

export function sessionNeedsRefresh(session: ServiceSession, now = Date.now()): boolean {
	return session.expiresAt <= now + REFRESH_SKEW_MS;
}

export function googleFailure(status: number, body: unknown): string {
	const record = asRecord(body);
	const nested = asRecord(record?.error);
	const message = text(nested?.message) || text(record?.error_description) || (typeof record?.error === 'string' ? record.error : '');
	if (message) return message.length > 300 ? `${message.slice(0, 300)}…` : message;
	return `Google returned ${status}.`;
}

export function base64url(bytes: Uint8Array): string {
	return Buffer.from(bytes).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

export function decodeBase64Url(value: string): string {
	const padded = value.replace(/-/g, '+').replace(/_/g, '/');
	const pad = padded.length % 4 === 0 ? '' : '='.repeat(4 - (padded.length % 4));
	return Buffer.from(padded + pad, 'base64').toString('utf8');
}

function emailFromIdToken(token: string): string {
	const payload = token.split('.')[1];
	if (!payload) return '';
	try {
		const record = asRecord(JSON.parse(decodeBase64Url(payload)) as unknown);
		return text(record?.email);
	} catch {
		return '';
	}
}

function text(value: unknown): string {
	return typeof value === 'string' ? value.trim() : '';
}
