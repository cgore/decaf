// Gmail message text. The raw RFC 5322 body is what send and draft upload.
// Reading prefers the plain part and falls back to HTML reduced to text.

import { decodeBase64Url } from './google-auth';
import { asRecord, headerSafe, type MailFile, type MailMessage } from './service-account';

const TEXT_LIMIT = 100_000;
const LIST_LIMIT = 20;

export interface MailRead {
	id: string;
	threadId: string;
	messageId: string;
	replyTo: string;
	references: string[];
	from: string;
	to: string;
	cc: string;
	bcc: string;
	date: string;
	subject: string;
	snippet: string;
	text: string;
}

export function mailRaw(from: string, message: MailMessage, displayName = ''): string {
	const headers = [
		`From: ${fromHeader(displayName, from)}`,
		`To: ${message.to.join(', ')}`,
	];
	if (message.cc.length > 0) headers.push(`Cc: ${message.cc.join(', ')}`);
	if (message.bcc && message.bcc.length > 0) headers.push(`Bcc: ${message.bcc.join(', ')}`);
	if (message.replyTo) headers.push(`Reply-To: ${message.replyTo}`);
	if (message.inReplyTo) headers.push(`In-Reply-To: ${message.inReplyTo}`);
	if (message.references && message.references.length > 0) headers.push(`References: ${message.references.join(' ')}`);
	headers.push(`Subject: ${headerValue(message.subject)}`, 'MIME-Version: 1.0');
	const html = message.html ?? '';
	const inline = message.inline ?? [];
	const attachments = message.attachments ?? [];
	if (!html && inline.length === 0 && attachments.length === 0) {
		headers.push('Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: 8bit', '', message.text);
		return headers.join('\r\n');
	}
	const seed = `${message.subject}\n${message.text}\n${html}`;
	const alternative = multipart('alternative', [
		textPart('text/plain', message.text),
		textPart('text/html', html || `<pre>${escapeHtml(message.text)}</pre>`),
	], seed);
	const related = inline.length === 0 ? alternative : multipart('related', [
		alternative,
		...inline.map((file) => filePart(file, true)),
	], `${seed}\nrelated`);
	const mixed = attachments.length === 0 ? related : multipart('mixed', [
		related,
		...attachments.map((file) => filePart(file, false)),
	], `${seed}\nmixed`);
	return [...headers, mixed].join('\r\n');
}

export function mailPreview(message: MailMessage): string {
	const lines = [`To: ${message.to.join(', ')}`];
	if (message.cc.length > 0) lines.push(`Cc: ${message.cc.join(', ')}`);
	if (message.bcc && message.bcc.length > 0) lines.push(`Bcc: ${message.bcc.join(', ')}`);
	lines.push(`Subject: ${message.subject}`, '', message.text);
	const files = message.attachments ?? [];
	if (files.length > 0) {
		lines.push('', 'Attachments:');
		for (const file of files) lines.push(`- ${file.filename}`);
	}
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

export function parseMailMessage(body: unknown): MailRead | { error: string } {
	const record = asRecord(body);
	if (!record) return { error: 'Gmail returned an empty message.' };
	const id = text(record.id);
	if (!id) return { error: 'Gmail returned a message without an id.' };
	const headers = headerMap(record.payload);
	const plain = findPart(record.payload, 'text/plain');
	const html = findPart(record.payload, 'text/html');
	const decoded = plain ? decodePart(plain) : html ? htmlText(decodePart(html)) : '';
	const bodyText = cap(decoded.trim());
	const messageId = headers.get('message-id') ?? '';
	return {
		id,
		threadId: text(record.threadId),
		messageId,
		replyTo: headers.get('reply-to') ?? '',
		references: messageIdList(headers.get('references') ?? '', messageId),
		from: headers.get('from') ?? '',
		to: headers.get('to') ?? '',
		cc: headers.get('cc') ?? '',
		bcc: headers.get('bcc') ?? '',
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

function fromHeader(displayName: string, address: string): string {
	const name = displayName.trim();
	if (!name) return address;
	return `${headerValue(quoteName(name))} <${address}>`;
}

function quoteName(name: string): string {
	if (/^[\t\x20-\x7E]*$/.test(name) && !/["\\]/.test(name)) return `"${name}"`;
	return name;
}

function headerValue(value: string): string {
	if (/^[\t\x20-\x7E]*$/.test(value)) return value;
	return `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`;
}

function textPart(mime: string, body: string): string {
	return [`Content-Type: ${mime}; charset=utf-8`, 'Content-Transfer-Encoding: 8bit', '', body].join('\r\n');
}

function filePart(file: MailFile, inline: boolean): string {
	const filename = file.filename.replace(/[\r\n"]/g, '');
	const headers = [
		`Content-Type: ${file.mime || 'application/octet-stream'}; name="${filename}"`,
		'Content-Transfer-Encoding: base64',
		`Content-Disposition: ${inline ? 'inline' : 'attachment'}; filename="${filename}"`,
	];
	if (file.contentId) headers.push(`Content-ID: <${file.contentId.replace(/[<>]/g, '')}>`);
	return [...headers, '', wrapBase64(file.bytes)].join('\r\n');
}

function multipart(kind: string, parts: readonly string[], seed: string): string {
	const boundary = mimeBoundary(kind, seed, parts.join('\r\n'));
	const chunks = parts.map((part) => `--${boundary}\r\n${part}`);
	return [`Content-Type: multipart/${kind}; boundary="${boundary}"`, '', `${chunks.join('\r\n')}\r\n--${boundary}--`].join('\r\n');
}

function mimeBoundary(kind: string, seed: string, body: string): string {
	let hash = 2166136261;
	const text = `${kind}\n${seed}`;
	for (let i = 0; i < text.length; i += 1) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
	let boundary = `decaf${kind}${(hash >>> 0).toString(16)}`;
	if (body.includes(boundary)) boundary = `${boundary}x`;
	return boundary;
}

function wrapBase64(bytes: Uint8Array): string {
	const raw = Buffer.from(bytes).toString('base64');
	const lines: string[] = [];
	for (let i = 0; i < raw.length; i += 76) lines.push(raw.slice(i, i + 76));
	return lines.join('\r\n');
}

function escapeHtml(value: string): string {
	return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function messageIdList(value: string, own: string): string[] {
	const found = value.match(/<[^<>\s]+>/g) ?? [];
	const ids = found.length > 0 ? found : value.split(/\s+/).filter((item) => item.length > 0);
	const last = angleMessageId(own);
	if (last && ids[ids.length - 1] !== last) ids.push(last);
	return ids;
}

function angleMessageId(value: string): string {
	const trimmed = value.trim();
	if (!trimmed) return '';
	if (trimmed.startsWith('<') && trimmed.endsWith('>')) return trimmed;
	return `<${trimmed}>`;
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
