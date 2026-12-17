import assert from 'node:assert/strict';
import { get } from 'node:http';
import { test } from 'node:test';
import { listenForOAuthCode, oauthRedirectUri, parseOAuthRedirect } from './google-listen';

function fetchText(url: string): Promise<{ status: number; body: string }> {
	return new Promise((resolve, reject) => {
		get(url, (response) => {
			const chunks: Buffer[] = [];
			response.on('data', (chunk: Buffer) => chunks.push(chunk));
			response.on('end', () => resolve({ status: response.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }));
		}).on('error', reject);
	});
}

test('a redirect without a code is ignored and a mismatch is refused', () => {
	assert.equal(parseOAuthRedirect('/favicon.ico', 'state'), null);
	assert.equal(parseOAuthRedirect('/', 'state'), null);
	const mismatch = parseOAuthRedirect('/?code=abc&state=other', 'state');
	assert.equal('error' in (mismatch ?? {}) && mismatch && 'error' in mismatch && /did not match/.test(mismatch.error), true);
	const cancelled = parseOAuthRedirect('/callback?error=access_denied&state=state', 'state');
	assert.equal('error' in (cancelled ?? {}) && cancelled && 'error' in cancelled && cancelled.error, 'Sign-in was cancelled.');
	assert.deepEqual(parseOAuthRedirect('/?code=abc&state=state', 'state'), { code: 'abc' });
});

test('the local listener returns one matching code', async () => {
	const listener = listenForOAuthCode('state-1', 2000);
	const port = await listener.port;
	assert.equal(oauthRedirectUri(port), `http://127.0.0.1:${port}`);
	const page = await fetchText(`http://127.0.0.1:${port}/?code=abc&state=state-1`);
	assert.equal(page.status, 200);
	assert.match(page.body, /Signed in/);
	assert.deepEqual(await listener.result, { code: 'abc' });
});

test('closing the listener cancels sign-in', async () => {
	const listener = listenForOAuthCode('state-2', 2000);
	await listener.port;
	listener.close();
	const outcome = await listener.result;
	assert.equal('error' in outcome && outcome.error, 'Sign-in was cancelled.');
});
