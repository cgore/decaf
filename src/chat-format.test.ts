import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	appendMessage,
	chatBaseName,
	formatMessageTime,
	frontmatterAccount,
	frontmatterModel,
	isDecafChatMarkdown,
	newChatDocument,
	closeOpenFence,
	stableStreamCut,
	parseChat,
	setChatAccount,
	splitReasoning,
	spokenForModel,
	withReasoning,
	setChatChoice,
	setFrontmatterValue,
} from './chat-format';

test('a new chat has the flag and no messages', () => {
	const document = newChatDocument();
	assert.equal(isDecafChatMarkdown(document), true);
	assert.deepEqual(parseChat(document), { preamble: '', messages: [] });
});

test('messages append under role headings and keep frontmatter', () => {
	let document = '---\r\ndecaf: chat\r\nmodel: "local-model"\r\n---\r\n';
	document = appendMessage(document, 'user', 'Hello', new Date(2026, 10, 28, 15, 4));
	document = appendMessage(document, 'assistant', 'Hi there', new Date(2026, 10, 28, 15, 5));
	assert.equal(isDecafChatMarkdown(document), true);
	assert.equal(frontmatterModel(document), 'local-model');
	assert.equal(document.includes('\r\n'), true);
	assert.deepEqual(parseChat(document).messages, [
		{ role: 'user', content: 'Hello', sentAt: '2026-11-28 15:04' },
		{ role: 'assistant', content: 'Hi there', sentAt: '2026-11-28 15:05' },
	]);
	assert.match(document, /#### You <!-- 2026-11-28 15:04 -->/);
	assert.match(document, /#### Decaf <!-- 2026-11-28 15:05 -->\r\n/);
});

test('multiline text keeps its inner breaks', () => {
	const document = appendMessage(newChatDocument(), 'user', 'one\n\ntwo', new Date(2026, 10, 28, 15, 4));
	const message = parseChat(document).messages[0];
	assert.ok(message);
	assert.equal(message.content, 'one\n\ntwo');
	assert.equal(message.sentAt, '2026-11-28 15:04');
});

test('pasted Markdown stays one turn, and headings through level 3 stay groupings', () => {
	const body = [
		'# Group',
		'',
		'## Section',
		'',
		'### Detail',
		'',
		'See [[Note|the note]] and ![[diagram.png]].',
		'',
		'| a | b |',
		'| --- | --- |',
		'| 1 | 2 |',
		'',
		'```md',
		'#### You',
		'```',
		'',
		'#### You',
		'',
		'#### Decaf <!-- 2026-11-28 15:04 -->',
		'',
		'After',
	].join('\n');
	const document = appendMessage(newChatDocument(), 'user', body, new Date(2026, 10, 28, 15, 4));
	const parsed = parseChat(document);
	assert.equal(parsed.messages.length, 1);
	assert.equal(parsed.messages[0]?.content, body);
	assert.match(document, /#### You <!-- not a turn -->/);
	assert.match(document, /#### Decaf <!-- 2026-11-28 15:04 --> <!-- not a turn -->/);
	assert.equal(document.includes('## Section <!-- not a turn -->'), false);
});

test('a fenced block can contain a role heading', () => {
	const document = `${newChatDocument()}\n#### You\n\nLook:\n\n\`\`\`\n#### You\n\nstill me\n\`\`\`\n\n#### Decaf\n\nOK\n`;
	const parsed = parseChat(document);
	assert.equal(parsed.messages.length, 2);
	assert.equal(parsed.messages[0]?.role, 'user');
	assert.match(parsed.messages[0]?.content ?? '', /#### You/);
	assert.equal(parsed.messages[1]?.content, 'OK');
	assert.equal(parsed.messages[0]?.sentAt, null);
});

test('preamble stays outside the transcript', () => {
	const document = `${newChatDocument()}\n# Notes\n\n## Section\n\n### Detail\n\nIntro\n\n#### Decaf\n\nReady\n`;
	const parsed = parseChat(document);
	assert.match(parsed.preamble, /# Notes/);
	assert.match(parsed.preamble, /## Section/);
	assert.match(parsed.preamble, /### Detail/);
	assert.match(parsed.preamble, /Intro/);
	assert.deepEqual(parsed.messages, [{ role: 'assistant', content: 'Ready', sentAt: null }]);
});

test('the flag is the marker, not a nearby word', () => {
	assert.equal(isDecafChatMarkdown('---\ndecaf: "chat"\n---\n'), true);
	assert.equal(isDecafChatMarkdown('---\ntitle: Decaf Chat\n---\n'), false);
	assert.equal(isDecafChatMarkdown('---\ndecaf: chats\n---\n'), false);
	assert.equal(frontmatterModel(newChatDocument()), null);
	assert.equal(frontmatterModel('---\ndecaf: chat\nmodel: grok-4.7\n---\n'), 'grok-4.7');
});

test('the account id is stored as decaf-account and the transcript stays put', () => {
	let document = '---\ndecaf: chat\nmodel: grok-4.7\n---\n\n#### You\n\nHello\n';
	document = setChatAccount(document, 'work');
	assert.equal(frontmatterAccount(document), 'work');
	assert.equal(frontmatterModel(document), 'grok-4.7');
	assert.match(document, /decaf: chat\ndecaf-account: work\nmodel: grok-4.7/);
	assert.equal(document.includes('\naccount:'), false);
	assert.deepEqual(parseChat(document).messages, [{ role: 'user', content: 'Hello', sentAt: null }]);
	document = setChatAccount(document, 'personal');
	assert.equal(frontmatterAccount(document), 'personal');
	assert.equal(document.includes('work'), false);
	assert.equal(isDecafChatMarkdown(document), true);
});

test('an older account key is still read, then replaced on write', () => {
	const legacy = '---\ndecaf: chat\naccount: work\nmodel: grok-4.7\n---\n\nHello\n';
	assert.equal(frontmatterAccount(legacy), 'work');
	const next = setChatAccount(legacy, 'personal');
	assert.equal(frontmatterAccount(next), 'personal');
	assert.match(next, /decaf-account: personal/);
	assert.equal(next.includes('\naccount:'), false);
	assert.match(next, /Hello/);
});

test('a new chat can record its account, including CRLF notes', () => {
	const document = newChatDocument('work');
	assert.equal(isDecafChatMarkdown(document), true);
	assert.equal(frontmatterAccount(document), 'work');
	assert.match(document, /decaf-account: work/);
	assert.deepEqual(parseChat(document).messages, []);
	const crlf = setChatAccount('---\r\ndecaf: chat\r\n---\r\n', 'work');
	assert.equal(crlf.includes('\r\n'), true);
	assert.equal(frontmatterAccount(crlf), 'work');
});

test('today shows the clock and an older turn keeps its date', () => {
	const now = new Date(2026, 10, 28, 15, 4);
	assert.equal(formatMessageTime('2026-11-28 15:04', now), '15:04');
	assert.equal(formatMessageTime('2026-11-27 09:05', now), '2026-11-27 09:05');
	assert.equal(formatMessageTime(null, now), null);
	const noted = `${newChatDocument()}\n#### You <!-- note -->\n\nHello\n`;
	assert.equal(parseChat(noted).messages.length, 0);
});

test('a model choice is stored beside the account and the transcript', () => {
	let document = '---\ndecaf: chat\ndecaf-account: work\n---\n\n#### You <!-- 2026-11-28 15:04 -->\n\nHello\n';
	document = setChatChoice(document, { model: 'grok-4.7', context: 256000, effort: 'xhigh' });
	assert.equal(frontmatterAccount(document), 'work');
	assert.equal(frontmatterModel(document), 'grok-4.7');
	assert.match(document, /context: 256000/);
	assert.match(document, /effort: xhigh/);
	assert.equal(parseChat(document).messages[0]?.content, 'Hello');
});

test('the default name starts with Decaf Chat', () => {
	const name = chatBaseName(new Date(2026, 10, 28, 15, 4));
	assert.equal(name, 'Decaf Chat 2026-11-28 1504');
});

test('reasoning stays in the note and out of the next request', () => {
	const stored = withReasoning('Look at the heading.', 'The note is short.');
	assert.deepEqual(splitReasoning(stored), { reasoning: 'Look at the heading.', answer: 'The note is short.' });
	assert.equal(spokenForModel('assistant', stored), 'The note is short.');
	assert.equal(spokenForModel('user', stored), stored);
	assert.equal(splitReasoning(withReasoning('Only the think.', '')).answer, '');
});

test('an open fence is closed for the live preview', () => {
	assert.equal(closeOpenFence('Hello'), 'Hello');
	assert.equal(closeOpenFence('```ts\nconst n = 1'), '```ts\nconst n = 1\n```');
	assert.equal(closeOpenFence('```\ncode\n```'), '```\ncode\n```');
});

test('a finished block stays put while the tail is still open', () => {
	assert.equal(stableStreamCut('Hello'), 0);
	assert.equal(stableStreamCut('Hello\n\n'), 0);
	assert.equal(stableStreamCut('Hello\n\nWorld'), 'Hello\n\n'.length);
	assert.equal(stableStreamCut('One.\n\nTwo.\n\nThree'), 'One.\n\nTwo.\n\n'.length);
	assert.equal(stableStreamCut('```\n\ncode'), 0);
	assert.equal(stableStreamCut('```\ncode\n```\n\nAfter'), '```\ncode\n```\n\n'.length);
});
