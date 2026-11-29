import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	appendMessage,
	chatBaseName,
	frontmatterAccount,
	frontmatterModel,
	isDecafChatMarkdown,
	newChatDocument,
	parseChat,
	setFrontmatterValue,
} from './chat-format';

test('a new chat has the flag and no messages', () => {
	const document = newChatDocument();
	assert.equal(isDecafChatMarkdown(document), true);
	assert.deepEqual(parseChat(document), { preamble: '', messages: [] });
});

test('messages append under role headings and keep frontmatter', () => {
	let document = '---\r\ndecaf: chat\r\nmodel: "local-model"\r\n---\r\n';
	document = appendMessage(document, 'user', 'Hello');
	document = appendMessage(document, 'assistant', 'Hi there');
	assert.equal(isDecafChatMarkdown(document), true);
	assert.equal(frontmatterModel(document), 'local-model');
	assert.equal(document.includes('\r\n'), true);
	assert.deepEqual(parseChat(document).messages, [
		{ role: 'user', content: 'Hello' },
		{ role: 'assistant', content: 'Hi there' },
	]);
});

test('multiline text keeps its inner breaks', () => {
	const document = appendMessage(newChatDocument(), 'user', 'one\n\ntwo');
	const message = parseChat(document).messages[0];
	assert.ok(message);
	assert.equal(message.content, 'one\n\ntwo');
});

test('a fenced block can contain a role heading', () => {
	const document = `${newChatDocument()}\n## You\n\nLook:\n\n\`\`\`\n## You\n\nstill me\n\`\`\`\n\n## Decaf\n\nOK\n`;
	const parsed = parseChat(document);
	assert.equal(parsed.messages.length, 2);
	assert.equal(parsed.messages[0]?.role, 'user');
	assert.match(parsed.messages[0]?.content ?? '', /## You/);
	assert.equal(parsed.messages[1]?.content, 'OK');
});

test('preamble stays outside the transcript', () => {
	const document = `${newChatDocument()}\n# Notes\n\nIntro\n\n## Decaf\n\nReady\n`;
	const parsed = parseChat(document);
	assert.match(parsed.preamble, /# Notes/);
	assert.match(parsed.preamble, /Intro/);
	assert.deepEqual(parsed.messages, [{ role: 'assistant', content: 'Ready' }]);
});

test('the flag is the marker, not a nearby word', () => {
	assert.equal(isDecafChatMarkdown('---\ndecaf: "chat"\n---\n'), true);
	assert.equal(isDecafChatMarkdown('---\ntitle: Decaf Chat\n---\n'), false);
	assert.equal(isDecafChatMarkdown('---\ndecaf: chats\n---\n'), false);
	assert.equal(frontmatterModel(newChatDocument()), null);
	assert.equal(frontmatterModel('---\ndecaf: chat\nmodel: grok-4.7\n---\n'), 'grok-4.7');
});

test('the account id is stored in frontmatter and the transcript stays put', () => {
	let document = '---\ndecaf: chat\nmodel: grok-4.7\n---\n\n## You\n\nHello\n';
	document = setFrontmatterValue(document, 'account', 'work');
	assert.equal(frontmatterAccount(document), 'work');
	assert.equal(frontmatterModel(document), 'grok-4.7');
	assert.match(document, /decaf: chat\naccount: work\nmodel: grok-4.7/);
	assert.deepEqual(parseChat(document).messages, [{ role: 'user', content: 'Hello' }]);
	document = setFrontmatterValue(document, 'account', 'personal');
	assert.equal(frontmatterAccount(document), 'personal');
	assert.equal(document.includes('account: work'), false);
	assert.equal(isDecafChatMarkdown(document), true);
});

test('a new chat can record its account, including CRLF notes', () => {
	const document = newChatDocument('work');
	assert.equal(isDecafChatMarkdown(document), true);
	assert.equal(frontmatterAccount(document), 'work');
	assert.deepEqual(parseChat(document).messages, []);
	const crlf = setFrontmatterValue('---\r\ndecaf: chat\r\n---\r\n', 'account', 'work');
	assert.equal(crlf.includes('\r\n'), true);
	assert.equal(frontmatterAccount(crlf), 'work');
});

test('the default name starts with Decaf Chat', () => {
	const name = chatBaseName(new Date(2026, 10, 28, 15, 4));
	assert.equal(name, 'Decaf Chat 2026-11-28 1504');
});
