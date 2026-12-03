import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ApiMessage, AssistantMessage, ToolCall } from './completion';
import { runToolLoop } from './tool-loop';

function reply(content: string | null, toolCalls: ToolCall[] = []): AssistantMessage {
	return { content, toolCalls, refusal: null };
}

test('tool results go back to the model and the final text is kept', async () => {
	const seen: ApiMessage[][] = [];
	const text = await runToolLoop(
		[{ role: 'user', content: 'What is in the note?' }],
		async (messages) => {
			seen.push(messages.map((message) => ({ ...message })));
			if (seen.length === 1) return reply(null, [{ id: '1', name: 'read_note', arguments: '{"path":"A.md"}' }]);
			return reply('The note lists this chat.');
		},
		async (call) => `read ${call.name}`,
	);
	assert.equal(text, 'The note lists this chat.');
	const second = seen[1];
	assert.ok(second);
	assert.equal(second.at(-1)?.role, 'tool');
	assert.equal(second.at(-1)?.content, 'read read_note');
	assert.equal(second.at(-1)?.tool_call_id, '1');
});

test('a tool failure is sent back instead of aborting the turn', async () => {
	const text = await runToolLoop(
		[{ role: 'user', content: 'search' }],
		async (messages) => {
			if (messages.some((message) => message.role === 'tool')) return reply('Nothing matched.');
			return reply(null, [{ id: '1', name: 'search', arguments: '{}' }]);
		},
		async () => {
			throw new Error('The folder is missing.');
		},
	);
	assert.equal(text, 'Nothing matched.');
});

test('the round limit ends with one reply and no more tools', async () => {
	let calls = 0;
	const text = await runToolLoop(
		[{ role: 'user', content: 'go' }],
		async (_messages, options) => {
			calls += 1;
			if (options?.tools === false) return reply('Done with what I have.');
			return reply(null, [{ id: '1', name: 'read_note', arguments: '{}' }]);
		},
		async () => 'x',
		2,
	);
	assert.equal(text, 'Done with what I have.');
	assert.equal(calls, 3);
});

test('the loop stops when the last reply still calls a tool', async () => {
	await assert.rejects(
		() => runToolLoop(
			[{ role: 'user', content: 'go' }],
			async () => reply(null, [{ id: '1', name: 'read_note', arguments: '{}' }]),
			async () => 'x'.repeat(20),
			2,
			5,
		),
		/Stopped after 2 tool rounds/,
	);
});

test('tool calls from one reply run together and keep their order', async () => {
	let running = 0;
	let peak = 0;
	const seen: string[] = [];
	const text = await runToolLoop(
		[{ role: 'user', content: 'go' }],
		async (messages) => {
			const tools = messages.filter((message) => message.role === 'tool');
			if (tools.length > 0) {
				seen.push(...tools.map((message) => `${message.tool_call_id ?? ''}:${message.content ?? ''}`));
				return reply('Both.');
			}
			return reply('Looking.', [
				{ id: '1', name: 'read_note', arguments: '{}' },
				{ id: '2', name: 'search', arguments: '{}' },
			]);
		},
		async (call) => {
			running += 1;
			peak = Math.max(peak, running);
			await new Promise((resolve) => setTimeout(resolve, call.id === '1' ? 30 : 5));
			running -= 1;
			return call.id === '1' ? 'first' : 'second';
		},
	);
	assert.equal(peak, 2);
	assert.equal(text, 'Looking.\n\nBoth.');
	assert.deepEqual(seen, ['1:first', '2:second']);
});

test('stop during a tool skips the results', async () => {
	let stopped = false;
	const text = await runToolLoop(
		[{ role: 'user', content: 'go' }],
		async () => reply('Started.', [
			{ id: '1', name: 'read_note', arguments: '{}' },
			{ id: '2', name: 'search', arguments: '{}' },
		]),
		async () => {
			stopped = true;
			await new Promise((resolve) => setTimeout(resolve, 10));
			return 'late';
		},
		undefined,
		undefined,
		() => stopped,
	);
	assert.equal(text, 'Started.');
});

test('words before a tool call stay in the reply', async () => {
	const text = await runToolLoop(
		[{ role: 'user', content: 'look' }],
		async (messages) => {
			if (messages.some((message) => message.role === 'tool')) return reply('Found it.');
			return reply('I will read the note.', [{ id: '1', name: 'read_note', arguments: '{}' }]);
		},
		async () => 'body',
	);
	assert.equal(text, 'I will read the note.\n\nFound it.');
});

test('stop keeps the text already written and skips the next tool', async () => {
	let rounds = 0;
	let tools = 0;
	const text = await runToolLoop(
		[{ role: 'user', content: 'go' }],
		async () => {
			rounds += 1;
			return reply('Started.', [{ id: '1', name: 'read_note', arguments: '{}' }]);
		},
		async () => {
			tools += 1;
			return 'x';
		},
		undefined,
		undefined,
		() => rounds > 0,
	);
	assert.equal(text, 'Started.');
	assert.equal(tools, 0);
});

test('reasoning without an answer ends the turn', async () => {
	const text = await runToolLoop(
		[{ role: 'user', content: 'go' }],
		async () => ({ content: null, toolCalls: [], refusal: null, reasoning: 'Look' }),
		async () => 'unused',
	);
	assert.equal(text, '');
});

test('an image result is attached after the tool text', async () => {
	const seen: ApiMessage[][] = [];
	const text = await runToolLoop(
		[{ role: 'user', content: 'look' }],
		async (messages) => {
			seen.push(messages);
			if (messages.some((message) => Array.isArray(message.content))) return reply('A red square.');
			return reply(null, [{ id: '1', name: 'view_image', arguments: '{"path":"Ada.png"}' }]);
		},
		async () => ({
			text: 'Image Ada.png, png, 2 B. It is attached for visual analysis.',
			images: [{ path: 'Ada.png', mime: 'image/png', base64: 'aGk=' }],
		}),
	);
	assert.equal(text, 'A red square.');
	const second = seen[1];
	assert.ok(second);
	const tool = second.at(-2);
	const image = second.at(-1);
	assert.equal(tool?.role, 'tool');
	assert.equal(tool?.content, 'Image Ada.png, png, 2 B. It is attached for visual analysis.');
	assert.equal(image?.role, 'user');
	assert.deepEqual(image?.content, [
		{ type: 'text', text: 'Image Ada.png.' },
		{ type: 'image_url', image_url: { url: 'data:image/png;base64,aGk=' } },
	]);
});

test('an empty reply with no tool call is an error', async () => {
	await assert.rejects(
		() => runToolLoop([{ role: 'user', content: 'go' }], async () => reply(null), async () => 'unused'),
		/empty reply/,
	);
});
