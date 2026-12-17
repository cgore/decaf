import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	emailFileBase,
	emailListTo,
	emailStatusLabel,
	markEmailDraft,
	markEmailSent,
	newEmailDocument,
	nextAttachmentName,
	putAttachment,
	readEmailNote,
	renderEmailDocument,
	replyEmail,
	replyRecipients,
	writeEmailDocument,
	type EmailNote,
} from './email-note';

const sample = `---
decaf: email
decaf-email-account: "cmgore@gmail.com"
decaf-email-to:
  - "Ada Lovelace <ada@example.com>"
decaf-email-cc: []
decaf-email-bcc: []
decaf-email-subject: "Hello"
decaf-email-status: local
decaf-email-attachments:
  "brief.pdf": "[[Notes/Q4 brief.pdf]]"
  "numbers.xlsx":
    Habakkuk: "D:\\\\Files\\\\numbers.xlsx"
    name: "C:\\\\Work\\\\numbers.xlsx"
---

Hello
`;

test('an email note keeps a vault file and a path for a computer named name', () => {
	const parsed = readEmailNote(sample);
	assert.equal('error' in parsed, false);
	if ('error' in parsed) return;
	assert.equal(parsed.note.account, 'cmgore@gmail.com');
	assert.deepEqual(parsed.note.to, ['Ada Lovelace <ada@example.com>']);
	assert.equal(parsed.note.status, 'local');
	assert.deepEqual(parsed.note.attachments['brief.pdf'], { kind: 'vault', link: '[[Notes/Q4 brief.pdf]]' });
	assert.deepEqual(parsed.note.attachments['numbers.xlsx'], {
		kind: 'paths',
		paths: { Habakkuk: 'D:\\Files\\numbers.xlsx', name: 'C:\\Work\\numbers.xlsx' },
	});
	assert.equal('name' in parsed.note.attachments, false);
	const again = readEmailNote(writeEmailDocument(sample, parsed.note));
	assert.equal('error' in again, false);
	if ('error' in again) return;
	assert.deepEqual(again.note.attachments, parsed.note.attachments);
	assert.equal(again.note.body.trim(), 'Hello');
});

test('a sent note records the time, the ids, and drops the draft id', () => {
	const parsed = readEmailNote(sample);
	assert.equal('error' in parsed, false);
	if ('error' in parsed) return;
	const drafted = markEmailDraft(parsed.note, 'r123', '2026-12-16 21:40');
	const sent = markEmailSent({
		...drafted,
		reply: {
			id: '18f3abc',
			thread: '18f3aaa',
			messageId: '<abc@mail.gmail.com>',
			references: ['<older@mail.gmail.com>', '<abc@mail.gmail.com>'],
			note: null,
		},
	}, { id: '18f3fff', thread: '18f3aaa', messageId: '<new@mail.gmail.com>', when: '2026-12-16 21:55' });
	const text = writeEmailDocument(sample, sent);
	assert.equal(text.includes('decaf-email-draft-id'), false);
	assert.match(text, /decaf-email-status: sent/);
	assert.match(text, /2026-12-16 21:55/);
	assert.match(text, /<new@mail.gmail.com>/);
	const stored = readEmailNote(text);
	assert.equal('error' in stored, false);
	if ('error' in stored) return;
	assert.deepEqual(stored.note.references, ['<older@mail.gmail.com>', '<abc@mail.gmail.com>', '<new@mail.gmail.com>']);
	assert.equal(stored.note.draftId, null);
});

test('reply addresses the other person, and a message from this mailbox keeps its recipients', () => {
	const other = replyRecipients({
		from: 'Ada Lovelace <ada@example.com>',
		replyTo: 'Ada <reply@example.com>',
		to: ['Chris Gore <cmgore@gmail.com>', 'Bea <bea@example.com>'],
		cc: ['Grace <grace@example.com>'],
	}, false, 'cmgore@gmail.com');
	assert.deepEqual(other.to, ['Ada <reply@example.com>']);
	assert.deepEqual(other.cc, []);
	const all = replyRecipients({
		from: 'Ada Lovelace <ada@example.com>',
		replyTo: '',
		to: ['Chris Gore <cmgore@gmail.com>', 'Bea <bea@example.com>'],
		cc: ['Grace <grace@example.com>'],
	}, true, 'cmgore@gmail.com');
	assert.deepEqual(all.to, ['Ada Lovelace <ada@example.com>']);
	assert.deepEqual(all.cc, ['Bea <bea@example.com>', 'Grace <grace@example.com>']);
	const mine = replyRecipients({
		from: 'Chris Gore <cmgore@gmail.com>',
		replyTo: '',
		to: ['Ada Lovelace <ada@example.com>'],
		cc: ['Bea <bea@example.com>', 'Chris Gore <cmgore@gmail.com>'],
	}, true, 'cmgore@gmail.com');
	assert.deepEqual(mine.to, ['Ada Lovelace <ada@example.com>']);
	assert.deepEqual(mine.cc, ['Bea <bea@example.com>']);
});

