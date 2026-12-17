import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatMailList, formatMailMessage, mailMessageReady, mailPreview, mailRaw, parseMailList, parseMailMessage } from './google-mail';

test('a message is a plain RFC 5322 body', () => {
	const raw = mailRaw('ada@example.com', { to: ['grace@example.com'], cc: ['bea@example.com'], subject: 'Hello', text: 'Line\nTwo' });
	assert.match(raw, /^From: ada@example.com\r\nTo: grace@example.com\r\nCc: bea@example.com\r\nSubject: Hello\r\n/);
	assert.match(raw, /\r\n\r\nLine\nTwo$/);
	const encoded = mailRaw('ada@example.com', { to: ['grace@example.com'], cc: [], subject: 'Café', text: 'Hi' });
	assert.match(encoded, /Subject: =\?UTF-8\?B\?/);
	assert.match(mailPreview({ to: ['grace@example.com'], cc: [], subject: 'Hello', text: 'Hi' }), /To: grace@example.com\nSubject: Hello\n\nHi/);
});

test('a mailbox read prefers the plain part', () => {
	assert.deepEqual(parseMailList({ messages: [{ id: '1' }, { id: '' }, 'nope'] }), [{ id: '1' }]);
	const parsed = parseMailMessage({
		id: '1',
		snippet: 'snippet',
		payload: {
			headers: [
				{ name: 'From', value: 'Ada <ada@example.com>' },
				{ name: 'Subject', value: 'Hello' },
				{ name: 'Date', value: 'Wed, 16 Dec 2026' },
			],
			parts: [
				{ mimeType: 'text/plain', body: { data: Buffer.from('Plain body', 'utf8').toString('base64url') } },
				{ mimeType: 'text/html', body: { data: Buffer.from('<p>HTML</p>', 'utf8').toString('base64url') } },
			],
		},
	});
	assert.equal('error' in parsed, false);
	if ('error' in parsed) return;
	assert.equal(parsed.text, 'Plain body');
	assert.match(formatMailMessage(parsed), /From: Ada <ada@example.com>/);
	assert.match(formatMailMessage(parsed), /Plain body/);
	const html = parseMailMessage({
		id: '2',
		payload: { mimeType: 'text/html', body: { data: Buffer.from('<p>Hello<br>there</p>', 'utf8').toString('base64url') } },
	});
	assert.equal('error' in html, false);
	if ('error' in html) return;
	assert.match(html.text, /Hello/);
	assert.match(html.text, /there/);
	assert.equal(formatMailList([]), 'No messages.');
	assert.match(formatMailList([{ id: '1', from: 'Ada', date: 'Wed', subject: 'Hello', snippet: 'Plain' }]), /id: 1/);
});

test('html mail carries both parts, a from name, and bcc', () => {
	const raw = mailRaw('ada@example.com', {
		to: ['grace@example.com'],
		cc: [],
		bcc: ['bea@example.com'],
		subject: 'Hello',
		text: 'Hi',
		html: '<p>Hi</p>',
		replyTo: 'ada@example.com',
		inReplyTo: '<old@mail.gmail.com>',
		references: ['<old@mail.gmail.com>'],
		attachments: [{ filename: 'a.txt', mime: 'text/plain', bytes: new TextEncoder().encode('hey') }],
	}, 'Ada Lovelace');
	assert.match(raw, /From: "Ada Lovelace" <ada@example.com>/);
	assert.match(raw, /Bcc: bea@example.com/);
	assert.match(raw, /Reply-To: ada@example.com/);
	assert.match(raw, /In-Reply-To: <old@mail.gmail.com>/);
	assert.match(raw, /multipart\/mixed/);
	assert.match(raw, /multipart\/alternative/);
	assert.match(raw, /text\/html/);
	assert.match(raw, /filename="a.txt"/);
	assert.match(raw, /aGV5/);
	const read = parseMailMessage({
		id: '18f3abc',
		threadId: '18f3aaa',
		payload: {
			headers: [
				{ name: 'Message-ID', value: '<abc@mail.gmail.com>' },
				{ name: 'Reply-To', value: 'Ada <ada@example.com>' },
				{ name: 'References', value: '<older@mail.gmail.com>' },
			],
			mimeType: 'text/plain',
			body: { data: Buffer.from('Plain', 'utf8').toString('base64url') },
		},
	});
	assert.equal('error' in read, false);
	if ('error' in read) return;
	assert.equal(read.threadId, '18f3aaa');
	assert.equal(read.messageId, '<abc@mail.gmail.com>');
	assert.deepEqual(read.references, ['<older@mail.gmail.com>', '<abc@mail.gmail.com>']);
	assert.equal(read.replyTo, 'Ada <ada@example.com>');
});

test('a send is refused without a mailbox address or a one-line subject', () => {
	const message = { to: ['grace@example.com'], cc: [], subject: 'Hello', text: 'Hi' };
	assert.equal(mailMessageReady('ada@example.com', message), null);
	assert.match(mailMessageReady('', message) ?? '', /no address/);
	assert.match(mailMessageReady('ada@example.com', { ...message, subject: 'Hello\nBcc' }) ?? '', /one line/);
	assert.match(mailMessageReady('ada@example.com', { ...message, to: [] }) ?? '', /Pass to/);
});
