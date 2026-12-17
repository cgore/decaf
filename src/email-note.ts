// An email is one Markdown note. Frontmatter `decaf: email` holds the envelope.
// The body is the message. Editing the note does not send it.

import { frontmatterValue } from './chat-format';

export type EmailStatus = 'local' | 'draft' | 'sent';

export interface EmailReply {
	id: string;
	thread: string;
	messageId: string;
	references: string[];
	note: string | null;
}

export interface EmailForward {
	id: string;
	thread: string;
	messageId: string;
	note: string | null;
}

export type EmailAttachment =
	| { kind: 'vault'; link: string }
	| { kind: 'paths'; paths: Record<string, string> };

export interface EmailNote {
	account: string;
	to: string[];
	cc: string[];
	bcc: string[];
	subject: string;
	status: EmailStatus;
	draftId: string | null;
	drafted: string | null;
	sent: string | null;
	id: string | null;
	thread: string | null;
	messageId: string | null;
	replyTo: string | null;
	references: string[];
	reply: EmailReply | null;
	forward: EmailForward | null;
	attachments: Record<string, EmailAttachment>;
	body: string;
}

export interface ReplyParty {
	id: string;
	thread: string;
	messageId: string;
	references: string[];
	from: string;
	replyTo: string;
	to: string[];
	cc: string[];
	subject: string;
	text: string;
	note: string | null;
}

const EMAIL_KEYS = new Set([
	'decaf-email-account',
	'decaf-email-to',
	'decaf-email-cc',
	'decaf-email-bcc',
	'decaf-email-subject',
	'decaf-email-status',
	'decaf-email-draft-id',
	'decaf-email-drafted',
	'decaf-email-sent',
	'decaf-email-id',
	'decaf-email-thread',
	'decaf-email-message-id',
	'decaf-email-reply-to',
	'decaf-email-references',
	'decaf-email-reply',
	'decaf-email-forward',
	'decaf-email-attachments',
]);

export function isDecafEmailMarkdown(markdown: string): boolean {
	return frontmatterValue(markdown, 'decaf') === 'email';
}

