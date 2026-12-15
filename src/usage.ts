// The Usage panel. The next request is an estimate. A finished reply keeps the counts the server reported.

import { contextDetail, estimateTokens } from './models';
import type { SystemPieces } from './context';

export interface ChatUsage {
	prompt: number;
	cached: number | null;
	completion: number;
	reasoning: number | null;
	calls?: number;
}

export interface UsageRow {
	key: string;
	label: string;
	tokens: number;
	value: string;
	included: boolean;
	title: string;
}

export interface UsageReport {
	rows: UsageRow[];
	used: number;
	limit: number | null;
	server: ChatUsage | null;
	serverTurns: number;
}

export interface UsageInput {
	pieces: SystemPieces;
	messages: readonly { role: 'user' | 'assistant'; content: string }[];
	draft: string;
	toolPayload: string;
	toolReminder: string;
	limit: number | null;
	server: ChatUsage | null;
	serverTurns: number;
}

const INCLUDED = 'Already inside the system prompt.';

export function usageCount(value: string): number | null {
	if (!/^\d+$/.test(value)) return null;
	const count = Number(value);
	return Number.isSafeInteger(count) ? count : null;
}

export function parseTokenUsage(value: unknown): ChatUsage | null {
	if (!value || typeof value !== 'object') return null;
	const record = value as { prompt_tokens?: unknown; completion_tokens?: unknown; prompt_tokens_details?: unknown; completion_tokens_details?: unknown };
	const prompt = countField(record.prompt_tokens);
	const completion = countField(record.completion_tokens);
	if (prompt === null || completion === null) return null;
	return {
		prompt,
		completion,
		cached: detailCount(record.prompt_tokens_details, 'cached_tokens'),
		reasoning: detailCount(record.completion_tokens_details, 'reasoning_tokens'),
		calls: 1,
	};
}

// Prompt and cached tokens describe the latest request. Completion and reasoning add up what was written.
export function foldReplyUsage(soFar: ChatUsage | null, next: ChatUsage | null): ChatUsage | null {
	if (!next) return soFar;
	if (!soFar) return next;
	return {
		prompt: next.prompt,
		cached: next.cached,
		completion: soFar.completion + next.completion,
		reasoning: soFar.reasoning !== null && next.reasoning !== null ? soFar.reasoning + next.reasoning : null,
		calls: (soFar.calls ?? 1) + (next.calls ?? 1),
	};
}

export interface ServerUsageView {
	replies: number;
	latest: ChatUsage;
	completion: number;
	reasoning: number | null;
}

export function serverUsageView(usages: readonly (ChatUsage | null | undefined)[]): ServerUsageView | null {
	let latest: ChatUsage | null = null;
	let replies = 0;
	let completion = 0;
	let reasoning: number | null = 0;
	for (const usage of usages) {
		if (!usage) continue;
		replies += 1;
		latest = usage;
		completion += usage.completion;
		reasoning = reasoning !== null && usage.reasoning !== null ? reasoning + usage.reasoning : null;
	}
	if (!latest) return null;
	return { replies, latest, completion, reasoning };
}

export function serverUsageNote(view: ServerUsageView): string {
	const latest = view.replies === 1 ? 'This reply' : 'The latest reply';
	const tail = 'Tool results stay in the server count and drop out of the next estimate.';
	const calls = view.latest.calls;
	if (calls == null) return `${latest} adds every model call together. ${tail}`;
	if (calls <= 1) return `${latest} is one request. ${tail}`;
	return `${latest} shows the last of ${calls} requests. ${tail}`;
}

export function promptTitle(calls: number | null | undefined): string {
	if (calls == null) return 'Every model call in this reply, added together.';
	if (calls <= 1) return 'The last request sent to the server.';
	return `The last of ${calls} requests in this reply.`;
}

export function usageReport(input: UsageInput): UsageReport {
	const draft = input.draft.trim();
	const you = input.messages.filter((message) => message.role === 'user');
	const decaf = input.messages.filter((message) => message.role === 'assistant');
	const rows: UsageRow[] = [
		counted('system', 'System prompt', messageTokens(input.pieces.text)),
	];
	pushIncluded(rows, 'instructions', 'Instructions', input.pieces.instructions);
	pushIncluded(rows, 'tools', 'Tools', input.pieces.tools);
	pushIncluded(rows, 'skills', 'Skills', input.pieces.skills);
	pushIncluded(rows, 'tabs', 'Open tabs', input.pieces.tabs);
	if (you.length > 0) rows.push(counted('you', 'You', messagesTokens(you)));
	if (decaf.length > 0) rows.push(counted('decaf', 'Decaf', messagesTokens(decaf)));
	if (input.toolReminder) rows.push(counted('reminder', 'Tool reminder', messageTokens(input.toolReminder)));
	if (input.toolPayload) rows.push(counted('definitions', 'Tool definitions', messageTokens(input.toolPayload)));
	rows.push(counted('draft', 'Draft', draft ? messageTokens(draft) : 0));
	const used = rows.filter((row) => !row.included).reduce((sum, row) => sum + row.tokens, 0);
	const limit = input.limit !== null && input.limit > 0 ? input.limit : null;
	rows.push(usedRow(used, limit));
	if (limit !== null) rows.push(counted('free', 'Free', Math.max(0, limit - used)));
	return { rows, used, limit, server: input.server, serverTurns: input.serverTurns };
}

function pushIncluded(rows: UsageRow[], key: string, label: string, text: string): void {
	if (!text) return;
	const tokens = estimateTokens(text);
	rows.push({ key, label, tokens, value: contextDetail(tokens), included: true, title: INCLUDED });
}

function counted(key: string, label: string, tokens: number): UsageRow {
	return { key, label, tokens, value: contextDetail(tokens), included: false, title: '' };
}

function usedRow(used: number, limit: number | null): UsageRow {
	const share = limit === null ? '' : ` · ${Math.round((used / limit) * 100)}%`;
	return { key: 'used', label: 'Used', tokens: used, value: `${contextDetail(used)}${share}`, included: false, title: '' };
}

function messageTokens(text: string): number {
	return estimateTokens(text) + 4;
}

function messagesTokens(messages: readonly { content: string }[]): number {
	let tokens = 0;
	for (const message of messages) tokens += messageTokens(message.content);
	return tokens;
}

function countField(value: unknown): number | null {
	if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) return null;
	return value;
}

function detailCount(details: unknown, key: string): number | null {
	if (!isRecord(details) || !Object.prototype.hasOwnProperty.call(details, key)) return null;
	return countField(details[key]);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}
