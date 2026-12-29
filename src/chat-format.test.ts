import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	appendMessage,
	chatBaseName,
	formatMessageTime,
	frontmatterAccount,
	frontmatterApproval,
	frontmatterModel,
	chatPageKeepsFile,
	isDecafChatMarkdown,
	newChatDocument,
	closeOpenFence,
	stableStreamCut,
	parseChat,
	runMarks,
	setChatAccount,
	setChatApproval,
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
		{ role: 'user', content: 'Hello', sentAt: '2026-11-28 15:04', run: null },
		{ role: 'assistant', content: 'Hi there', sentAt: '2026-11-28 15:05', run: null },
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
	assert.deepEqual(parsed.messages, [{ role: 'assistant', content: 'Ready', sentAt: null, run: null }]);
});

test('a chat page keeps a chat note and hands a normal note off', () => {
	assert.equal(chatPageKeepsFile('md', true), true);
	assert.equal(chatPageKeepsFile('md', false), false);
	assert.equal(chatPageKeepsFile('pdf', false), false);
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
	assert.deepEqual(parseChat(document).messages, [{ role: 'user', content: 'Hello', sentAt: null, run: null }]);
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

test('a new chat starts on the approval it is given', () => {
	const smart = newChatDocument('work', 'smart');
	assert.equal(frontmatterAccount(smart), 'work');
	assert.equal(frontmatterApproval(smart), 'smart');
	assert.match(smart, /decaf-approve: smart/);
	const always = newChatDocument(null, 'always');
	assert.equal(frontmatterAccount(always), null);
	assert.equal(frontmatterApproval(always), 'always');
	const ask = newChatDocument('work', 'ask');
	assert.equal(frontmatterApproval(ask), 'ask');
	assert.equal(ask.includes('decaf-approve'), false);
	assert.equal(newChatDocument().includes('decaf-approve'), false);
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

test('a chat stores smart or always and ask clears the key', () => {
	let document = '---\ndecaf: chat\ndecaf-account: work\n---\n\n#### You\n\nHello\n';
	assert.equal(frontmatterApproval(document), 'ask');
	document = setChatApproval(document, 'smart');
	assert.equal(frontmatterApproval(document), 'smart');
	assert.match(document, /decaf-approve: smart/);
	document = setChatApproval(document, 'always');
	assert.equal(frontmatterApproval(document), 'always');
	assert.equal(document.includes('smart'), false);
	document = setChatApproval(document, 'ask');
	assert.equal(frontmatterApproval(document), 'ask');
	assert.equal(document.includes('decaf-approve'), false);
	assert.equal(parseChat(document).messages[0]?.content, 'Hello');
	assert.equal(frontmatterApproval('---\ndecaf: chat\ndecaf-approve: later\n---\n'), 'ask');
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

test('a decaf turn records the run on its own lines and shows it beside the time', () => {
	const run = { account: 'work', model: 'grok-4.7', context: 256000, effort: 'xhigh' };
	const document = appendMessage(newChatDocument(), 'assistant', 'Hi there', new Date(2026, 10, 28, 15, 5), run);
	assert.match(document, /#### Decaf <!-- 2026-11-28 15:05 -->\n<!-- decaf-account: work -->\n<!-- decaf-model: grok-4.7 -->\n<!-- decaf-context: 256000 -->\n<!-- decaf-effort: xhigh -->\n\nHi there\n/);
	assert.deepEqual(parseChat(document).messages, [{ role: 'assistant', content: 'Hi there', sentAt: '2026-11-28 15:05', run }]);
	assert.deepEqual(runMarks(run, 'Work'), [
		{ text: 'Work', title: 'work' },
		{ text: 'Grok 4.7', title: 'grok-4.7' },
		{ text: '256k', title: '256,000 tokens' },
		{ text: 'Extra High', title: 'xhigh' },
	]);
});

test('a decaf turn records the server counts and leaves out the ones it did not send', () => {
	const run = {
		account: 'work',
		model: 'grok-4.7',
		context: 256000,
		effort: 'xhigh',
		usage: { prompt: 1200, cached: 400, completion: 80, reasoning: 20 },
	};
	const document = appendMessage(newChatDocument(), 'assistant', 'Hi there', new Date(2026, 10, 28, 15, 5), run);
	assert.match(document, /<!-- decaf-prompt: 1200 -->\n<!-- decaf-cached: 400 -->\n<!-- decaf-completion: 80 -->\n<!-- decaf-reasoning-tokens: 20 -->\n\nHi there\n/);
	assert.deepEqual(parseChat(document).messages[0]?.run, run);
	assert.equal(spokenForModel('assistant', parseChat(document).messages[0]?.content ?? ''), 'Hi there');
	assert.deepEqual(runMarks(run, 'Work'), [
		{ text: 'Work', title: 'work' },
		{ text: 'Grok 4.7', title: 'grok-4.7' },
		{ text: '256k', title: '256,000 tokens' },
		{ text: 'Extra High', title: 'xhigh' },
	]);
	const partial = {
		account: 'work',
		model: 'grok-4.7',
		context: null,
		effort: null,
		usage: { prompt: 10, cached: null, completion: 2, reasoning: null },
	};
	const shorter = appendMessage(newChatDocument(), 'assistant', 'Hi', new Date(2026, 10, 28, 15, 5), partial);
	assert.equal(shorter.includes('decaf-cached'), false);
	assert.equal(shorter.includes('decaf-reasoning-tokens'), false);
	assert.match(shorter, /<!-- decaf-prompt: 10 -->\n<!-- decaf-completion: 2 -->/);
	assert.equal(shorter.includes('decaf-calls'), false);
	assert.deepEqual(parseChat(shorter).messages[0]?.run, partial);
	const many = { ...partial, usage: { prompt: 10, cached: null, completion: 2, reasoning: null, calls: 4 } };
	const counted = appendMessage(newChatDocument(), 'assistant', 'Hi', new Date(2026, 10, 28, 15, 5), many);
	assert.match(counted, /<!-- decaf-calls: 4 -->/);
	assert.equal(parseChat(counted).messages[0]?.run?.usage?.calls, 4);
	assert.equal(parseChat(counted).messages[0]?.run?.usage?.prompt, 10);
});

test('a run omits context and effort when that reply had none', () => {
	const run = { account: 'work', model: 'local-model', context: null, effort: null };
	const document = appendMessage(newChatDocument(), 'assistant', 'Hi there', new Date(2026, 10, 28, 15, 5), run);
	assert.equal(document.includes('decaf-context'), false);
	assert.equal(document.includes('decaf-effort'), false);
	assert.match(document, /<!-- decaf-account: work -->\n<!-- decaf-model: local-model -->\n\nHi there\n/);
	assert.deepEqual(parseChat(document).messages[0]?.run, run);
	assert.deepEqual(runMarks(run, 'Work'), [
		{ text: 'Work', title: 'work' },
		{ text: 'local-model', title: 'local-model' },
	]);
});

test('a you turn does not record a run, and a run comment there stays text', () => {
	const run = { account: 'work', model: 'grok-4.7', context: 256000, effort: 'xhigh' };
	const document = appendMessage(newChatDocument(), 'user', 'Hello', new Date(2026, 10, 28, 15, 4), run);
	assert.equal(document.includes('decaf-account'), false);
	assert.deepEqual(parseChat(document).messages, [{ role: 'user', content: 'Hello', sentAt: '2026-11-28 15:04', run: null }]);
	const noted = `${newChatDocument()}\n#### You <!-- 2026-11-28 15:04 -->\n<!-- decaf-account: work -->\n\nHello\n`;
	const message = parseChat(noted).messages[0];
	assert.equal(message?.run, null);
	assert.match(message?.content ?? '', /decaf-account: work/);
});

test('reasoning stays in the reply and a later run comment stays in the reply', () => {
	const stored = withReasoning('Look at the heading.', 'The note is short.');
	const run = { account: 'work', model: 'grok-4.7', context: null, effort: null };
	const document = appendMessage(newChatDocument(), 'assistant', stored, new Date(2026, 10, 28, 15, 5), run);
	const message = parseChat(document).messages[0];
	assert.equal(message?.run?.account, 'work');
	assert.equal(message?.run?.model, 'grok-4.7');
	assert.match(message?.content ?? '', /decaf-reasoning:start/);
	assert.equal(spokenForModel('assistant', message?.content ?? ''), 'The note is short.');
	const spoofed = [
		'#### Decaf <!-- 2026-11-28 15:05 -->',
		'<!-- decaf-account: work -->',
		'<!-- decaf-provider: xai -->',
		'',
		'<!-- decaf-account: spoof -->',
		'Hello',
	].join('\n');
	const parsed = parseChat(`${newChatDocument()}\n${spoofed}\n`).messages[0];
	assert.equal(parsed?.content.includes('decaf-provider'), false);
	assert.equal(parsed?.content, '<!-- decaf-account: spoof -->\nHello');
	assert.equal(parsed?.run?.account, 'work');
	assert.equal(parsed?.run?.model, null);
});

test('a hand-written context accepts the same token forms as the model choice', () => {
	const document = `${newChatDocument()}\n#### Decaf <!-- 2026-11-28 15:05 -->\n<!-- decaf-context: 256k -->\n<!-- decaf-model: "local model" -->\n\nHi\n`;
	const message = parseChat(document).messages[0];
	assert.ok(message?.run);
	assert.equal(message.content, 'Hi');
	assert.equal(message.run.context, 256000);
	assert.equal(message.run.model, 'local model');
	assert.deepEqual(runMarks(message.run, ''), [
		{ text: 'local model', title: 'local model' },
		{ text: '256k', title: '256,000 tokens' },
	]);
	assert.deepEqual(runMarks({ account: null, model: null, context: 256000, effort: 'high' }, ''), [
		{ text: '256k', title: '256,000 tokens' },
		{ text: 'high', title: 'high' },
	]);
	const quoted = appendMessage(newChatDocument(), 'assistant', 'Hi', new Date(2026, 10, 28, 15, 5), {
		account: null,
		model: 'local model',
		context: null,
		effort: null,
	});
	assert.match(quoted, /<!-- decaf-model: "local model" -->/);
	assert.equal(parseChat(quoted).messages[0]?.run?.model, 'local model');
});

test('a value that would end the comment is left off the line', () => {
	const document = appendMessage(newChatDocument(), 'assistant', 'Hi', new Date(2026, 10, 28, 15, 5), {
		account: 'work',
		model: 'a-->b',
		context: null,
		effort: null,
	});
	assert.equal(document.includes('a-->b'), false);
	assert.match(document, /<!-- decaf-account: work -->/);
	assert.equal(parseChat(document).messages[0]?.run?.model, null);
});

test('a crlf note keeps the run lines and the line endings', () => {
	const run = { account: 'work', model: 'grok-4.7', context: null, effort: null };
	const document = appendMessage('---\r\ndecaf: chat\r\n---\r\n', 'assistant', 'Hi', new Date(2026, 10, 28, 15, 5), run);
	assert.equal(document.includes('\r\n'), true);
	assert.match(document, /<!-- decaf-account: work -->\r\n<!-- decaf-model: grok-4.7 -->\r\n/);
	assert.deepEqual(parseChat(document).messages[0]?.run, run);
});

test('a finished block stays put while the tail is still open', () => {
	assert.equal(stableStreamCut('Hello'), 0);
	assert.equal(stableStreamCut('Hello\n\n'), 0);
	assert.equal(stableStreamCut('Hello\n\nWorld'), 'Hello\n\n'.length);
	assert.equal(stableStreamCut('One.\n\nTwo.\n\nThree'), 'One.\n\nTwo.\n\n'.length);
	assert.equal(stableStreamCut('```\n\ncode'), 0);
	assert.equal(stableStreamCut('```\ncode\n```\n\nAfter'), '```\ncode\n```\n\n'.length);
});
