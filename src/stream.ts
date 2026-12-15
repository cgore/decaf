// Assembles one chat-completion stream. The network lives in stream-net.ts, so tests can import this file.

import { parseAssistantMessage, type AssistantMessage, type ToolCall } from './completion';
import { parseTokenUsage, type ChatUsage } from './usage';

export interface StreamTool {
	index: number;
	id: string;
	name: string;
	arguments: string;
}

export interface StreamState {
	content: string;
	reasoning: string;
	refusal: string;
	tools: StreamTool[];
	sawEvent: boolean;
	done: boolean;
	error: string | null;
	usage: ChatUsage | null;
}

// A stream that already showed text, then failed. The partial has no tool calls.
export class ReplyStoppedError extends Error {
	readonly partial: AssistantMessage;

	constructor(message: string, partial: AssistantMessage) {
		super(message);
		this.name = 'ReplyStoppedError';
		this.partial = partial;
	}
}

export function streamFailure(state: StreamState, message: string): Error {
	const partial = finishStream(state, '', true);
	if (partial.content || partial.reasoning) return new ReplyStoppedError(message, partial);
	return new Error(message);
}

export class ReplyControl {
	aborted = false;
	private destroy: (() => void) | null = null;
	private waiters: Array<() => void> = [];

	stop(): void {
		this.aborted = true;
		const destroy = this.destroy;
		this.destroy = null;
		destroy?.();
		const waiters = this.waiters;
		this.waiters = [];
		for (const waiter of waiters) waiter();
	}

	bind(destroy: () => void): void {
		this.destroy = destroy;
		if (this.aborted) this.stop();
	}

	whenStopped(): Promise<void> {
		if (this.aborted) return Promise.resolve();
		return new Promise((resolve) => {
			if (this.aborted) {
				resolve();
				return;
			}
			this.waiters.push(resolve);
		});
	}
}

// The work promise is always handled. A stop returns before it finishes.
export async function untilStopped<T>(work: Promise<T>, whenStopped?: Promise<void>): Promise<{ stopped: true } | { stopped: false; value: T }> {
	const settled = work.then(
		(value) => ({ kind: 'value' as const, value }),
		(error: unknown) => ({ kind: 'error' as const, error }),
	);
	if (!whenStopped) {
		const done = await settled;
		if (done.kind === 'error') throw done.error;
		return { stopped: false, value: done.value };
	}
	const outcome = await Promise.race([
		settled,
		whenStopped.then(() => ({ kind: 'stopped' as const })),
	]);
	if (outcome.kind === 'stopped') return { stopped: true };
	if (outcome.kind === 'error') throw outcome.error;
	return { stopped: false, value: outcome.value };
}

export function createStreamState(): StreamState {
	return { content: '', reasoning: '', refusal: '', tools: [], sawEvent: false, done: false, error: null, usage: null };
}

export function formatElapsed(ms: number): string {
	const total = Math.max(0, Math.floor(ms / 1000));
	const minutes = Math.floor(total / 60);
	const seconds = total % 60;
	return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}

// True when the visible answer grew. The text is the untrimmed accumulation.
export function pushStreamLine(state: StreamState, line: string): boolean {
	if (state.done) return false;
	const trimmed = line.replace(/^\uFEFF/, '').trim();
	if (!trimmed || trimmed.startsWith(':')) return false;
	if (!trimmed.startsWith('data:')) return false;
	const data = trimmed.slice('data:'.length).trim();
	if (data === '[DONE]') {
		state.done = true;
		state.sawEvent = true;
		return false;
	}
	if (!data) return false;
	try {
		return applyPayload(state, JSON.parse(data) as unknown);
	} catch {
		return false;
	}
}

export function finishStream(state: StreamState, rawBody: string, partial = false): AssistantMessage {
	if (partial) {
		return withUsage(state, {
			content: state.content.trim() || null,
			toolCalls: [],
			refusal: null,
			reasoning: state.reasoning.trim() || null,
			stopped: true,
		});
	}
	if (state.error) {
		const kept = finishStream(state, '', true);
		if (kept.content || kept.reasoning) throw new ReplyStoppedError(state.error, kept);
		throw new Error(state.error);
	}
	if (!state.sawEvent) return readWholeReply(rawBody);
	const content = state.content.trim();
	const reasoning = state.reasoning.trim();
	const refusal = state.refusal.trim();
	const toolCalls = assembledTools(state);
	if (refusal) throw new Error(refusal);
	if (!content && toolCalls.length === 0 && !reasoning) throw new Error('The model returned an empty reply.');
	return withUsage(state, { content: content || null, toolCalls, refusal: null, reasoning: reasoning || null, stopped: false });
}

function withUsage(state: StreamState, message: AssistantMessage): AssistantMessage {
	if (!state.usage) return message;
	return { ...message, usage: state.usage };
}

export function takeStreamLines(buffer: Uint8Array, flush: boolean): { lines: string[]; rest: Uint8Array } {
	const lines: string[] = [];
	let start = 0;
	for (let index = 0; index < buffer.length; index += 1) {
		if (buffer[index] !== 0x0a) continue;
		lines.push(decodeLine(buffer.subarray(start, index)));
		start = index + 1;
	}
	if (!flush) return { lines, rest: start === 0 ? buffer : buffer.slice(start) };
	if (start < buffer.length) lines.push(decodeLine(buffer.subarray(start)));
	return { lines, rest: new Uint8Array(0) };
}

