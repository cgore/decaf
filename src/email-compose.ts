// Turns an email note into the message that save and send upload.
// The signature stays on the mailbox. The note keeps the Markdown.

import { renderEmailBody } from './email-body';
import { addressEmail, angleId, type EmailNote } from './email-note';
import { headerSafe, type MailFile, type MailMessage } from './service-account';

export const EMAIL_FILE_MAX = 10 * 1024 * 1024;
export const EMAIL_MESSAGE_MAX = 25 * 1024 * 1024;
const TEXT_LIMIT = 100_000;

const FILE_TYPES: Record<string, string> = {
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	gif: 'image/gif',
	webp: 'image/webp',
	pdf: 'application/pdf',
	txt: 'text/plain',
	md: 'text/markdown',
	csv: 'text/csv',
	json: 'application/json',
	html: 'text/html',
	zip: 'application/zip',
};

export interface EmailFileBytes {
	filename: string;
	path: string;
	bytes: Uint8Array;
	contentId?: string;
	mime?: string;
}

export function fileMime(filename: string): string {
	const extension = filename.split('.').pop()?.toLowerCase() ?? '';
	return FILE_TYPES[extension] ?? 'application/octet-stream';
}

export function emailPreview(note: EmailNote, plain: string, signature: string, files: readonly { name: string; path: string }[]): string {
	const lines = [
		`To: ${note.to.join(', ')}`,
		`Cc: ${note.cc.join(', ')}`,
		`Bcc: ${note.bcc.join(', ')}`,
		`Subject: ${note.subject}`,
		'',
		withSignature(plain, signature).text.trimEnd(),
	];
	if (files.length > 0) {
		lines.push('', 'Attachments:');
		for (const file of files) lines.push(`- ${file.name}  ${file.path}`);
	}
	return lines.join('\n');
}

export function outgoingMail(note: EmailNote, from: string, displayName: string, signature: string, files: readonly EmailFileBytes[], sending: boolean): { message: MailMessage; preview: string } | { error: string } {
	if (!headerSafe(from) || !from.includes('@')) return { error: 'That mailbox has no address yet.' };
	const people = addressProblem(note);
	if (people) return { error: people };
	if (sending && note.to.length === 0 && note.cc.length === 0 && note.bcc.length === 0) return { error: 'Add a recipient in To, Cc, or Bcc.' };
	if (/[\r\n]/.test(note.subject)) return { error: 'The subject stays on one line.' };
	if (note.replyTo && (!headerSafe(note.replyTo) || !note.replyTo.includes('@'))) return { error: 'Reply-To stays on one line and needs an address.' };
	const rendered = renderEmailBody(note.body);
	const signed = withSignature(rendered.text, signature);
	const html = withSignatureHtml(rendered.html, signature);
	if (signed.text.length > TEXT_LIMIT || html.length > TEXT_LIMIT) return { error: 'That message is too long.' };
	const inline: MailFile[] = [];
	const attachments: MailFile[] = [];
	let bytes = 0;
	for (const file of files) {
		if (file.bytes.byteLength > EMAIL_FILE_MAX) return { error: `${file.filename} is over 10 MB.` };
		bytes += file.bytes.byteLength;
		const mime = file.mime || fileMime(file.filename);
		if (file.contentId) inline.push({ filename: file.filename, mime, bytes: file.bytes, contentId: file.contentId });
		else attachments.push({ filename: file.filename, mime, bytes: file.bytes });
	}
	if (encodedSize(signed.text, html, bytes) > EMAIL_MESSAGE_MAX) return { error: 'That message is over 25 MB.' };
	const message: MailMessage = {
		to: note.to,
		cc: note.cc,
		bcc: note.bcc,
		subject: note.subject,
		text: signed.text,
		html,
		inline,
		attachments,
	};
	if (note.replyTo) message.replyTo = note.replyTo.trim();
	if (note.reply) {
		message.inReplyTo = angleId(note.reply.messageId);
		message.references = note.reply.references;
		if (note.reply.thread) message.threadId = note.reply.thread;
	}
	if (note.draftId) message.draftId = note.draftId;
	return {
		message,
		preview: emailPreview(note, rendered.text, signature, files.filter((file) => !file.contentId).map((file) => ({ name: file.filename, path: file.path }))),
	};
}

export function addressProblem(note: Pick<EmailNote, 'to' | 'cc' | 'bcc'>): string | null {
	for (const item of [...note.to, ...note.cc, ...note.bcc]) {
		if (!headerSafe(item) || !addressEmail(item)) return `"${item}" is not an email address.`;
	}
	return null;
}

function withSignature(text: string, signature: string): { text: string } {
	const sig = signature.trim();
	if (!sig) return { text };
	return { text: `${text.replace(/\s+$/, '')}\n\n-- \n${sig}\n` };
}

function withSignatureHtml(html: string, signature: string): string {
	const sig = signature.trim();
	if (!sig) return html;
	const body = sig.split('\n').map((line) => line.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')).join('<br>\n');
	return `${html}\n<p>-- <br>\n${body}</p>`;
}

function encodedSize(text: string, html: string, fileBytes: number): number {
	return text.length + html.length + Math.ceil(fileBytes * 4 / 3) + 8192;
}
