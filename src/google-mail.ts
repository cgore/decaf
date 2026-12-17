// Gmail message text. The raw RFC 5322 body is what send and draft upload.
// Reading prefers the plain part and falls back to HTML reduced to text.

import { decodeBase64Url } from './google-auth';
import { asRecord, headerSafe, type MailMessage } from './service-account';

const TEXT_LIMIT = 100_000;
const LIST_LIMIT = 20;

export function mailRaw(from: string, message: MailMessage): string {
	const lines = [`From: ${from}`, `To: ${message.to.join(', ')}`];
	if (message.cc.length > 0) lines.push(`Cc: ${message.cc.join(', ')}`);
	lines.push(
		`Subject: ${headerValue(message.subject)}`,
		'MIME-Version: 1.0',
		'Content-Type: text/plain; charset=utf-8',
		'Content-Transfer-Encoding: 8bit',
		'',
		message.text,
	);
	return lines.join('\r\n');
}

export function mailPreview(message: MailMessage): string {
	const lines = [`To: ${message.to.join(', ')}`];
	if (message.cc.length > 0) lines.push(`Cc: ${message.cc.join(', ')}`);
	lines.push(`Subject: ${message.subject}`, '', message.text);
	return lines.join('\n');
}

export function formatMailList(rows: readonly { id: string; from: string; date: string; subject: string; snippet: string }[]): string {
	if (rows.length === 0) return 'No messages.';
	return rows.slice(0, LIST_LIMIT).map((row) => {
		const from = row.from || 'unknown';
		const date = row.date || 'no date';
		const subject = row.subject || '(no subject)';
		const snippet = row.snippet ? `\n${row.snippet}` : '';
		return `${date}  ${from}\n${subject}  id: ${row.id}${snippet}`;
	}).join('\n\n');
}

export function parseMailList(body: unknown): { id: string }[] {
	const record = asRecord(body);
	const messages = record?.messages;
	if (!Array.isArray(messages)) return [];
	const rows: { id: string }[] = [];
	for (const entry of messages) {
		if (rows.length >= LIST_LIMIT) break;
		const item = asRecord(entry);
		const id = text(item?.id);
		if (id) rows.push({ id });
	}
	return rows;
}

export function parseMailMessage(body: unknown): { id: string; from: string; to: string; cc: string; date: string; subject: string; snippet: string; text: string } | { error: string } {
	const record = asRecord(body);
	if (!record) return { error: 'Gmail returned an empty message.' };
	const id = text(record.id);
	if (!id) return { error: 'Gmail returned a message without an id.' };
	const headers = headerMap(record.payload);
	const plain = findPart(record.payload, 'text/plain');
	const html = findPart(record.payload, 'text/html');
	const decoded = plain ? decodePart(plain) : html ? htmlText(decodePart(html)) : '';
	const bodyText = cap(decoded.trim());
	return {
		id,
		from: headers.get('from') ?? '',
		to: headers.get('to') ?? '',
		cc: headers.get('cc') ?? '',
		date: headers.get('date') ?? '',
		subject: headers.get('subject') ?? '',
		snippet: textOf(record.snippet),
		text: bodyText,
	};
}

export function formatMailMessage(message: { from: string; to: string; cc: string; date: string; subject: string; text: string }): string {
	const lines = [
		message.date ? `Date: ${message.date}` : '',
		message.from ? `From: ${message.from}` : '',
		message.to ? `To: ${message.to}` : '',
		message.cc ? `Cc: ${message.cc}` : '',
		`Subject: ${message.subject || '(no subject)'}`,
		'',
		message.text || '(no text)',
	].filter((line, index, all) => line !== '' || index > 0 && all[index - 1] !== '');
	return cap(lines.join('\n'));
}

export function mailMessageReady(from: string, message: MailMessage): string | null {
	if (!headerSafe(from) || !from.includes('@')) return 'That mailbox has no address yet.';
	if (message.to.length === 0) return 'Pass to.';
	if (!headerSafe(message.subject)) return 'Pass a subject on one line.';
	if (message.text.length > TEXT_LIMIT) return 'That message is too long.';
	return null;
}

function headerValue(value: string): string {
	if (/^[\t\x20-\x7E]*$/.test(value)) return value;
	return `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;
}

function headerMap(payload: unknown): Map<string, string> {
	const headers = new Map<string, string>();
	const list = asRecord(payload)?.headers;
	if (!Array.isArray(list)) return headers;
	for (const entry of list) {
		const record = asRecord(entry);
		const name = text(record?.name).toLowerCase();
		const value = text(record?.value);
		if (name && value && !headers.has(name)) headers.set(name, value);
	}
	return headers;
}

function findPart(payload: unknown, mime: string): unknown {
	const record = asRecord(payload);
	if (!record) return null;
	if (text(record.mimeType).toLowerCase() === mime && asRecord(record.body)?.data) return record;
	const parts = record.parts;
	if (!Array.isArray(parts)) return null;
	for (const part of parts) {
		const found = findPart(part, mime);
		if (found) return found;
	}
	return null;
}

function decodePart(part: unknown): string {
	const data = text(asRecord(asRecord(part)?.body)?.data);
	if (!data) return '';
	try {
		return decodeBase64Url(data);
	} catch {
		return '';
	}
}

function htmlText(value: string): string {
	return value
		.replace(/<\s*br\s*\/?\s*>/gi, '\n')
		.replace(/<\/\s*p\s*>/gi, '\n')
		.replace(/<[^>]+>/g, '')
		.replace(/&nbsp;/gi, ' ')
		.replace(/&amp;/gi, '&')
		.replace(/&lt;/gi, '<')
		.replace(/&gt;/gi, '>')
		.replace(/&quot;/gi, '"')
		.replace(/&#39;/gi, "'");
}

function cap(value: string): string {
	if (value.length <= TEXT_LIMIT) return value;
	return `${value.slice(0, TEXT_LIMIT)}\n[truncated]`;
}

function text(value: unknown): string {
	return typeof value === 'string' ? value.trim() : '';
}

function textOf(value: unknown): string {
	return typeof value === 'string' ? value.trim() : '';
}
