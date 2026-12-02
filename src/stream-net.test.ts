import assert from 'node:assert/strict';
import http from 'http';
import type { AddressInfo } from 'net';
import type { Socket } from 'net';
import { test } from 'node:test';
import { postEventStream, STREAM_STALL_MESSAGE } from './stream-net';

function serve(handler: http.RequestListener): Promise<{ url: string; close: () => Promise<void> }> {
	const sockets = new Set<Socket>();
	const server = http.createServer((req, res) => {
		req.resume();
		handler(req, res);
	});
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
	const server = await serve((_req, res) => {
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
	const server = await serve((_req, res) => {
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
	const server = await serve((_req, res) => {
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
