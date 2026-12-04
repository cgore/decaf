import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	accessTokenFresh,
	deviceCodeForm,
	deviceGrantForm,
	DEVICE_GRANT_TYPE,
	displayVerificationUrl,
	idTokenEmail,
	interpretDeviceHttp,
	interpretTokenHttp,
	isSafeVerificationUrl,
	normalizeOAuthSession,
	refreshTokenForm,
	sessionFromTokens,
	XAI_OAUTH_CLIENT_ID,
	XAI_OAUTH_SCOPES,
} from './oauth';

test('the device request uses the public grok client', () => {
	const form = deviceCodeForm();
	assert.equal(form.get('client_id'), XAI_OAUTH_CLIENT_ID);
	assert.equal(form.get('scope'), XAI_OAUTH_SCOPES);
	assert.equal(form.get('referrer'), 'decaf');
	assert.equal(deviceGrantForm('device-secret').get('grant_type'), DEVICE_GRANT_TYPE);
	assert.equal(refreshTokenForm('refresh-secret').get('grant_type'), 'refresh_token');
	assert.equal(refreshTokenForm('refresh-secret').get('refresh_token'), 'refresh-secret');
});

test('a device response becomes a code and a safe verification address', () => {
	const device = interpretDeviceHttp(200, {
		device_code: 'device-secret',
		user_code: 'ABCD-EFGH',
		verification_uri: 'https://auth.x.ai/oauth2/device',
		verification_uri_complete: 'https://auth.x.ai/oauth2/device?user_code=ABCD-EFGH',
		expires_in: 900,
		interval: 5,
	});
	assert.equal(device.userCode, 'ABCD-EFGH');
	assert.equal(device.intervalSeconds, 5);
	assert.equal(displayVerificationUrl(device), 'https://auth.x.ai/oauth2/device?user_code=ABCD-EFGH');
	const withoutComplete = { ...device, verificationUriComplete: null, verificationUri: 'https://auth.x.ai/oauth2/device?from=decaf' };
	assert.equal(displayVerificationUrl(withoutComplete), 'https://auth.x.ai/oauth2/device?from=decaf&user_code=ABCD-EFGH');
});

test('unsafe verification addresses and bad codes are rejected', () => {
	assert.equal(isSafeVerificationUrl('https://auth.x.ai/oauth2/device'), true);
	assert.equal(isSafeVerificationUrl('http://127.0.0.1/callback'), true);
	assert.equal(isSafeVerificationUrl('http://localhost/callback'), true);
	assert.equal(isSafeVerificationUrl('javascript:alert(1)'), false);
	assert.equal(isSafeVerificationUrl('http://evil.example/callback'), false);
	assert.equal(isSafeVerificationUrl('https://auth.x.ai/\u0000device'), false);
	assert.equal(isSafeVerificationUrl('https://auth.x.ai/\u007fdevice'), false);
	assert.throws(() => interpretDeviceHttp(200, {
		device_code: 'device-secret',
		user_code: 'ABCD EFGH',
		verification_uri: 'https://auth.x.ai/oauth2/device',
		expires_in: 900,
	}));
	assert.throws(() => interpretDeviceHttp(200, {
		device_code: 'device-secret',
		user_code: 'ABCD-EFGH',
		verification_uri: 'javascript:alert(1)',
		expires_in: 900,
	}));
	assert.throws(() => interpretDeviceHttp(400, { error: 'invalid_client', error_description: 'Unknown or disabled client' }), /Unknown or disabled client/);
});

test('token polling distinguishes waiting from a finished sign-in', () => {
	assert.equal(interpretTokenHttp(400, { error: 'authorization_pending' }).kind, 'pending');
	assert.equal(interpretTokenHttp(400, { error: 'slow_down' }).kind, 'slow_down');
	assert.equal(interpretTokenHttp(400, { error: 'access_denied' }).kind, 'denied');
	assert.equal(interpretTokenHttp(400, { error: 'expired_token' }).kind, 'expired');
	const failed = interpretTokenHttp(400, { error: 'invalid_grant', error_description: 'refresh rejected' });
	assert.deepEqual(failed, { kind: 'failed', message: 'refresh rejected' });
	const ok = interpretTokenHttp(200, { access_token: 'access', refresh_token: 'refresh', expires_in: 900, id_token: null });
	assert.equal(ok.kind, 'tokens');
	assert.equal(interpretTokenHttp(200, { refresh_token: 'only-refresh' }).kind, 'failed');
});

test('a session keeps its email and refreshes a few minutes early', () => {
	const idToken = 'eyJhbGciOiJub25lIiwidHlwIjoiSldUIn0.eyJzdWIiOiJ1c2VyLTEyMyIsImVtYWlsIjoiZGV2aWNlLWF1dGhAbG9jYWwudGVzdCJ9.sig';
	assert.equal(idTokenEmail(idToken), 'device-auth@local.test');
	const now = 1_700_000_000_000;
	const session = sessionFromTokens({
		accessToken: 'access',
		refreshToken: '',
		expiresInSeconds: 900,
		idToken,
	}, now, { refreshToken: 'previous-refresh', email: 'old@example.com' });
	assert.equal(session.email, 'device-auth@local.test');
	assert.equal(session.refreshToken, 'previous-refresh');
	assert.equal(session.expiresAt, now + 900_000);
	assert.equal(accessTokenFresh(session, now), true);
	assert.equal(accessTokenFresh(session, session.expiresAt - 5 * 60 * 1000), false);
	const missingExpiry = sessionFromTokens({ accessToken: 'access', refreshToken: 'refresh', expiresInSeconds: null, idToken: null }, now, null);
	assert.equal(missingExpiry.expiresAt - now, 30 * 24 * 60 * 60 * 1000);
});

test('saved sessions without an access token are dropped', () => {
	assert.equal(normalizeOAuthSession(null), null);
	assert.equal(normalizeOAuthSession({ accessToken: '  ', refreshToken: 'refresh', expiresAt: 1, email: 'a@example.com' }), null);
	assert.deepEqual(normalizeOAuthSession({ accessToken: ' access ', refreshToken: ' refresh ', expiresAt: 5, email: ' a@example.com ' }), {
		accessToken: 'access',
		refreshToken: 'refresh',
		expiresAt: 5,
		email: 'a@example.com',
	});
});
