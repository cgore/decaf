import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createStreamState, finishStream, formatElapsed, pushStreamLine, ReplyControl, ReplyStoppedError, streamFailure, takeStreamLines, untilStopped } from './stream';

function feed(lines: string[]): { content: string; grew: string[] } {
	const state = createStreamState();
	const grew: string[] = [];
	for (const line of lines) {
		if (pushStreamLine(state, line)) grew.push(state.content);
	}
	return { content: finishStream(state, lines.join('\n')).content ?? '', grew };
}

test('answer text is joined and reasoning is left out', () => {
	const result = feed([
		'event: message',
		': keep-alive',
		'',
		'data: {"choices":[{"delta":{"reasoning_content":"Think","reasoning":"more"}}]}',
		'data: {"choices":[{"delta":{"content":"Hel"}}]}',
		'data: {"choices":[{"delta":{"content":"lo"}}]}',
		'data: [DONE]',
		'data: {"choices":[{"delta":{"content":" extra"}}]}',
	]);
	assert.deepEqual(result.grew, ['Hel', 'Hello']);
	assert.equal(result.content, 'Hello');
	const state = createStreamState();
	for (const line of [
		'data: {"choices":[{"delta":{"reasoning_content":"Think"}}]}',
		'data: {"choices":[{"delta":{"content":"Hi"}}]}',
	]) pushStreamLine(state, line);
	const message = finishStream(state, '');
	assert.equal(message.content, 'Hi');
	assert.equal(message.reasoning, 'Think');
	const whole = finishStream(createStreamState(), JSON.stringify({ choices: [{ message: { content: 'Yes', reasoning_content: 'Because' } }] }));
	assert.equal(whole.reasoning, 'Because');
	const stopped = finishStream(state, '', true);
	assert.equal(stopped.stopped, true);
	assert.deepEqual(stopped.toolCalls, []);
	const thought = createStreamState();
	pushStreamLine(thought, 'data: {"choices":[{"delta":{"reasoning_content":"Look"}}]}');
	pushStreamLine(thought, 'data: [DONE]');
	const onlyThought = finishStream(thought, '');
	assert.equal(onlyThought.content, null);
	assert.equal(onlyThought.reasoning, 'Look');
});

test('a trailing usage chunk stays on the reply', () => {
	const state = createStreamState();
	pushStreamLine(state, 'data: {"choices":[{"delta":{"content":"Hi"}}]}');
	pushStreamLine(state, 'data: {"choices":[],"usage":{"prompt_tokens":10,"completion_tokens":2,"total_tokens":12,"prompt_tokens_details":{"cached_tokens":4},"completion_tokens_details":{"reasoning_tokens":1}}}');
	pushStreamLine(state, 'data: [DONE]');
	const message = finishStream(state, '');
	assert.equal(message.content, 'Hi');
	assert.deepEqual(message.usage, { prompt: 10, completion: 2, cached: 4, reasoning: 1, calls: 1 });
	const stopped = finishStream(state, '', true);
	assert.equal(stopped.stopped, true);
	assert.deepEqual(stopped.usage, message.usage);
	const whole = finishStream(createStreamState(), JSON.stringify({
		choices: [{ message: { content: 'Yes' } }],
		usage: { prompt_tokens: 8, completion_tokens: 1 },
	}));
	assert.equal(whole.content, 'Yes');
	assert.deepEqual(whole.usage, { prompt: 8, completion: 1, cached: null, reasoning: null, calls: 1 });
});

test('stop aborts the reply once', () => {
	const control = new ReplyControl();
	let destroys = 0;
	control.bind(() => { destroys += 1; });
	control.stop();
	control.stop();
	assert.equal(control.aborted, true);
	assert.equal(destroys, 1);
	let late = 0;
	control.bind(() => { late += 1; });
	assert.equal(late, 1);
});

test('stop finishes a tool wait before the tool returns', async () => {
	const control = new ReplyControl();
	let finished = false;
	const work = new Promise<string>((resolve) => {
		setTimeout(() => {
			finished = true;
			resolve('late');
		}, 50);
	});
	const pending = untilStopped(work, control.whenStopped());
	control.stop();
	const outcome = await pending;
	assert.equal(outcome.stopped, true);
	assert.equal(finished, false);
	await control.whenStopped();
	await new Promise((resolve) => setTimeout(resolve, 60));
	assert.equal(finished, true);
});

function event(value: unknown): string {
	return `data: ${JSON.stringify(value)}`;
}

