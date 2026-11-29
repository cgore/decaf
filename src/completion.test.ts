import assert from 'node:assert/strict';
import { test } from 'node:test';
import { assistantApiMessage, parseAssistantMessage, toolApiMessage } from './completion';

test('a tool call with no text is a reply', () => {
	const message = parseAssistantMessage({
		choices: [{
			message: {
				role: 'assistant',
				content: null,
				tool_calls: [{ id: 'call-1', type: 'function', function: { name: 'read_note', arguments: '{"path":"A.md"}' } }],
			},
		}],
	});
	assert.equal(message.content, null);
	assert.equal(message.refusal, null);
	assert.equal(message.toolCalls.length, 1);
	assert.equal(message.toolCalls[0]?.name, 'read_note');
	assert.equal(message.toolCalls[0]?.arguments, '{"path":"A.md"}');
});

test('object arguments and a legacy function call are kept', () => {
	const modern = parseAssistantMessage({
		choices: [{ message: { tool_calls: [{ function: { name: 'search', arguments: { query: 'list' } } }] } }],
	});
	assert.equal(modern.toolCalls[0]?.id, 'call-1');
	assert.equal(modern.toolCalls[0]?.arguments, '{"query":"list"}');
	const legacy = parseAssistantMessage({
		choices: [{ message: { content: ' ', function_call: { name: 'links', arguments: '{"path":"A.md"}' } } }],
	});
	assert.equal(legacy.content, null);
	assert.equal(legacy.toolCalls[0]?.name, 'links');
});

test('a refusal is returned and text parts are joined', () => {
	const refused = parseAssistantMessage({ choices: [{ message: { refusal: ' no ', content: 'hidden' } }] });
	assert.equal(refused.refusal, 'no');
	const parts = parseAssistantMessage({ choices: [{ message: { content: [{ text: 'Hello' }, ' there'] } }] });
	assert.equal(parts.content, 'Hello there');
	assert.equal(parseAssistantMessage({}).content, null);
});

test('tool messages round-trip into the next request', () => {
	const assistant = assistantApiMessage({
		content: null,
		refusal: null,
		toolCalls: [{ id: '1', name: 'read_note', arguments: '{}' }],
	});
	assert.equal(assistant.role, 'assistant');
	assert.equal(assistant.content, '');
	assert.equal(assistant.tool_calls?.[0]?.function.name, 'read_note');
	const tool = toolApiMessage({ id: '1', name: 'read_note', arguments: '{}' }, 'body');
	assert.equal(tool.role, 'tool');
	assert.equal(tool.tool_call_id, '1');
	assert.equal(tool.content, 'body');
});