test('a reply note quotes the message and keeps Re: when it is already there', () => {
	const note = replyEmail({
		id: '18f3abc',
		thread: '18f3aaa',
		messageId: 'abc@mail.gmail.com',
		references: ['<older@mail.gmail.com>'],
		from: 'Ada <ada@example.com>',
		replyTo: '',
		to: ['Chris <cmgore@gmail.com>'],
		cc: [],
		subject: 'RE: Hello',
		text: 'Line one\n\nLine two',
		note: null,
	}, 'reply', 'cmgore@gmail.com', 'cmgore@gmail.com', {});
	assert.equal(note.subject, 'RE: Hello');
	assert.equal(note.status, 'local');
	assert.equal(note.reply?.note, null);
	assert.deepEqual(note.reply?.references, ['<older@mail.gmail.com>', '<abc@mail.gmail.com>']);
	assert.match(note.body, /> Line one/);
	assert.match(note.body, /> Line two/);
	const text = renderEmailDocument(note);
	assert.match(text, /decaf: email/);
	assert.equal(emailFileBase('', new Date(2026, 11, 16, 21, 40)), 'Decaf Email 2026-12-16 2140');
	assert.equal(emailFileBase('Hello: there', new Date()), 'Hello there');
	assert.equal(nextAttachmentName('Q4 brief.pdf', ['Q4 brief.pdf']), 'Q4 brief 2.pdf');
});

test('adding a path for this computer keeps the email file name', () => {
	const parsed = readEmailNote(sample);
	assert.equal('error' in parsed, false);
	if ('error' in parsed) return;
	const added = putAttachment(parsed.note, 'numbers.xlsx', { kind: 'paths', paths: { name: 'C:\\Other\\numbers.xlsx' } }, 'name');
	assert.equal('error' in added, false);
	if ('error' in added) return;
	const paths = added.note.attachments['numbers.xlsx'];
	assert.equal(paths?.kind, 'paths');
	if (paths?.kind !== 'paths') return;
	assert.equal(paths.paths.Habakkuk, 'D:\\Files\\numbers.xlsx');
	assert.equal(paths.paths.name, 'C:\\Other\\numbers.xlsx');
	const blocked = putAttachment(parsed.note, 'brief.pdf', { kind: 'paths', paths: { name: 'C:\\x.pdf' } }, 'name');
	assert.equal('error' in blocked, true);
});

test('a forward copies attachments and starts a new note', () => {
	const parsed = readEmailNote(sample);
	assert.equal('error' in parsed, false);
	if ('error' in parsed) return;
	const source: EmailNote = { ...parsed.note, id: '18f3abc', thread: '18f3aaa', messageId: '<abc@mail.gmail.com>', status: 'sent' };
	const note = replyEmail({
		id: source.id ?? '',
		thread: source.thread ?? '',
		messageId: source.messageId ?? '',
		references: [],
		from: 'cmgore@gmail.com',
		replyTo: '',
		to: source.to,
		cc: [],
		subject: source.subject,
		text: 'Hello',
		note: '[[Mail/Hello]]',
	}, 'forward', source.account, 'cmgore@gmail.com', source.attachments);
	assert.equal(note.subject, 'Fwd: Hello');
	assert.deepEqual(note.to, []);
	assert.equal(note.forward?.note, '[[Mail/Hello]]');
	assert.equal(note.reply, null);
	assert.deepEqual(note.attachments, source.attachments);
	const crlf = writeEmailDocument(sample.replace(/\n/g, '\r\n'), parsed.note);
	assert.equal(crlf.includes('\r\n'), true);
	assert.equal(newEmailDocument('ada@example.com').startsWith('---\n'), true);
});

test('a list row names the recipients and the status', () => {
	assert.equal(emailListTo(['Ada Lovelace <ada@example.com>', 'bob@example.com']), 'Ada Lovelace, bob@example.com');
	assert.equal(emailListTo('Grace Hopper <grace@example.com>, ada@example.com'), 'Grace Hopper, ada@example.com');
	assert.equal(emailListTo('<ada@example.com>'), 'ada@example.com');
	assert.equal(emailListTo([]), '');
	assert.equal(emailListTo(null), '');
	assert.equal(emailStatusLabel('local'), 'Local');
	assert.equal(emailStatusLabel('draft'), 'Draft');
	assert.equal(emailStatusLabel('sent'), 'Sent');
});