test('tool call fragments join by index and a missing id is filled in', () => {
	const state = createStreamState();
	const lines = [
		event({ choices: [{ delta: { tool_calls: [{ index: 1, id: 'call_b', function: { name: 'search', arguments: '' } }] } }] }),
		event({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_a', function: { name: 'read_', arguments: '{"path":' } }] } }] }),
		event({ choices: [{ delta: { tool_calls: [{ index: 0, function: { name: 'note', arguments: '"A.md"}' } }] } }] }),
		event({ choices: [{ delta: { tool_calls: [{ index: 1, function: { arguments: '{"query":"list"}' } }] } }] }),
		event({ choices: [{ delta: { tool_calls: [{ index: 2, function: { name: 'links' } }] } }] }),
		'data: [DONE]',
	];
	for (const line of lines) pushStreamLine(state, line);
	const message = finishStream(state, '');
	assert.equal(message.content, null);
	assert.deepEqual(message.toolCalls, [
		{ id: 'call_a', name: 'read_note', arguments: '{"path":"A.md"}' },
		{ id: 'call_b', name: 'search', arguments: '{"query":"list"}' },
		{ id: 'call-3', name: 'links', arguments: '{}' },
	]);
});

test('a refusal, an error frame, and a whole JSON body are kept', () => {
	const refused = createStreamState();
	pushStreamLine(refused, 'data: {"choices":[{"delta":{"refusal":" No thanks "}}]}');
	assert.throws(() => finishStream(refused, ''), /No thanks/);

	const failed = createStreamState();
	pushStreamLine(failed, 'data: {"error":{"message":"rate limit"}}');
	assert.throws(() => finishStream(failed, ''), /rate limit/);

	const dropped = createStreamState();
	pushStreamLine(dropped, 'data: {"choices":[{"delta":{"content":"Hello","tool_calls":[{"index":0,"id":"call_a","function":{"name":"search","arguments":"{}"}}]}}]}');
	pushStreamLine(dropped, 'data: {"error":{"message":"rate limit"}}');
	assert.throws(
		() => finishStream(dropped, ''),
		(error: unknown) => {
			assert.ok(error instanceof ReplyStoppedError);
			assert.equal(error.message, 'rate limit');
			assert.equal(error.partial.content, 'Hello');
			assert.equal(error.partial.reasoning, null);
			assert.equal(error.partial.stopped, true);
			assert.deepEqual(error.partial.toolCalls, []);
			return true;
		},
	);
	const thought = createStreamState();
	pushStreamLine(thought, 'data: {"choices":[{"delta":{"reasoning_content":"Look"}}]}');
	const stalled = streamFailure(thought, 'The server stopped sending a reply.');
	assert.ok(stalled instanceof ReplyStoppedError);
	assert.equal(stalled.partial.content, null);
	assert.equal(stalled.partial.reasoning, 'Look');
	assert.equal(stalled.partial.stopped, true);
	const empty = streamFailure(createStreamState(), 'gone');
	assert.equal(empty instanceof ReplyStoppedError, false);
	assert.equal(empty.message, 'gone');

	const whole = createStreamState();
	const body = '{\n  "choices": [{"message": {"content": "Hi", "tool_calls": [{"id": "call-9", "function": {"name": "links", "arguments": "{}"}}]}}]\n}\n';
	for (const line of body.split('\n')) pushStreamLine(whole, line);
	assert.equal(whole.sawEvent, false);
	const message = finishStream(whole, body);
	assert.equal(message.content, 'Hi');
	assert.equal(message.toolCalls[0]?.name, 'links');

	assert.throws(() => finishStream(createStreamState(), 'not json'), /could not be read/);
	assert.throws(() => finishStream(createStreamState(), '{"error":{"message":"over quota"}}'), /over quota/);
	const done = createStreamState();
	pushStreamLine(done, 'data: [DONE]');
	assert.throws(() => finishStream(done, ''), /empty reply/);
});

test('partial text stays untrimmed until the reply finishes', () => {
	const state = createStreamState();
	assert.equal(pushStreamLine(state, 'data: {"choices":[{"delta":{"content":"  Hi"}}]}'), true);
	assert.equal(state.content, '  Hi');
	pushStreamLine(state, 'data: {"choices":[{"delta":{"content":"  "}}]}');
	assert.equal(finishStream(state, '').content, 'Hi');
});

test('a line split inside a character stays intact', () => {
	const bytes = new TextEncoder().encode('data: €\nnext');
	const cut = 7;
	const first = takeStreamLines(bytes.subarray(0, cut), false);
	assert.deepEqual(first.lines, []);
	const merged = new Uint8Array(first.rest.length + (bytes.length - cut));
	merged.set(first.rest, 0);
	merged.set(bytes.subarray(cut), first.rest.length);
	const second = takeStreamLines(merged, false);
	assert.deepEqual(second.lines, ['data: €']);
	assert.equal(new TextDecoder().decode(second.rest), 'next');
	const crlf = takeStreamLines(new TextEncoder().encode('data: a\r\n'), true);
	assert.deepEqual(crlf.lines, ['data: a']);
});

test('elapsed time reads as minutes and seconds', () => {
	assert.equal(formatElapsed(0), '0:00');
	assert.equal(formatElapsed(-50), '0:00');
	assert.equal(formatElapsed(4000), '0:04');
	assert.equal(formatElapsed(65000), '1:05');
	assert.equal(formatElapsed(3605000), '60:05');
});
