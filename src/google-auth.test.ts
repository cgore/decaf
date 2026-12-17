import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	base64url,
	decodeBase64Url,
	googleAuthUrl,
	googleFailure,
	googleScopes,
	googleSignInAgain,
	isGoogleSignInUrl,
	GMAIL_SEND,
	GOOGLE_CALENDAR,
	GOOGLE_EMAIL,
	GOOGLE_OAUTH_CLIENT_ID,
	GOOGLE_OAUTH_CLIENT_SECRET,
	parseTokenResponse,
	refreshForm,
	sessionNeedsRefresh,
	tokenExchangeForm,
} from './google-auth';

function idToken(email: string): string {
	return `header.${base64url(Buffer.from(JSON.stringify({ email }), 'utf8'))}.sig`;
}

test('mail and calendar scopes follow the toggles', () => {
	assert.deepEqual(googleScopes(false, false), [GOOGLE_EMAIL]);
	const both = googleScopes(true, true);
	assert.equal(both.includes(GMAIL_SEND), true);
	assert.equal(both.includes(GOOGLE_CALENDAR), true);
	assert.equal(googleScopes(false, true).includes(GMAIL_SEND), false);
});

test('Decaf uses one Google client id', () => {
	assert.match(GOOGLE_OAUTH_CLIENT_ID, /^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/);
	const url = new URL(googleAuthUrl({
		clientId: GOOGLE_OAUTH_CLIENT_ID,
		redirectUri: 'http://127.0.0.1:9',
		scopes: [GOOGLE_EMAIL],
		challenge: 'challenge',
		state: 'state',
	}));
	assert.equal(url.searchParams.get('client_id'), GOOGLE_OAUTH_CLIENT_ID);
	assert.equal(url.searchParams.has('client_secret'), false);
	const exchange = tokenExchangeForm({
		clientId: GOOGLE_OAUTH_CLIENT_ID,
		clientSecret: GOOGLE_OAUTH_CLIENT_SECRET,
		code: 'code',
		redirectUri: 'http://127.0.0.1:9',
		verifier: 'verifier',
	});
	assert.equal(exchange.get('client_secret'), GOOGLE_OAUTH_CLIENT_SECRET);
	assert.match(GOOGLE_OAUTH_CLIENT_SECRET, /^GOCSPX-\S+$/);
});

test('the browser url asks for a refresh token and PKCE', () => {
	const url = new URL(googleAuthUrl({
		clientId: 'client',
		redirectUri: 'http://127.0.0.1:9',
		scopes: [GOOGLE_EMAIL],
		challenge: 'challenge',
		state: 'state',
	}));
	assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
	assert.equal(url.searchParams.get('access_type'), 'offline');
	assert.equal(url.searchParams.get('prompt'), 'consent');
	assert.equal(url.searchParams.get('state'), 'state');
	assert.equal(url.searchParams.get('login_hint'), null);
	const again = new URL(googleAuthUrl({
		clientId: 'client',
		redirectUri: 'http://127.0.0.1:9',
		scopes: [GOOGLE_EMAIL],
		challenge: 'challenge',
		state: 'state',
		loginHint: 'ada@example.com',
	}));
	assert.equal(again.searchParams.get('login_hint'), 'ada@example.com');
	const spaced = new URL(googleAuthUrl({
		clientId: 'client',
		redirectUri: 'http://127.0.0.1:9',
		scopes: [GOOGLE_EMAIL],
		challenge: 'challenge',
		state: 'state',
		loginHint: 'ada @example.com',
	}));
	assert.equal(spaced.searchParams.get('login_hint'), null);
	const controlled = new URL(googleAuthUrl({
		clientId: 'client',
		redirectUri: 'http://127.0.0.1:9',
		scopes: [GOOGLE_EMAIL],
		challenge: 'challenge',
		state: 'state',
		loginHint: 'ada@example.com\u0000',
	}));
	assert.equal(controlled.searchParams.get('login_hint'), null);
	assert.equal(again.searchParams.get('prompt'), 'consent');
	assert.equal(isGoogleSignInUrl(again.toString()), true);
	assert.equal(isGoogleSignInUrl(url.toString()), true);
	assert.equal(googleSignInAgain('Token has been expired or revoked.'), 'Token has been expired or revoked. Sign in again for this account in Decaf settings.');
	assert.equal(googleSignInAgain('invalid_client'), 'invalid_client');
	assert.equal(isGoogleSignInUrl('https://accounts.google.com/o/oauth2/v2/auth'), true);
	assert.equal(isGoogleSignInUrl('https://evil.example/o/oauth2/v2/auth'), false);
	assert.equal(isGoogleSignInUrl('http://127.0.0.1/o/oauth2/v2/auth'), false);
	assert.equal(isGoogleSignInUrl('javascript:alert(1)'), false);
	assert.equal(isGoogleSignInUrl('https://accounts.google.com/o/oauth2/v2/auth\u0000'), false);
});

test('the token form sends the secret only when one is stored', () => {
	const plain = tokenExchangeForm({ clientId: 'c', clientSecret: '  ', code: 'code', redirectUri: 'http://127.0.0.1:9', verifier: 'v' });
	assert.equal(plain.has('client_secret'), false);
	const secret = refreshForm('c', 'secret', 'refresh');
	assert.equal(secret.get('client_secret'), 'secret');
	assert.equal(secret.get('grant_type'), 'refresh_token');
});

test('a refresh keeps the old refresh token and the email from the id token', () => {
	const session = parseTokenResponse(200, {
		access_token: 'access',
		expires_in: 10,
		id_token: idToken('ada@example.com'),
		scope: 'email calendar',
	}, 'old-refresh');
	assert.equal('error' in session, false);
	if ('error' in session) return;
	assert.equal(session.refreshToken, 'old-refresh');
	assert.equal(session.email, 'ada@example.com');
	assert.deepEqual(session.scopes, ['email', 'calendar']);
	assert.equal(sessionNeedsRefresh(session, session.expiresAt), true);
	assert.equal(sessionNeedsRefresh(session, session.expiresAt - 120_000), false);
	const failed = parseTokenResponse(400, { error: 'invalid_grant', error_description: 'expired' });
	assert.equal('error' in failed && failed.error, 'expired');
	assert.equal(googleFailure(500, null), 'Google returned 500.');
	assert.equal(decodeBase64Url(base64url(Buffer.from('Decaf', 'utf8'))), 'Decaf');
});