export function emailStamp(now: Date): string {
	const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
	return `${date} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

export function emailFileBase(subject: string, now: Date): string {
	const cleaned = subject.trim().replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim();
	if (cleaned) return cleaned.slice(0, 120);
	const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
	return `Decaf Email ${date} ${pad(now.getHours())}${pad(now.getMinutes())}`;
}

export function emailNoteLink(path: string): string {
	const cleaned = path.replace(/\\/g, '/').replace(/\.md$/i, '');
	return `[[${cleaned}]]`;
}

export function emptyEmailNote(account: string): EmailNote {
	return {
		account,
		to: [],
		cc: [],
		bcc: [],
		subject: '',
		status: 'local',
		draftId: null,
		drafted: null,
		sent: null,
		id: null,
		thread: null,
		messageId: null,
		replyTo: null,
		references: [],
		reply: null,
		forward: null,
		attachments: {},
		body: '\n',
	};
}

export function newEmailDocument(account: string): string {
	return renderEmailDocument(emptyEmailNote(account));
}

export function renderEmailDocument(note: EmailNote): string {
	const body = note.body.startsWith('\n') ? note.body : `\n${note.body}`;
	return writeEmailDocument(`---\ndecaf: email\n---${body}`, note);
}

export function linkTarget(link: string): string {
	let text = link.trim();
	if (text.startsWith('[[') && text.endsWith(']]')) text = text.slice(2, -2);
	const pipe = text.indexOf('|');
	if (pipe >= 0) text = text.slice(0, pipe);
	const hash = text.indexOf('#');
	if (hash >= 0) text = text.slice(0, hash);
	return text.trim();
}

export function readEmailNote(markdown: string): { note: EmailNote } | { error: string } {
	const source = markdown.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
	const match = /^---\n([\s\S]*?)\n---/.exec(source);
	if (!match || match.index !== 0 || match[1] === undefined) return { error: 'That note is not an email.' };
	const parsed = parseMap(match[1].split('\n'), 0, 0);
	if ('error' in parsed) return parsed;
	const fields = parsed.map;
	if (scalarOf(fields.decaf) !== 'email') return { error: 'That note is not an email.' };
	const status = scalarOf(fields['decaf-email-status']) ?? 'local';
	if (status !== 'local' && status !== 'draft' && status !== 'sent') return { error: 'That email status is not local, draft, or sent.' };
	const to = stringList(fields['decaf-email-to'], 'decaf-email-to');
	if ('error' in to) return to;
	const cc = stringList(fields['decaf-email-cc'], 'decaf-email-cc');
	if ('error' in cc) return cc;
	const bcc = stringList(fields['decaf-email-bcc'], 'decaf-email-bcc');
	if ('error' in bcc) return bcc;
	const references = stringList(fields['decaf-email-references'], 'decaf-email-references');
	if ('error' in references) return references;
	const reply = readPointer(fields['decaf-email-reply'], 'decaf-email-reply', true);
	if ('error' in reply) return reply;
	const forward = readPointer(fields['decaf-email-forward'], 'decaf-email-forward', false);
	if ('error' in forward) return forward;
	const attachments = readAttachments(fields['decaf-email-attachments']);
	if ('error' in attachments) return attachments;
	const subject = scalarOf(fields['decaf-email-subject']) ?? '';
	if (/[\r\n]/.test(subject)) return { error: 'The subject stays on one line.' };
	return {
		note: {
			account: scalarOf(fields['decaf-email-account']) ?? '',
			to,
			cc,
			bcc,
			subject,
			status,
			draftId: scalarOf(fields['decaf-email-draft-id']),
			drafted: scalarOf(fields['decaf-email-drafted']),
			sent: scalarOf(fields['decaf-email-sent']),
			id: scalarOf(fields['decaf-email-id']),
			thread: scalarOf(fields['decaf-email-thread']),
			messageId: scalarOf(fields['decaf-email-message-id']),
			replyTo: scalarOf(fields['decaf-email-reply-to']),
			references,
			reply: reply.pointer,
			forward: forward.pointer,
			attachments: attachments.attachments,
			body: source.slice(match[0].length).replace(/^\n/, ''),
		},
	};
}

export function writeEmailDocument(markdown: string, note: EmailNote): string {
	const source = markdown.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
	const newline = markdown.includes('\r\n') ? '\r\n' : '\n';
	const match = /^---\n([\s\S]*?)\n---/.exec(source);
	const kept = stripEmailKeys(match && match.index === 0 ? match[1] ?? '' : '');
	const written = emailFieldLines(note);
	const insertAt = kept.findIndex((line) => /^decaf\s*:/.test(line));
	if (insertAt >= 0) kept.splice(insertAt, 1, 'decaf: email', ...written);
	else kept.unshift('decaf: email', ...written);
	const front = kept.join('\n').replace(/\n{3,}/g, '\n\n').replace(/^\n|\n$/g, '');
	const rest = match && match.index === 0 ? source.slice(match[0].length) : `\n${source}`;
	const next = `---\n${front}\n---${rest.startsWith('\n') ? rest : `\n${rest}`}`;
	return newline === '\r\n' ? next.replace(/\n/g, '\r\n') : next;
}

export function attachmentNameProblem(name: string): string | null {
	const trimmed = name.trim();
	if (!trimmed || trimmed === '.' || trimmed === '..') return 'That file name is empty.';
	if (/[\r\n]/.test(trimmed) || trimmed.includes('/') || trimmed.includes('\\')) return 'That file name needs a name without a slash or a line break.';
	return null;
}

export function nextAttachmentName(filename: string, taken: readonly string[]): string {
	const base = filename.trim().split(/[\\/]/).pop() || 'file';
	const clean = base.replace(/[\r\n]/g, '').trim() || 'file';
	if (!taken.includes(clean) && !attachmentNameProblem(clean)) return clean;
	const dot = clean.lastIndexOf('.');
	const stem = dot > 0 ? clean.slice(0, dot) : clean;
	const ext = dot > 0 ? clean.slice(dot) : '';
	for (let n = 2; n < 1000; n += 1) {
		const candidate = `${stem} ${n}${ext}`;
		if (!taken.includes(candidate)) return candidate;
	}
	return `${stem} ${taken.length + 1}${ext}`;
}

export function localPathProblem(value: string): string | null {
	const trimmed = value.trim();
	if (!trimmed) return 'That path is empty.';
	if (/[\r\n\0]/.test(trimmed)) return 'That path cannot contain a new line.';
	const windows = /^[A-Za-z]:[\\/]/.test(trimmed) || trimmed.startsWith('\\\\');
	if (!windows && !trimmed.startsWith('/')) return 'That path must be a full path on this computer.';
	return null;
}

export function putAttachment(note: EmailNote, filename: string, attachment: EmailAttachment, machine: string): { note: EmailNote } | { error: string } {
	const problem = attachmentNameProblem(filename);
	if (problem) return { error: problem };
	const attachments = { ...note.attachments };
	const existing = attachments[filename];
	if (!existing) {
		attachments[filename] = attachment;
		return { note: { ...note, attachments } };
	}
	if (existing.kind === 'vault' || attachment.kind === 'vault') return { error: `${filename} is already attached.` };
	const path = attachment.paths[machine] ?? '';
	if (!path) return { error: 'That path is empty.' };
	attachments[filename] = { kind: 'paths', paths: { ...existing.paths, [machine]: path } };
	return { note: { ...note, attachments } };
}

export function splitAddresses(value: string): string[] {
	const items: string[] = [];
	let current = '';
	let quote = '';
	let angle = false;
	for (const ch of value) {
		if (quote) {
			current += ch;
			if (ch === quote) quote = '';
			continue;
		}
		if (ch === '"' || ch === "'") {
			quote = ch;
			current += ch;
			continue;
		}
		if (ch === '<') angle = true;
		if (ch === '>') angle = false;
		if (ch === ',' && !angle) {
			const item = current.trim();
			if (item) items.push(item);
			current = '';
			continue;
		}
		current += ch;
	}
	const last = current.trim();
	if (last) items.push(last);
	return items;
}

export function addressEmail(value: string): string {
	const match = /<([^<>\s]+@[^<>\s]+)>/.exec(value) ?? /([^\s<>]+@[^\s<>]+)/.exec(value);
	return match?.[1]?.trim().toLowerCase() ?? '';
}

export function emailListTo(value: unknown): string {
	return emailAddressItems(value).map(emailRecipientLabel).filter((item) => item.length > 0).join(', ');
}

export function emailStatusLabel(status: EmailStatus): string {
	if (status === 'draft') return 'Draft';
	if (status === 'sent') return 'Sent';
	return 'Local';
}

function emailAddressItems(value: unknown): string[] {
	if (typeof value === 'string') return splitAddresses(value);
	if (!Array.isArray(value)) return [];
	return value.flatMap((item) => typeof item === 'string' ? splitAddresses(item) : []);
}

function emailRecipientLabel(value: string): string {
	const trimmed = value.trim();
	const named = /^(.*)<[^<>]*>$/.exec(trimmed);
	if (named) {
		const name = unquoteLabel((named[1] ?? '').trim());
		if (name) return name;
	}
	const email = addressEmail(trimmed);
	if (email) return email;
	return unquoteLabel(trimmed);
}

function unquoteLabel(value: string): string {
	if (value.length >= 2 && ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))) {
		return value.slice(1, -1).trim();
	}
	return value;
}

export function angleId(value: string): string {
	const trimmed = value.trim();
	if (!trimmed) return '';
	if (trimmed.startsWith('<') && trimmed.endsWith('>')) return trimmed;
	return `<${trimmed}>`;
}

export function prefixedSubject(subject: string, prefix: 'Re' | 'Fwd'): string {
	const trimmed = subject.trim();
	if (new RegExp(`^${prefix}:`, 'i').test(trimmed)) return trimmed;
	return trimmed ? `${prefix}: ${trimmed}` : `${prefix}:`;
}

export function quotedBody(text: string): string {
	const lines = text.replace(/\r\n/g, '\n').trim().split('\n');
	if (lines.length === 1 && lines[0] === '') return '\n';
	return `\n\n${lines.map((line) => (line.length > 0 ? `> ${line}` : '>')).join('\n')}\n`;
}

export function replyRecipients(
	party: Pick<ReplyParty, 'from' | 'replyTo' | 'to' | 'cc'>,
	all: boolean,
	mailbox: string,
): { to: string[]; cc: string[] } {
	const self = addressEmail(mailbox);
	const fromEmail = addressEmail(party.from);
	const mine = self.length > 0 && fromEmail === self;
	if (mine) {
		const to = dropSelf(party.to, self, new Set());
		return { to, cc: all ? dropSelf(party.cc, self, new Set(to.map(addressEmail))) : [] };
	}
	const primaryList = splitAddresses(party.replyTo).filter((item) => addressEmail(item));
	const primary = primaryList[0] ?? party.from.trim();
	const primaryEmail = addressEmail(primary);
	const to = primaryEmail ? [primary] : [];
	if (!all) return { to, cc: [] };
	const skip = new Set(primaryEmail ? [primaryEmail] : []);
	return { to, cc: dropSelf([...primaryList.slice(1), ...party.to, ...party.cc], self, skip) };
}

export function replyEmail(
	party: ReplyParty,
	mode: 'reply' | 'reply-all' | 'forward',
	accountField: string,
	mailbox: string,
	attachments: Record<string, EmailAttachment>,
): EmailNote {
	const recipients = mode === 'forward' ? { to: [], cc: [] } : replyRecipients(party, mode === 'reply-all', mailbox);
	const pointer = {
		id: party.id,
		thread: party.thread,
		messageId: angleId(party.messageId),
		note: party.note,
	};
	const note = emptyEmailNote(accountField);
	note.to = recipients.to;
	note.cc = recipients.cc;
	note.subject = prefixedSubject(party.subject, mode === 'forward' ? 'Fwd' : 'Re');
	note.body = quotedBody(party.text);
	if (mode === 'forward') {
		note.forward = pointer;
		note.attachments = { ...attachments };
		return note;
	}
	note.reply = { ...pointer, references: chainReferences(party.references, party.messageId) };
	return note;
}

export function sentReferences(note: EmailNote, rfcMessageId: string): string[] {
	const prior = (note.reply?.references ?? []).map((item) => angleId(item)).filter((item) => item.length > 0);
	const own = angleId(rfcMessageId);
	if (!own) return prior;
	if (prior[prior.length - 1] === own) return prior;
	return [...prior, own];
}

export function markEmailDraft(note: EmailNote, draftId: string, when: string): EmailNote {
	return { ...note, status: 'draft', draftId, drafted: when };
}

export function markEmailSent(note: EmailNote, sent: { id: string; thread: string; messageId: string; when: string }): EmailNote {
	return {
		...note,
		status: 'sent',
		draftId: null,
		sent: sent.when,
		id: sent.id || note.id,
		thread: sent.thread || note.thread,
		messageId: angleId(sent.messageId) || note.messageId,
		references: sentReferences(note, sent.messageId),
	};
}

function chainReferences(existing: readonly string[], messageId: string): string[] {
	const chain = existing.map((item) => angleId(item)).filter((item) => item.length > 0);
	const own = angleId(messageId);
	if (own && chain[chain.length - 1] !== own) chain.push(own);
	return chain;
}

function dropSelf(items: readonly string[], self: string, skip: Set<string>): string[] {
	const seen = new Set<string>();
	const kept: string[] = [];
	for (const item of items) {
		const email = addressEmail(item);
		if (!email || email === self || skip.has(email) || seen.has(email)) continue;
		seen.add(email);
		kept.push(item.trim());
	}
	return kept;
}

function emailFieldLines(note: EmailNote): string[] {
	const lines = [
		`decaf-email-account: ${quote(note.account)}`,
		...listLines('decaf-email-to', note.to),
		...listLines('decaf-email-cc', note.cc),
		...listLines('decaf-email-bcc', note.bcc),
		`decaf-email-subject: ${quote(note.subject)}`,
		`decaf-email-status: ${note.status}`,
	];
	if (note.draftId) lines.push(`decaf-email-draft-id: ${quote(note.draftId)}`);
	if (note.drafted) lines.push(`decaf-email-drafted: ${quote(note.drafted)}`);
	if (note.sent) lines.push(`decaf-email-sent: ${quote(note.sent)}`);
	if (note.id) lines.push(`decaf-email-id: ${quote(note.id)}`);
	if (note.thread) lines.push(`decaf-email-thread: ${quote(note.thread)}`);
	if (note.messageId) lines.push(`decaf-email-message-id: ${quote(note.messageId)}`);
	if (note.replyTo) lines.push(`decaf-email-reply-to: ${quote(note.replyTo)}`);
	if (note.references.length > 0) lines.push(...listLines('decaf-email-references', note.references));
	lines.push(...pointerLines('decaf-email-reply', note.reply));
	lines.push(...pointerLines('decaf-email-forward', note.forward));
	lines.push(...attachmentLines(note.attachments));
	return lines;
}

function listLines(key: string, values: readonly string[]): string[] {
	if (values.length === 0) return [`${key}: []`];
	return [`${key}:`, ...values.map((item) => `  - ${quote(item)}`)];
}

function pointerLines(key: string, pointer: EmailReply | EmailForward | null): string[] {
	if (!pointer) return [];
	const lines = [
		`${key}:`,
		`  id: ${quote(pointer.id)}`,
		`  thread: ${quote(pointer.thread)}`,
		`  message-id: ${quote(pointer.messageId)}`,
	];
	if ('references' in pointer) {
		if (pointer.references.length === 0) lines.push('  references: []');
		else lines.push('  references:', ...pointer.references.map((item) => `    - ${quote(item)}`));
	}
	if (pointer.note) lines.push(`  note: ${quote(pointer.note)}`);
	return lines;
}

function attachmentLines(attachments: Record<string, EmailAttachment>): string[] {
	const names = Object.keys(attachments);
	if (names.length === 0) return [];
	const lines = ['decaf-email-attachments:'];
	for (const name of names) {
		const value = attachments[name];
		if (!value) continue;
		if (value.kind === 'vault') {
			lines.push(`  ${quote(name)}: ${quote(value.link)}`);
			continue;
		}
		lines.push(`  ${quote(name)}:`);
		for (const machine of Object.keys(value.paths)) lines.push(`    ${quote(machine)}: ${quote(value.paths[machine] ?? '')}`);
	}
	return lines;
}

function stripEmailKeys(body: string): string[] {
	const lines = body.split('\n');
	const kept: string[] = [];
	let index = 0;
	while (index < lines.length) {
		const line = lines[index] ?? '';
		const indent = leading(line);
		const field = indent === 0 ? splitKey(line.trim()) : null;
		if (field && EMAIL_KEYS.has(field.key)) {
			index += 1;
			while (index < lines.length && (lines[index] ?? '').trim() !== '' && leading(lines[index] ?? '') > 0) index += 1;
			continue;
		}
		kept.push(line);
		index += 1;
	}
	return kept;
}

type Yaml = string | Yaml[] | { [key: string]: Yaml };

function parseMap(lines: readonly string[], index: number, indent: number): { map: Record<string, Yaml>; index: number } | { error: string } {
	const map: Record<string, Yaml> = {};
	let cursor = index;
	while (cursor < lines.length) {
		cursor = skipBlank(lines, cursor);
		if (cursor >= lines.length) break;
		const line = lines[cursor] ?? '';
		if (leading(line) < indent) break;
		if (leading(line) > indent) return { error: 'That email note could not be read.' };
		const content = line.slice(indent);
		if (content.startsWith('- ')) return { error: 'That email note could not be read.' };
		const field = splitKey(content.trim());
		if (!field) return { error: 'That email note could not be read.' };
		if (field.value) {
			const inline = inlineValue(field.value);
			if ('error' in inline) return inline;
			map[field.key] = inline.value;
			cursor += 1;
			continue;
		}
		const nested = parseChildren(lines, cursor + 1, indent);
		if ('error' in nested) return nested;
		map[field.key] = nested.value;
		cursor = nested.index;
	}
	return { map, index: cursor };
}

function parseChildren(lines: readonly string[], index: number, parentIndent: number): { value: Yaml; index: number } | { error: string } {
	const cursor = skipBlank(lines, index);
	if (cursor >= lines.length) return { value: '', index: cursor };
	const indent = leading(lines[cursor] ?? '');
	if (indent <= parentIndent) return { value: '', index: cursor };
	const content = (lines[cursor] ?? '').slice(indent);
	if (content.startsWith('- ')) return parseList(lines, cursor, indent);
	const parsed = parseMap(lines, cursor, indent);
	if ('error' in parsed) return parsed;
	return { value: parsed.map, index: parsed.index };
}

function parseList(lines: readonly string[], index: number, indent: number): { value: Yaml; index: number } | { error: string } {
	const items: Yaml[] = [];
	let cursor = index;
	while (cursor < lines.length) {
		cursor = skipBlank(lines, cursor);
		if (cursor >= lines.length) break;
		const line = lines[cursor] ?? '';
		if (leading(line) !== indent) break;
		const content = line.slice(indent);
		if (!content.startsWith('- ')) break;
		const raw = content.slice(2).trim();
		if (!raw) return { error: 'That email note could not be read.' };
		const inline = inlineValue(raw);
		if ('error' in inline) return inline;
		items.push(inline.value);
		cursor += 1;
	}
	return { value: items, index: cursor };
}

function inlineValue(raw: string): { value: Yaml } | { error: string } {
	if (raw === '[]') return { value: [] };
	if (raw === '{}') return { value: {} };
	const value = unquote(raw);
	if (value === null) return { error: 'That email note could not be read.' };
	return { value };
}

function stringList(value: Yaml | undefined, key: string): string[] | { error: string } {
	if (value === undefined || value === '') return [];
	if (!Array.isArray(value)) return { error: `${key} could not be read.` };
	const items: string[] = [];
	for (const item of value) {
		if (typeof item !== 'string') return { error: `${key} could not be read.` };
		items.push(item);
	}
	return items;
}

function readAttachments(value: Yaml | undefined): { attachments: Record<string, EmailAttachment> } | { error: string } {
	if (value === undefined || value === '') return { attachments: {} };
	if (!value || typeof value !== 'object' || Array.isArray(value)) return { error: 'decaf-email-attachments could not be read.' };
	const attachments: Record<string, EmailAttachment> = {};
	for (const [name, entry] of Object.entries(value)) {
		const problem = attachmentNameProblem(name);
		if (problem) return { error: problem };
		if (typeof entry === 'string') {
			if (!entry.trim()) return { error: 'decaf-email-attachments could not be read.' };
			attachments[name] = { kind: 'vault', link: entry };
			continue;
		}
		if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return { error: 'decaf-email-attachments could not be read.' };
		const paths: Record<string, string> = {};
		for (const [machine, path] of Object.entries(entry)) {
			if (typeof path !== 'string' || !machine.trim()) return { error: 'decaf-email-attachments could not be read.' };
			paths[machine] = path;
		}
		attachments[name] = { kind: 'paths', paths };
	}
	return { attachments };
}

function readPointer(value: Yaml | undefined, key: string, reply: true): { pointer: EmailReply | null } | { error: string };
function readPointer(value: Yaml | undefined, key: string, reply: false): { pointer: EmailForward | null } | { error: string };
function readPointer(value: Yaml | undefined, key: string, reply: boolean): { pointer: EmailReply | EmailForward | null } | { error: string } {
	if (value === undefined || value === '') return { pointer: null };
	if (!value || typeof value !== 'object' || Array.isArray(value)) return { error: `${key} could not be read.` };
	const id = scalarOf(value.id) ?? '';
	const thread = scalarOf(value.thread) ?? '';
	const messageId = scalarOf(value['message-id']) ?? '';
	if (!id || !thread || !messageId) return { error: `${key} could not be read.` };
	const note = scalarOf(value.note);
	if (!reply) return { pointer: { id, thread, messageId, note } };
	const references = stringList(value.references, key);
	if ('error' in references) return references;
	return { pointer: { id, thread, messageId, references, note } };
}

function scalarOf(value: Yaml | undefined): string | null {
	if (typeof value !== 'string') return null;
	const trimmed = value.trim();
	return trimmed ? trimmed : null;
}

function splitKey(text: string): { key: string; value: string } | null {
	let quoted = '';
	for (let i = 0; i < text.length; i += 1) {
		const ch = text[i] ?? '';
		if (quoted) {
			if (ch === quoted && text[i - 1] !== '\\') quoted = '';
			continue;
		}
		if (ch === '"' || ch === "'") {
			quoted = ch;
			continue;
		}
		if (ch === ':') {
			const key = unquote(text.slice(0, i).trim());
			if (!key) return null;
			return { key, value: text.slice(i + 1).trim() };
		}
	}
	return null;
}

function unquote(raw: string): string | null {
	if (raw.startsWith('"') && raw.endsWith('"') && raw.length >= 2) {
		try {
			const parsed = JSON.parse(raw) as unknown;
			return typeof parsed === 'string' ? parsed : null;
		} catch {
			return null;
		}
	}
	if (raw.startsWith("'") && raw.endsWith("'") && raw.length >= 2) return raw.slice(1, -1).replace(/''/g, "'");
	if (raw === '|' || raw === '>' || raw.startsWith('|') || raw.startsWith('>')) return null;
	return raw;
}

function quote(value: string): string {
	if (/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(value)) return value;
	return JSON.stringify(value);
}

function leading(line: string): number {
	return /^ */.exec(line)?.[0].length ?? 0;
}

function skipBlank(lines: readonly string[], index: number): number {
	let cursor = index;
	while (cursor < lines.length && (lines[cursor] ?? '').trim() === '') cursor += 1;
	return cursor;
}

function pad(value: number): string {
	return String(value).padStart(2, '0');
}
