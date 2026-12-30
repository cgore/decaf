import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	contextForListedModel,
	emptyListedModelFilter,
	emptyListedModelSort,
	filterListedModels,
	listedModelColumns,
	lmStudioModelUrls,
	mergeLmStudioModels,
	modelContextLabel,
	nextListedModelSort,
	parseLmStudioModels,
	parseModelList,
	parseOpenAiModels,
	sortListedModels,
} from './model-list';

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

test('a Gab model list keeps the context window and capabilities', () => {
	const models = parseOpenAiModels({
		data: [{
			id: 'arya',
			owned_by: 'gab-ai',
			capabilities: { text: true, function_calling: true, image_input: true },
			context_window: 1048576,
		}],
	});
	assert.equal(models[0]?.context, 1048576);
	assert.equal(models[0]?.tools, true);
	assert.equal(models[0]?.vision, true);
	assert.equal(models[0]?.kind, 'text');
	assert.equal(models[0]?.publisher, 'gab-ai');
});

test('LM Studio native lists prefer the loaded window', () => {
	const v0 = parseLmStudioModels({
		data: [{
			id: 'qwen4-35b-a3b-uncensored@q4_k_m',
			type: 'vlm',
			publisher: 'AtomicChat',
			quantization: 'Q4_K_M',
			state: 'loaded',
			max_context_length: 1048576,
			loaded_context_length: 131072,
			capabilities: ['tool_use'],
		}],
	});
	assert.equal(v0[0]?.loaded, true);
	assert.equal(v0[0]?.context, 131072);
	assert.equal(v0[0]?.maxContext, 1048576);
	assert.equal(v0[0]?.tools, true);
	assert.equal(v0[0]?.vision, true);
	assert.equal(modelContextLabel(v0[0]!), '131072 / 1048576');

	const v1 = parseLmStudioModels({
		models: [{
			key: 'qwen/qwen4-35b-a3b',
			display_name: 'Qwen4 35B A3B',
			type: 'llm',
			publisher: 'qwen',
			quantization: { name: 'Q4_K_M' },
			size_bytes: 36981194598,
			loaded_instances: [],
			max_context_length: 1048576,
			capabilities: { vision: true, trained_for_tool_use: true },
			variants: ['qwen/qwen4-35b-a3b@q4_k_m'],
			selected_variant: 'qwen/qwen4-35b-a3b@q4_k_m',
		}, {
			key: 'qwen4-35b-a3b-uncensored@q4_k_m',
			display_name: 'Qwen4 35B A3B Uncensored AD',
			loaded_instances: [{ id: 'qwen4-35b-a3b-uncensored@q4_k_m', config: { context_length: 131072 } }],
			max_context_length: 1048576,
			capabilities: { vision: true, trained_for_tool_use: true },
		}],
	});
	assert.equal(v1.find((model) => model.id === 'qwen/qwen4-35b-a3b')?.name, 'Qwen4 35B A3B');
	assert.equal(v1.find((model) => model.id === 'qwen/qwen4-35b-a3b@q4_k_m')?.context, 1048576);
	assert.equal(v1.find((model) => model.id === 'qwen4-35b-a3b-uncensored@q4_k_m')?.context, 131072);
	assert.equal(v1.find((model) => model.id === 'qwen4-35b-a3b-uncensored@q4_k_m')?.loaded, true);
});

test('a native LM Studio list fills the OpenAI ids', () => {
	const listed = parseOpenAiModels({
		data: [
			{ id: 'qwen/qwen3.8-27b', owned_by: 'organization_owner' },
			{ id: 'missing-model', owned_by: 'organization_owner' },
		],
	});
	const native = parseLmStudioModels({
		data: [{
			id: 'qwen/qwen3.8-27b',
			type: 'vlm',
			quantization: 'Q4_K_M',
			state: 'not-loaded',
			max_context_length: 262144,
			capabilities: ['tool_use'],
		}],
	});
	const merged = mergeLmStudioModels(listed, native);
	assert.equal(merged[0]?.context, 262144);
	assert.equal(merged[0]?.quantization, 'Q4_K_M');
	assert.equal(merged[0]?.loaded, false);
	assert.equal(merged[1]?.context, null);
	assert.deepEqual(listedModelColumns(merged), { state: true, context: true, size: true, caps: true, machine: false });
	const copies = mergeLmStudioModels(listed.slice(0, 1), [
		{ ...native[0]!, machine: 'Habakkuk', deviceId: 'habakkuk' },
		{ ...native[0]!, machine: 'Parbar', deviceId: 'parbar' },
	]);
	assert.deepEqual(copies.map((model) => model.machine), ['Habakkuk', 'Parbar']);
	assert.equal(contextForListedModel(merged[0], 32768), 262144);
	assert.equal(contextForListedModel(merged[1], 32768), 32768);
});

