import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emailPreview, outgoingMail } from './email-compose';
import { emptyEmailNote } from './email-note';

test('a send can use cc or bcc, and the signature stays off the note', () => {
	const note = emptyEmailNote('ada@example.com');
	note.to = [];
	note.bcc = ['bea@example.com'];
	note.subject = 'Hello';
	note.body = 'Hi **there**';
	const draft = outgoingMail(note, 'ada@example.com', 'Ada Lovelace', 'Yours,\nAda', [], false);
	assert.equal('error' in draft, false);
	if ('error' in draft) return;
	assert.match(draft.message.text, /Hi there/);
	assert.match(draft.message.text, /-- \nYours,\nAda/);
	assert.match(draft.message.html ?? '', /<strong>there<\/strong>/);
	assert.match(draft.message.html ?? '', /Yours,/);
	assert.equal(note.body, 'Hi **there**');
	const missing = outgoingMail(note, 'ada@example.com', '', '', [], true);
	assert.equal('error' in missing, false);
	const none = outgoingMail(emptyEmailNote('ada@example.com'), 'ada@example.com', '', '', [], true);
	assert.match('error' in none ? none.error : '', /To, Cc, or Bcc/);
	const preview = emailPreview(note, 'Hi there', 'Ada', [{ name: 'brief.pdf', path: 'Notes/Q4 brief.pdf' }]);
	assert.match(preview, /Bcc: bea@example.com/);
	assert.match(preview, /brief.pdf  Notes\/Q4 brief.pdf/);
	assert.match(preview, /Ada/);
});

test('a file over 10 MB stops the message', () => {
	const note = emptyEmailNote('ada@example.com');
	note.to = ['grace@example.com'];
	note.body = 'Hi';
	const huge = new Uint8Array(10 * 1024 * 1024 + 1);
	const refused = outgoingMail(note, 'ada@example.com', '', '', [{ filename: 'big.bin', path: 'C:\\big.bin', bytes: huge }], true);
	assert.match('error' in refused ? refused.error : '', /10 MB/);
});
