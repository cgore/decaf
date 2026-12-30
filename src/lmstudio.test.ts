import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	isLmStudioBaseUrl,
	lmStudioLoadBody,
	lmStudioLoadUrl,
	lmStudioUnloadBody,
	lmStudioUnloadUrl,
	loadContextForModel,
	parseLmStudioLoad,
	parseLmStudioUnload,
} from './lmstudio';
import { parseLmStudioChatModels } from './model-list';

test('LM Studio load and unload stay on the native REST paths', () => {
	assert.equal(isLmStudioBaseUrl('http://localhost:1234/v1'), true);
	assert.equal(isLmStudioBaseUrl('http://127.0.0.1:1234/v1'), true);
	assert.equal(isLmStudioBaseUrl('https://gab.ai/v1'), false);
	assert.equal(isLmStudioBaseUrl('http://localhost:8080/v1'), false);
	assert.equal(lmStudioLoadUrl('http://localhost:1234/v1'), 'http://localhost:1234/api/v1/models/load');
	assert.equal(lmStudioUnloadUrl('http://localhost:1234/v1'), 'http://localhost:1234/api/v1/models/unload');
	assert.deepEqual(lmStudioLoadBody('qwen/qwen3.8-27b', 32768), {
		model: 'qwen/qwen3.8-27b',
		echo_load_config: true,
		context_length: 32768,
	});
	assert.deepEqual(lmStudioLoadBody('qwen/qwen3.8-27b', null), {
		model: 'qwen/qwen3.8-27b',
		echo_load_config: true,
	});
	assert.deepEqual(lmStudioUnloadBody('qwen4-35b-a3b-uncensored@q4_k_m'), {
		instance_id: 'qwen4-35b-a3b-uncensored@q4_k_m',
	});
	assert.equal(loadContextForModel({ context: 131072 }, 32768), 32768);
	assert.equal(loadContextForModel({ context: 131072 }, null), 131072);
});

test('a load reply keeps the instance and the echoed window', () => {
	assert.deepEqual(parseLmStudioLoad({
		instance_id: 'openai/gpt-oss-20b',
		status: 'loaded',
		load_config: { context_length: 16384 },
	}), { instanceId: 'openai/gpt-oss-20b', context: 16384 });
	assert.equal('error' in parseLmStudioLoad({ error: { message: 'not found' } }), true);
	assert.deepEqual(parseLmStudioUnload({ instance_id: 'openai/gpt-oss-20b' }), { instanceId: 'openai/gpt-oss-20b' });
});

test('an LM Studio chat list keeps one row per model and leaves embeddings out', () => {
	const models = parseLmStudioChatModels({
		models: [{
			key: 'qwen/qwen3.8-27b',
			display_name: 'Qwen3.8 27B',
			type: 'llm',
			loaded_instances: [],
			max_context_length: 262144,
			capabilities: { vision: true, trained_for_tool_use: true },
			variants: ['qwen/qwen3.8-27b@q4_k_m'],
			selected_variant: 'qwen/qwen3.8-27b@q4_k_m',
		}, {
			key: 'text-embedding-nomic-embed-text-v1.5',
			display_name: 'Nomic Embed',
			type: 'embedding',
			loaded_instances: [],
			max_context_length: 2048,
		}, {
			key: 'qwen4-35b-a3b-uncensored@q4_k_m',
			display_name: 'Qwen4 35B A3B Uncensored AD',
			type: 'llm',
			loaded_instances: [{ id: 'qwen4-35b-a3b-uncensored@q4_k_m', config: { context_length: 131072 } }],
			max_context_length: 1048576,
		}],
	});
	assert.deepEqual(models.map((model) => model.id), ['qwen/qwen3.8-27b', 'qwen4-35b-a3b-uncensored@q4_k_m']);
	assert.equal(models[0]?.loaded, false);
	assert.equal(models[0]?.loadId, 'qwen/qwen3.8-27b');
	assert.equal(models[1]?.loaded, true);
	assert.equal(models[1]?.instanceId, 'qwen4-35b-a3b-uncensored@q4_k_m');
	assert.equal(models[1]?.context, 131072);
});

test('an LM Studio chat list keeps the same model once for each machine copy', () => {
	const models = parseLmStudioChatModels({
		models: [{
			key: 'qwen/qwen4-35b-a3b',
			display_name: 'Qwen4 35B A3B',
			type: 'llm',
			loaded_instances: [],
			max_context_length: 1048576,
		}, {
			key: 'qwen/qwen4-35b-a3b',
			display_name: 'Qwen4 35B A3B',
			type: 'llm',
			loaded_instances: [],
			max_context_length: 1048576,
		}],
	});
	assert.equal(models.length, 2);
	assert.equal(models[0]?.id, 'qwen/qwen4-35b-a3b');
	assert.equal(models[1]?.id, 'qwen/qwen4-35b-a3b');
});
