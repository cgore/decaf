// POSTs one chat completion and reads the response as it arrives.

import http from 'http';
import https from 'https';
import { takeStreamLines, type ReplyControl } from './stream';

export class StreamAbortError extends Error {
	constructor() {
		super('Stopped.');
		this.name = 'StreamAbortError';
	}
}

const REDIRECT_LIMIT = 5;

// A live reply resets this. Two minutes of silence means the server has stalled.
export const STREAM_IDLE_MS = 120_000;
export const STREAM_STALL_MESSAGE = 'The server stopped sending a reply.';

export interface EventStreamRequest {
	url: string;
	headers: Record<string, string>;
	body: string;
	onLines: (lines: string[]) => void;
	control?: ReplyControl;
	idleMs?: number;
}

export interface EventStreamResult {
	status: number;
	body: string;
}

export function postEventStream(request: EventStreamRequest): Promise<EventStreamResult> {
	const idleMs = request.idleMs ?? STREAM_IDLE_MS;
	return postOnce(request.url, request.headers, request.body, request.onLines, request.control, idleMs, REDIRECT_LIMIT);
}

function postOnce(url: string, headers: Record<string, string>, body: string, onLines: (lines: string[]) => void, control: ReplyControl | undefined, idleMs: number, redirectsLeft: number): Promise<EventStreamResult> {
	if (control?.aborted) return Promise.reject(new StreamAbortError());
	let target: URL;
	try {
		target = new URL(url);
	} catch {
		return Promise.reject(new Error('The base URL must start with http:// or https://.'));
	}
	if (target.protocol !== 'http:' && target.protocol !== 'https:') {
		return Promise.reject(new Error('The base URL must start with http:// or https://.'));
	}
	const lib = target.protocol === 'https:' ? https : http;
	const options: http.RequestOptions = {
		hostname: target.hostname,
		port: target.port ? target.port : undefined,
		path: `${target.pathname}${target.search}`,
		method: 'POST',
		headers: {
			...headers,
			Accept: 'text/event-stream, application/json',
			'Content-Type': 'application/json',
			'Content-Length': new TextEncoder().encode(body).byteLength,
		},
	};
	return new Promise((resolve, reject) => {
		let settled = false;
		let aborted = false;
		let incoming: http.IncomingMessage | null = null;
		let idle: ReturnType<typeof setTimeout> | null = null;
		const disarm = () => {
			if (idle === null) return;
			clearTimeout(idle);
			idle = null;
		};
		const fail = (error: Error) => {
			if (settled) return;
			settled = true;
			disarm();
			reject(error);
		};
		const succeed = (result: EventStreamResult) => {
			if (settled) return;
			settled = true;
			disarm();
			resolve(result);
		};
		const failed = () => fail(aborted || control?.aborted ? new StreamAbortError() : new Error('Could not reach that server.'));
		const stall = () => {
			if (settled) return;
			const error = control?.aborted ? new StreamAbortError() : new Error(STREAM_STALL_MESSAGE);
			fail(error);
			req.destroy();
			incoming?.destroy();
		};
		const arm = () => {
			disarm();
			idle = setTimeout(stall, idleMs);
		};
		const req = lib.request(options, (res) => {
			incoming = res;
			arm();
			const status = res.statusCode ?? 0;
			const chunks: Uint8Array[] = [];
			let pending: Uint8Array = new Uint8Array(0);
			const stream = status >= 200 && status < 300;
			const absorb = (chunk: Uint8Array, flush: boolean) => {
				const combined = pending.length === 0 ? chunk : concatBytes(pending, chunk);
				const taken = takeStreamLines(combined, flush);
				pending = taken.rest;
				if (!stream || taken.lines.length === 0) return;
				try {
					onLines(taken.lines);
				} catch (error) {
					fail(error instanceof Error ? error : new Error('The model returned a reply that could not be read.'));
					res.destroy();
				}
			};
			res.on('data', (chunk: unknown) => {
				arm();
				const bytes = asBytes(chunk);
				chunks.push(bytes);
				if (stream) absorb(bytes, false);
			});
			res.on('end', () => {
				disarm();
				if (aborted || control?.aborted) {
					fail(new StreamAbortError());
					return;
				}
				if (stream) absorb(new Uint8Array(0), true);
				const text = decodeChunks(chunks);
				const location = locationOf(res.headers.location);
				if (location && isRedirect(status) && redirectsLeft > 0) {
					let next: URL;
					try {
						next = new URL(location, url);
					} catch {
						succeed({ status, body: text });
						return;
					}
					if ((next.protocol === 'http:' || next.protocol === 'https:') && next.hostname.toLowerCase() === target.hostname.toLowerCase()) {
						postOnce(next.toString(), { ...headers }, body, onLines, control, idleMs, redirectsLeft - 1).then(succeed, fail);
						return;
					}
				}
				succeed({ status, body: text });
			});
			res.on('error', failed);
		});
		control?.bind(() => {
			aborted = true;
			disarm();
			req.destroy();
			incoming?.destroy();
			fail(new StreamAbortError());
		});
		req.on('error', failed);
		arm();
		req.end(body);
	});
}

function isRedirect(status: number): boolean {
	return status === 301 || status === 302 || status === 307 || status === 308;
}

function locationOf(value: string | string[] | undefined): string | null {
	if (typeof value === 'string') return value.trim() || null;
	if (!Array.isArray(value)) return null;
	for (const item of value) {
		if (item.trim()) return item.trim();
	}
	return null;
}

function asBytes(chunk: unknown): Uint8Array {
	if (chunk instanceof Uint8Array) return chunk;
	if (typeof chunk === 'string') return new TextEncoder().encode(chunk);
	return new Uint8Array(0);
}

function concatBytes(left: Uint8Array, right: Uint8Array): Uint8Array {
	const out = new Uint8Array(left.length + right.length);
	out.set(left, 0);
	out.set(right, left.length);
	return out;
}

function decodeChunks(chunks: Uint8Array[]): string {
	const length = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
	const out = new Uint8Array(length);
	let offset = 0;
	for (const chunk of chunks) {
		out.set(chunk, offset);
		offset += chunk.length;
	}
	return new TextDecoder().decode(out);
}
