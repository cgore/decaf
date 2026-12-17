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

test('a send is refused without a mailbox address or a one-line subject', () => {
	const message = { to: ['grace@example.com'], cc: [], subject: 'Hello', text: 'Hi' };
	assert.equal(mailMessageReady('ada@example.com', message), null);
	assert.match(mailMessageReady('', message) ?? '', /no address/);
	assert.match(mailMessageReady('ada@example.com', { ...message, subject: 'Hello\nBcc' }) ?? '', /one line/);
	assert.match(mailMessageReady('ada@example.com', { ...message, to: [] }) ?? '', /Pass to/);
});
