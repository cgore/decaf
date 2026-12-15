// The chat-completions message shapes. Parsing lives here so tests do not load Obsidian.

import type { ChatUsage } from './usage';

export interface ToolCall {
	id: string;
	name: string;
	arguments: string;
}

export interface AssistantMessage {
	content: string | null;
	toolCalls: ToolCall[];
	refusal: string | null;
	reasoning?: string | null;
	stopped?: boolean;
	usage?: ChatUsage | null;
}

export interface ApiToolCall {
	id: string;
	type: 'function';
	function: { name: string; arguments: string };
}

export type ApiContentPart =
	| { type: 'text'; text: string }
	| { type: 'image_url'; image_url: { url: string } };

export interface ApiMessage {
	role: 'system' | 'user' | 'assistant' | 'tool';
	content: string | ApiContentPart[] | null;
	tool_calls?: ApiToolCall[];
	tool_call_id?: string;
}

export function parseAssistantMessage(json: unknown): AssistantMessage {
	const empty: AssistantMessage = { content: null, toolCalls: [], refusal: null };
	if (!json || typeof json !== 'object') return empty;
	const choices = (json as { choices?: unknown }).choices;
	if (!isUnknownArray(choices)) return empty;
	const first = choices[0];
	if (!first || typeof first !== 'object') return empty;
	const message = (first as { message?: unknown }).message;
	if (!message || typeof message !== 'object') return empty;
	const record = message as { refusal?: unknown; content?: unknown; tool_calls?: unknown; function_call?: unknown; reasoning_content?: unknown; reasoning?: unknown };
	const refusal = typeof record.refusal === 'string' && record.refusal.trim() ? record.refusal.trim() : null;
	return {
		content: textContent(record.content),
		toolCalls: toolCalls(record.tool_calls, record.function_call),
		refusal,
		reasoning: reasoningText(record.reasoning_content, record.reasoning),
	};
}

export function assistantApiMessage(message: AssistantMessage): ApiMessage {
	const api: ApiMessage = { role: 'assistant', content: message.content ?? '' };
	if (message.toolCalls.length > 0) {
		api.tool_calls = message.toolCalls.map((call) => ({
			id: call.id,
			type: 'function',
			function: { name: call.name, arguments: call.arguments },
		}));
	}
	return api;
}

export function toolApiMessage(call: ToolCall, content: string): ApiMessage {
	return { role: 'tool', tool_call_id: call.id, content };
}

function reasoningText(primary: unknown, fallback: unknown): string | null {
	const value = typeof primary === 'string' ? primary : typeof fallback === 'string' ? fallback : '';
	const trimmed = value.trim();
	return trimmed.length > 0 ? trimmed : null;
}

function textContent(content: unknown): string | null {
	if (typeof content === 'string') {
		const trimmed = content.trim();
		return trimmed.length > 0 ? trimmed : null;
	}
	if (!Array.isArray(content)) return null;
	const parts: string[] = [];
	for (const part of content) {
		if (typeof part === 'string') parts.push(part);
		else if (part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
			parts.push((part as { text: string }).text);
		}
	}
	const joined = parts.join('').trim();
	return joined.length > 0 ? joined : null;
}

function toolCalls(value: unknown, legacy: unknown): ToolCall[] {
	if (Array.isArray(value)) {
		const calls: ToolCall[] = [];
		for (let index = 0; index < value.length; index += 1) {
			const call = oneToolCall(value[index], index);
			if (call) calls.push(call);
		}
		if (calls.length > 0) return calls;
	}
	const single = oneToolCall(legacy, 0);
	return single ? [single] : [];
}

function oneToolCall(value: unknown, index: number): ToolCall | null {
	if (!value || typeof value !== 'object') return null;
	const record = value as { id?: unknown; name?: unknown; arguments?: unknown; function?: unknown };
	const fn = record.function && typeof record.function === 'object' ? record.function as { name?: unknown; arguments?: unknown } : null;
	const name = typeof fn?.name === 'string' ? fn.name : typeof record.name === 'string' ? record.name : '';
	if (!name.trim()) return null;
	const rawArgs = fn ? fn.arguments : record.arguments;
	const id = typeof record.id === 'string' && record.id.trim() ? record.id : `call-${index + 1}`;
	return { id, name: name.trim(), arguments: argumentsText(rawArgs) };
}

function isUnknownArray(value: unknown): value is unknown[] {
	return Array.isArray(value);
}

function argumentsText(value: unknown): string {
	if (typeof value === 'string') return value;
	if (value && typeof value === 'object') return JSON.stringify(value);
	return '{}';
}