test('model search keeps loaded models first and matches the query', () => {
	const models = sortListedModels([
		{ id: 'alpha', name: 'Alpha', publisher: null, kind: 'llm', loaded: false, context: 8192, maxContext: 8192, quantization: 'Q4_K_M', sizeBytes: null, tools: true, vision: null, instanceId: null, loadId: 'alpha', machine: null, deviceId: null },
		{ id: 'beta', name: 'Beta Vision', publisher: 'qwen', kind: 'vlm', loaded: true, context: 131072, maxContext: 262144, quantization: null, sizeBytes: null, tools: true, vision: true, instanceId: 'beta', loadId: 'beta', machine: 'Parbar', deviceId: 'parbar' },
	]);
	assert.equal(models[0]?.id, 'beta');
	assert.deepEqual(filterListedModels(models, { ...emptyListedModelFilter(), model: 'vision qwen' }).map((model) => model.id), ['beta']);
	assert.deepEqual(filterListedModels(models, { ...emptyListedModelFilter(), model: 'missing' }), []);
	assert.deepEqual(filterListedModels(models, { ...emptyListedModelFilter(), state: 'loaded' }).map((model) => model.id), ['beta']);
	assert.deepEqual(filterListedModels(models, { ...emptyListedModelFilter(), state: 'unloaded' }).map((model) => model.id), ['alpha']);
	assert.deepEqual(filterListedModels(models, { ...emptyListedModelFilter(), context: '200000' }).map((model) => model.id), ['beta']);
	assert.deepEqual(filterListedModels(models, { ...emptyListedModelFilter(), context: '32k' }).map((model) => model.id), ['beta']);
	assert.deepEqual(filterListedModels(models, { ...emptyListedModelFilter(), size: 'q4' }).map((model) => model.id), ['alpha']);
	assert.deepEqual(filterListedModels(models, { ...emptyListedModelFilter(), vision: true }).map((model) => model.id), ['beta']);
	assert.deepEqual(filterListedModels(models, { ...emptyListedModelFilter(), tools: true, vision: true }).map((model) => model.id), ['beta']);
	assert.deepEqual(filterListedModels(models, { ...emptyListedModelFilter(), machine: 'parbar' }).map((model) => model.id), ['beta']);
	assert.deepEqual(filterListedModels(models, { ...emptyListedModelFilter(), model: 'alpha', machine: 'parbar' }), []);
	assert.deepEqual(lmStudioModelUrls('http://localhost:1234/v1'), [
		'http://localhost:1234/api/v1/models',
		'http://localhost:1234/api/v0/models',
	]);
});

test('column sort orders the model table and a third click restores loaded first', () => {
	const models = [
		{ id: 'zeta', name: 'Zeta', publisher: null, kind: 'llm', loaded: false, context: 8192, maxContext: 8192, quantization: 'Q8_0', sizeBytes: 8_000_000_000, tools: false, vision: false, instanceId: null, loadId: 'zeta', machine: 'Parbar', deviceId: 'parbar' },
		{ id: 'alpha', name: 'Alpha', publisher: null, kind: 'llm', loaded: true, context: 32768, maxContext: 131072, quantization: 'Q4_K_M', sizeBytes: 4_000_000_000, tools: true, vision: false, instanceId: 'alpha', loadId: 'alpha', machine: 'Habakkuk', deviceId: 'habakkuk' },
		{ id: 'beta', name: 'Beta', publisher: null, kind: 'vlm', loaded: false, context: null, maxContext: null, quantization: null, sizeBytes: null, tools: true, vision: true, instanceId: null, loadId: 'beta', machine: null, deviceId: null },
	];
	assert.deepEqual(sortListedModels(models).map((model) => model.id), ['alpha', 'zeta', 'beta']);
	assert.deepEqual(sortListedModels(models, { column: 'model', direction: 'asc' }).map((model) => model.id), ['alpha', 'beta', 'zeta']);
	assert.deepEqual(sortListedModels(models, { column: 'model', direction: 'desc' }).map((model) => model.id), ['zeta', 'beta', 'alpha']);
	assert.deepEqual(sortListedModels(models, { column: 'state', direction: 'asc' }).map((model) => model.id), ['alpha', 'zeta', 'beta']);
	assert.deepEqual(sortListedModels(models, { column: 'context', direction: 'asc' }).map((model) => model.id), ['zeta', 'alpha', 'beta']);
	assert.deepEqual(sortListedModels(models, { column: 'context', direction: 'desc' }).map((model) => model.id), ['alpha', 'zeta', 'beta']);
	assert.deepEqual(sortListedModels(models, { column: 'size', direction: 'asc' }).map((model) => model.id), ['alpha', 'zeta', 'beta']);
	assert.deepEqual(sortListedModels(models, { column: 'caps', direction: 'desc' }).map((model) => model.id), ['beta', 'alpha', 'zeta']);
	assert.deepEqual(sortListedModels(models, { column: 'machine', direction: 'asc' }).map((model) => model.id), ['alpha', 'zeta', 'beta']);
	const filtered = filterListedModels(models, { ...emptyListedModelFilter(), machine: 'a' });
	assert.deepEqual(sortListedModels(filtered, { column: 'model', direction: 'asc' }).map((model) => model.id), ['alpha', 'zeta']);
	assert.deepEqual(nextListedModelSort(emptyListedModelSort(), 'size'), { column: 'size', direction: 'asc' });
	assert.deepEqual(nextListedModelSort({ column: 'size', direction: 'asc' }, 'size'), { column: 'size', direction: 'desc' });
	assert.deepEqual(nextListedModelSort({ column: 'size', direction: 'desc' }, 'size'), emptyListedModelSort());
	assert.deepEqual(nextListedModelSort({ column: 'size', direction: 'desc' }, 'model'), { column: 'model', direction: 'asc' });
});
