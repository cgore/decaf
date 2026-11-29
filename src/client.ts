import { requestUrl } from 'obsidian';

export interface ChatTurn {
	role: 'system' | 'user' | 'assistant';
	content: string;
}

export const DECAF_SYSTEM_PROMPT = 'You are Decaf, an assistant in Obsidian. This conversation is a Markdown note. Answer in Markdown.';

export interface ChatRequest {
	baseUrl: string;
	apiKey: string;
	model: string;
	messages: ChatTurn[];
	auth?: 'oauth' | 'key';
	reasoningEffort?: string | null;
}

// Local OpenAI-compatible servers speak chat completions. xAI still serves
// this endpoint at {baseUrl}/chat/completions. The default base URL is
// https://api.x.ai/v1 and the default model is grok-4.7.
export async function completeChat(request: ChatRequest): Promise<string> {
	const baseUrl = request.baseUrl.trim().replace(/\/+$/, '');
	const apiKey = request.apiKey.trim();
	const model = request.model.trim();
	if (!baseUrl) throw new Error('Set a base URL in Decaf settings.');
	if (!apiKey) throw new Error('Set an API key in Decaf settings.');
	if (!model) throw new Error('Set a model in Decaf settings.');

	let response;
	try {
		response = await requestUrl({
			url: `${baseUrl}/chat/completions`,
			method: 'POST',
			throw: true,
			contentType: 'application/json',
			headers: { Authorization: `Bearer ${apiKey}` },
			body: JSON.stringify(chatBody(model, request.messages, request.reasoningEffort)),
		});
	} catch (error) {
		throw new Error(requestError(error, request.auth ?? 'key'));
	}

	const content = assistantContent(response.json);
	if (!content) throw new Error('The model returned an empty reply.');
	return content;
}

function chatBody(model: string, messages: ChatTurn[], reasoningEffort: string | null | undefined): { model: string; messages: ChatTurn[]; reasoning_effort?: string } {
	if (!reasoningEffort) return { model, messages };
	return { model, messages, reasoning_effort: reasoningEffort };
}

function assistantContent(json: unknown): string | null {
	if (!json || typeof json !== 'object') return null;
	const choices = (json as { choices?: unknown }).choices;
	if (!Array.isArray(choices)) return null;
	const first = choices[0];
	if (!first || typeof first !== 'object') return null;
	const message = (first as { message?: unknown }).message;
	if (!message || typeof message !== 'object') return null;
	const refusal = (message as { refusal?: unknown }).refusal;
	if (typeof refusal === 'string' && refusal.trim()) throw new Error(refusal);
	return textContent((message as { content?: unknown }).content);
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

function requestError(error: unknown, auth: 'oauth' | 'key'): string {
	if (error && typeof error === 'object') {
		const record = error as { message?: unknown; status?: unknown; json?: unknown };
		const detail = apiError(record.json);
		const status = typeof record.status === 'number' ? record.status : null;
		const statusText = status !== null ? ` (${status})` : '';
		const base = detail ? `${detail}${statusText}` : typeof record.message === 'string' && record.message.trim() ? record.message : '';
		if (base) return withAuthHint(base, auth, status);
	}
	if (typeof error === 'string' && error.trim()) return error;
	return 'The request to the model failed.';
}

function withAuthHint(message: string, auth: 'oauth' | 'key', status: number | null): string {
	if (auth !== 'oauth') return message;
	if (status === 401) return `${message} Sign in again for this account in Decaf settings.`;
	if (status === 403) return `${message} This signed-in account could not use the API. Sign out of it in Decaf settings to use an API key.`;
	return message;
}

function apiError(json: unknown): string | null {
	if (!json || typeof json !== 'object') return null;
	const error = (json as { error?: unknown }).error;
	if (typeof error === 'string' && error.trim()) return error;
	if (error && typeof error === 'object') {
		const message = (error as { message?: unknown }).message;
		if (typeof message === 'string' && message.trim()) return message;
	}
	return null;
}