function applyPayload(state: StreamState, json: unknown): boolean {
	if (!json || typeof json !== 'object') return false;
	const usage = parseTokenUsage((json as { usage?: unknown }).usage);
	if (usage) state.usage = usage;
	state.sawEvent = true;
	const record = json as { error?: unknown; choices?: unknown };
	if (!isUnknownArray(record.choices)) {
		const detail = errorText(record.error);
		if (detail) state.error = detail;
		return false;
	}
	const first = record.choices[0];
	if (!first || typeof first !== 'object') return false;
	const choice = first as { delta?: unknown; message?: unknown };
	const raw = choice.delta ?? choice.message;
	if (!raw || typeof raw !== 'object') return false;
	const delta = raw as { content?: unknown; refusal?: unknown; tool_calls?: unknown; function_call?: unknown; reasoning_content?: unknown; reasoning?: unknown };
	if (typeof delta.refusal === 'string') state.refusal += delta.refusal;
	const reasoning = typeof delta.reasoning_content === 'string' ? delta.reasoning_content : typeof delta.reasoning === 'string' ? delta.reasoning : '';
	if (reasoning) state.reasoning += reasoning;
	const grew = appendContent(state, delta.content);
	if (Array.isArray(delta.tool_calls)) applyToolDeltas(state, delta.tool_calls);
	else if (delta.function_call && typeof delta.function_call === 'object') applyToolDeltas(state, [{ index: 0, function: delta.function_call }]);
	return grew;
}

function isUnknownArray(value: unknown): value is unknown[] {
	return Array.isArray(value);
}

function appendContent(state: StreamState, content: unknown): boolean {
	const before = state.content.length;
	if (typeof content === 'string') state.content += content;
	else if (Array.isArray(content)) {
		for (const part of content) {
			if (typeof part === 'string') state.content += part;
			else if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
				state.content += (part as { text: string }).text;
			}
		}
	}
	return state.content.length > before;
}

function applyToolDeltas(state: StreamState, value: unknown[]): void {
	for (const item of value) {
		if (!item || typeof item !== 'object') continue;
		const record = item as { index?: unknown; id?: unknown; function?: unknown; name?: unknown; arguments?: unknown };
		const index = toolIndex(state, record.index);
		let slot = state.tools.find((tool) => tool.index === index);
		if (!slot) {
			slot = { index, id: '', name: '', arguments: '' };
			state.tools.push(slot);
		}
		if (typeof record.id === 'string' && record.id.trim()) slot.id = record.id;
		const fn = record.function && typeof record.function === 'object' ? record.function as { name?: unknown; arguments?: unknown } : null;
		const name = fn ? fn.name : record.name;
		const args = fn ? fn.arguments : record.arguments;
		if (typeof name === 'string') slot.name += name;
		appendArguments(slot, args);
	}
}

function toolIndex(state: StreamState, value: unknown): number {
	if (typeof value === 'number' && Number.isInteger(value) && value >= 0) return value;
	let max = -1;
	for (const tool of state.tools) if (tool.index > max) max = tool.index;
	return max + 1;
}

function appendArguments(slot: StreamTool, value: unknown): void {
	if (typeof value === 'string') slot.arguments += value;
	else if (value && typeof value === 'object' && slot.arguments.length === 0) slot.arguments = JSON.stringify(value);
}

function assembledTools(state: StreamState): ToolCall[] {
	const sorted = state.tools.slice().sort((left, right) => left.index - right.index);
	const calls: ToolCall[] = [];
	for (const tool of sorted) {
		const name = tool.name.trim();
		if (!name) continue;
		calls.push({
			id: tool.id.trim() || `call-${calls.length + 1}`,
			name,
			arguments: tool.arguments.length > 0 ? tool.arguments : '{}',
		});
	}
	return calls;
}

function readWholeReply(rawBody: string): AssistantMessage {
	let json: unknown;
	try {
		json = JSON.parse(rawBody);
	} catch {
		throw new Error('The model returned a reply that could not be read.');
	}
	const message = parseAssistantMessage(json);
	const usage = parseTokenUsage(json && typeof json === 'object' ? (json as { usage?: unknown }).usage : null);
	if (usage) message.usage = usage;
	if (message.refusal) throw new Error(message.refusal);
	if (!message.content && message.toolCalls.length === 0 && !message.reasoning) {
		const detail = errorText(json && typeof json === 'object' ? (json as { error?: unknown }).error : null);
		throw new Error(detail ?? 'The model returned an empty reply.');
	}
	return message;
}

function errorText(value: unknown): string | null {
	if (typeof value === 'string' && value.trim()) return value.trim();
	if (!value || typeof value !== 'object') return null;
	const message = (value as { message?: unknown }).message;
	if (typeof message === 'string' && message.trim()) return message.trim();
	return null;
}

function decodeLine(bytes: Uint8Array): string {
	let end = bytes.length;
	if (end > 0 && bytes[end - 1] === 0x0d) end -= 1;
	return new TextDecoder().decode(end === bytes.length ? bytes : bytes.subarray(0, end));
}
