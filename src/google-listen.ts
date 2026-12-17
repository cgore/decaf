// Local redirect for Google desktop sign-in. The server binds to 127.0.0.1
// and accepts one matching response.

import { createServer, type IncomingMessage, type ServerResponse } from 'http';

export function oauthRedirectUri(port: number): string {
	return `http://127.0.0.1:${port}`;
}

export function parseOAuthRedirect(raw: string, expectedState: string): { code: string } | { error: string } | null {
	let url: URL;
	try {
		url = new URL(raw, 'http://127.0.0.1');
	} catch {
		return null;
	}
	if (url.pathname !== '/' && url.pathname !== '/callback') return null;
	if (!url.searchParams.has('code') && !url.searchParams.has('error') && !url.searchParams.has('state')) return null;
	const state = url.searchParams.get('state') ?? '';
	if (state !== expectedState) return { error: 'The sign-in response did not match this request.' };
	const error = url.searchParams.get('error');
	if (error) return { error: 'Sign-in was cancelled.' };
	const code = url.searchParams.get('code')?.trim() ?? '';
	if (!code) return { error: 'Sign-in did not return a code.' };
	return { code };
}

export interface OAuthListener {
	port: Promise<number>;
	result: Promise<{ code: string } | { error: string }>;
	close: () => void;
}

export function listenForOAuthCode(expectedState: string, timeoutMs = 180_000): OAuthListener {
	let finish = (_outcome: { code: string } | { error: string }): void => undefined;
	const result = new Promise<{ code: string } | { error: string }>((resolve) => {
		finish = (outcome) => resolve(outcome);
	});
	let settled = false;
	let portSettled = false;
	let rejectPort = (_error: Error): void => undefined;
	const done = (outcome: { code: string } | { error: string }) => {
		if (settled) return;
		settled = true;
		window.clearTimeout(timer);
		server.close();
		if (!portSettled) {
			portSettled = true;
			rejectPort(new Error('error' in outcome ? outcome.error : 'Sign-in was cancelled.'));
		}
		finish(outcome);
	};
	const server = createServer((request: IncomingMessage, response: ServerResponse) => {
		const outcome = parseOAuthRedirect(request.url ?? '', expectedState);
		if (outcome === null) {
			response.statusCode = 404;
			response.end('Not found');
			return;
		}
		response.statusCode = 200;
		response.setHeader('Content-Type', 'text/html; charset=utf-8');
		const ok = 'code' in outcome;
		response.end(ok
			? '<!doctype html><title>Decaf</title><p>Signed in. You can close this window and return to Obsidian.</p>'
			: '<!doctype html><title>Decaf</title><p>Sign-in did not finish. You can close this window and return to Obsidian.</p>');
		done(outcome);
	});
	const timer = window.setTimeout(() => done({ error: 'Sign-in timed out.' }), timeoutMs);
	const port = new Promise<number>((resolve, reject) => {
		rejectPort = reject;
		server.once('error', () => {
			done({ error: 'Could not listen for sign-in on this computer.' });
		});
		server.listen(0, '127.0.0.1', () => {
			if (portSettled) return;
			const address = server.address();
			if (!address || typeof address === 'string') {
				done({ error: 'Could not listen for sign-in on this computer.' });
				return;
			}
			portSettled = true;
			resolve(address.port);
		});
	});
	return {
		port,
		result,
		close: () => done({ error: 'Sign-in was cancelled.' }),
	};
}
