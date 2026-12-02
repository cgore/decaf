import assert from 'node:assert/strict';
import http from 'http';
import type { AddressInfo } from 'net';
import type { Socket } from 'net';
import { test } from 'node:test';
import { createStreamState, finishStream, pushStreamLine, ReplyControl } from './stream';
import { postEventStream, STREAM_STALL_MESSAGE, StreamAbortError } from './stream-net';

function serve(handler: http.RequestListener): Promise<{ url: string; close: () => Promise<void> }> {
	const sockets = new Set<Socket>();
	const server = http.createServer(handler);
	server.on('connection', (socket) => {
		sockets.add(socket);
		socket.on('close', () => sockets.delete(socket));
	});
	return new Promise((resolve) => {
		server.listen(0, '127.0.0.1', () => {
			const address = server.address() as AddressInfo;
			resolve({
				url: `http://127.0.0.1:${address.port}`,
				close: () => new Promise((done, reject) => {
					for (const socket of sockets) socket.destroy();
					server.close((error) => error ? reject(error) : done());
				}),
			});
		});
	});
}

test('a server that stays silent ends the reply', async () => {
	const server = await serve((req, res) => {
		req.resume();
		res.writeHead(200, { 'Content-Type': 'text/event-stream' });
	});
	try {
		await assert.rejects(
			() => postEventStream({
				url: `${server.url}/chat/completions`,
				headers: {},
				body: '{}',
				idleMs: 200,
				onLines: () => undefined,
			}),
			(error: unknown) => error instanceof Error && error.message === STREAM_STALL_MESSAGE,
		);
	} finally {
		await server.close();
	}
});

test('silence after a chunk ends the reply and keeps that chunk', async () => {
	const server = await serve((req, res) => {
		req.resume();
		res.writeHead(200, { 'Content-Type': 'text/event-stream' });
		res.write('data: Hi\n');
	});
	const lines: string[] = [];
	try {
		await assert.rejects(
			() => postEventStream({
				url: `${server.url}/chat/completions`,
				headers: {},
				body: '{}',
				idleMs: 200,
				onLines: (chunk) => lines.push(...chunk),
			}),
			(error: unknown) => error instanceof Error && error.message === STREAM_STALL_MESSAGE,
		);
		assert.deepEqual(lines, ['data: Hi']);
	} finally {
		await server.close();
	}
});

test('chunks that keep arriving are not a stall', async () => {
	const server = await serve((req, res) => {
		req.resume();
		res.writeHead(200, { 'Content-Type': 'text/event-stream' });
		let count = 0;
		const timer = setInterval(() => {
			count += 1;
			res.write(`data: ${count}\n`);
			if (count === 3) {
				clearInterval(timer);
				res.end();
			}
		}, 80);
		res.on('close', () => clearInterval(timer));
	});
	const lines: string[] = [];
	try {
		const result = await postEventStream({
			url: `${server.url}/chat/completions`,
			headers: {},
			body: '{}',
			idleMs: 200,
			onLines: (chunk) => lines.push(...chunk),
		});
		assert.equal(result.status, 200);
		assert.deepEqual(lines.filter((line) => line.startsWith('data:')), ['data: 1', 'data: 2', 'data: 3']);
	} finally {
		await server.close();
	}
});

function readBody(req: http.IncomingMessage): Promise<string> {
	return new Promise((resolve, reject) => {
		const chunks: Buffer[] = [];
		req.on('data', (chunk: Buffer | string) => chunks.push(Buffer.from(chunk)));
		req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
		req.on('error', reject);
	});
}

test('a same-host redirect is followed and the body is sent again', async () => {
	const seen: string[] = [];
	const server = await serve(async (req, res) => {
		const body = await readBody(req);
		seen.push(`${req.url} ${body}`);
		if (req.url === '/chat/completions') {
			res.writeHead(307, { Location: '/v1/chat/completions' });
			res.end();
			return;
		}
		res.writeHead(200, { 'Content-Type': 'text/event-stream' });
		res.end('data: {"choices":[{"delta":{"content":"Hi"}}]}\n');
	});
	const lines: string[] = [];
	try {
		const result = await postEventStream({
			url: `${server.url}/chat/completions`,
			headers: { Authorization: 'Bearer secret' },
			body: '{"model":"grok"}',
			onLines: (chunk) => lines.push(...chunk),
		});
		assert.equal(result.status, 200);
		assert.deepEqual(seen, [
			'/chat/completions {"model":"grok"}',
			'/v1/chat/completions {"model":"grok"}',
		]);
		assert.deepEqual(lines, ['data: {"choices":[{"delta":{"content":"Hi"}}]}']);
	} finally {
		await server.close();
	}
});

test('a redirect to another host is not followed', async () => {
	const server = await serve((req, res) => {
		req.resume();
		res.writeHead(302, { Location: 'http://example.com/chat' });
		res.end('stay');
	});
	try {
		const result = await postEventStream({
			url: `${server.url}/chat/completions`,
			headers: {},
			body: '{}',
			idleMs: 1000,
			onLines: () => undefined,
		});
		assert.equal(result.status, 302);
		assert.equal(result.body, 'stay');
	} finally {
		await server.close();
	}
});

test('stop aborts a reply that has already started', async () => {
	const control = new ReplyControl();
	const server = await serve((req, res) => {
		req.resume();
		res.writeHead(200, { 'Content-Type': 'text/event-stream' });
		res.write('data: Hi\n');
	});
	const lines: string[] = [];
	try {
		await assert.rejects(
			() => postEventStream({
				url: `${server.url}/chat/completions`,
				headers: {},
				body: '{}',
				idleMs: 5000,
				control,
				onLines: (chunk) => {
					lines.push(...chunk);
					control.stop();
				},
			}),
			(error: unknown) => error instanceof StreamAbortError,
		);
		assert.deepEqual(lines, ['data: Hi']);
	} finally {
		await server.close();
	}
});

test('a whole JSON body stays available when the server ignores the stream', async () => {
	const payload = { choices: [{ message: { content: 'Hi', tool_calls: [{ id: 'call-9', function: { name: 'links', arguments: '{}' } }] } }] };
	const server = await serve((req, res) => {
		req.resume();
		res.writeHead(200, { 'Content-Type': 'application/json' });
		res.end(JSON.stringify(payload));
	});
	const state = createStreamState();
	try {
		const result = await postEventStream({
			url: `${server.url}/chat/completions`,
			headers: {},
			body: '{}',
			onLines: (lines) => {
				for (const line of lines) pushStreamLine(state, line);
			},
		});
		assert.equal(result.status, 200);
		assert.equal(state.sawEvent, false);
		const message = finishStream(state, result.body);
		assert.equal(message.content, 'Hi');
		assert.equal(message.toolCalls[0]?.name, 'links');
	} finally {
		await server.close();
	}
});

test('an error status is returned without streaming lines', async () => {
	let calls = 0;
	const server = await serve((req, res) => {
		req.resume();
		res.writeHead(500, { 'Content-Type': 'application/json' });
		res.end(JSON.stringify({ error: { message: 'nope' } }));
	});
	try {
		const result = await postEventStream({
			url: `${server.url}/chat/completions`,
			headers: {},
			body: '{}',
			onLines: () => { calls += 1; },
		});
		assert.equal(result.status, 500);
		assert.equal(calls, 0);
		assert.match(result.body, /nope/);
	} finally {
		await server.close();
	}
});
