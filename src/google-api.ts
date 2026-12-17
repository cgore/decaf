// Google HTTP. Tokens stay in plugin data. A 401 refreshes once and retries.

import { requestUrl } from 'obsidian';
import { googleFailure, googleSignInAgain, parseTokenResponse, refreshForm, sessionNeedsRefresh, tokenExchangeForm, GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, GOOGLE_TOKEN_URL, GOOGLE_USERINFO_URL } from './google-auth';
import { asRecord, type ServiceAccount, type ServiceSession } from './service-account';

export async function googleJson(token: string, url: string, method = 'GET', body?: unknown): Promise<{ status: number; body: unknown }> {
	try {
		const response = await requestUrl({
			url,
			method,
			throw: false,
			headers: {
				Authorization: `Bearer ${token}`,
				Accept: 'application/json',
				...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
			},
			body: body === undefined ? undefined : JSON.stringify(body),
		});
		return { status: response.status, body: parseJson(response.text) };
	} catch {
		throw new Error('Could not reach Google.');
	}
}

export async function googleForm(form: URLSearchParams): Promise<{ status: number; body: unknown }> {
	try {
		const response = await requestUrl({
			url: GOOGLE_TOKEN_URL,
			method: 'POST',
			throw: false,
			headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
			body: form.toString(),
		});
		return { status: response.status, body: parseJson(response.text) };
	} catch {
		throw new Error('Could not reach Google.');
	}
}

export async function exchangeGoogleCode(input: {
	code: string;
	redirectUri: string;
	verifier: string;
}): Promise<ServiceSession> {
	const response = await googleForm(tokenExchangeForm({ ...input, clientId: GOOGLE_OAUTH_CLIENT_ID, clientSecret: GOOGLE_OAUTH_CLIENT_SECRET }));
	const session = parseTokenResponse(response.status, response.body);
	if ('error' in session) throw new Error(session.error);
	const email = session.email || await googleEmail(session.accessToken);
	if (!email) throw new Error('Google did not return an email address.');
	return { ...session, email };
}

export async function freshGoogleToken(account: ServiceAccount, save: (session: ServiceSession) => Promise<void>): Promise<string> {
	const session = account.session;
	if (!session?.refreshToken) throw new Error('That account is not signed in.');
	if (!sessionNeedsRefresh(session)) return session.accessToken;
	const response = await googleForm(refreshForm(GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET, session.refreshToken));
	const next = parseTokenResponse(response.status, response.body, session.refreshToken);
	if ('error' in next) throw new Error(googleSignInAgain(next.error));
	const saved = { ...next, email: next.email || session.email };
	account.session = saved;
	if (!account.address) account.address = saved.email;
	await save(saved);
	return saved.accessToken;
}

export async function googleCall(
	account: ServiceAccount,
	save: (session: ServiceSession) => Promise<void>,
	url: string,
	method = 'GET',
	body?: unknown,
): Promise<{ status: number; body: unknown }> {
	const token = await freshGoogleToken(account, save);
	const first = await googleJson(token, url, method, body);
	if (first.status !== 401 || !account.session) return first;
	account.session = { ...account.session, expiresAt: 0 };
	const retried = await freshGoogleToken(account, save);
	const again = await googleJson(retried, url, method, body);
	if (again.status === 401) throw new Error(googleSignInAgain('The saved sign-in expired.'));
	return again;
}

export function googleResult(status: number, body: unknown): string | null {
	if (status >= 200 && status < 300) return null;
	return googleFailure(status, body);
}

async function googleEmail(token: string): Promise<string> {
	const response = await googleJson(token, GOOGLE_USERINFO_URL);
	const email = asRecord(response.body)?.email;
	return typeof email === 'string' ? email.trim() : '';
}

function parseJson(value: string): unknown {
	if (!value.trim()) return null;
	try {
		return JSON.parse(value) as unknown;
	} catch {
		return null;
	}
}
