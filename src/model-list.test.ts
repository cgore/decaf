import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseModelList } from './model-list';

test('an OpenAI model list keeps the ids in order', () => {
	assert.deepEqual(parseModelList({
		data: [
			{ id: 'qwen2.5-coder' },
			{ id: '  qwen2.5-coder  ' },
			{ id: 'llama-3.1' },
			{ id: '' },
			{ name: 'skipped' },
		],
	}), ['qwen2.5-coder', 'llama-3.1']);
	assert.deepEqual(parseModelList(null), []);
	assert.deepEqual(parseModelList({ data: 'nope' }), []);
});
