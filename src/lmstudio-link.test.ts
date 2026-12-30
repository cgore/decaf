import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	attachLmLinkMachines,
	collapseListedModels,
	isLoopbackLmStudioUrl,
	modelOnSeveralMachines,
	parseLmLinkLoaded,
	parseLmLinkModels,
	parseLmLinkStatus,
	parseLmsJson,
} from './lmstudio-link';
import type { ListedModel } from './model-list';

function model(id: string, sizeBytes: number | null = null): ListedModel {
	return {
		id,
		name: id,
		publisher: null,
		kind: 'llm',
		loaded: false,
		context: 8192,
		maxContext: 8192,
		quantization: 'Q4_K_M',
		sizeBytes,
		tools: true,
		vision: null,
		instanceId: null,
		loadId: id,
		machine: null,
		deviceId: null,
	};
}

test('LM Link status names this computer and each peer', () => {
	const status = parseLmLinkStatus({
		deviceIdentifier: 'habakkuk',
		deviceName: 'Habakkuk',
		peers: [
			{ deviceIdentifier: 'parbar', deviceName: 'Parbar', status: 'connected' },
			{ deviceIdentifier: 'oci', deviceName: 'OCI-GOREC', status: 'connected' },
		],
	});
	assert.equal(status?.localName, 'Habakkuk');
	assert.deepEqual(status?.devices.map((device) => device.name), ['Habakkuk', 'Parbar', 'OCI-GOREC']);
	assert.equal(isLoopbackLmStudioUrl('http://localhost:1234/v1'), true);
	assert.equal(isLoopbackLmStudioUrl('http://127.0.0.1:1234/v1'), true);
	assert.equal(isLoopbackLmStudioUrl('http://192.168.1.8:1234/v1'), false);
});

test('the same model on two machines stays two rows with those names', () => {
	const status = parseLmLinkStatus({
		deviceIdentifier: 'habakkuk',
		deviceName: 'Habakkuk',
		peers: [{ deviceIdentifier: 'parbar', deviceName: 'Parbar' }],
	});
	assert.ok(status);
	const listed = parseLmLinkModels([
		{ modelKey: 'qwen/qwen4-35b-a3b', deviceIdentifier: null, sizeBytes: 10, format: 'gguf', quantization: { name: 'Q4_K_M' } },
		{ modelKey: 'qwen/qwen4-35b-a3b', deviceIdentifier: 'parbar', sizeBytes: 10, format: 'gguf', quantization: { name: 'Q4_K_M' } },
	]);
	const attached = attachLmLinkMachines(
		[model('qwen/qwen4-35b-a3b', 10), model('qwen/qwen4-35b-a3b', 10)],
		listed,
		status,
		parseLmLinkLoaded([{ modelKey: 'qwen/qwen4-35b-a3b', identifier: 'qwen/qwen4-35b-a3b', deviceIdentifier: 'parbar', contextLength: 4096 }]),
	);
	assert.equal(attached[0]?.machine, 'Habakkuk');
	assert.equal(attached[0]?.deviceId, 'habakkuk');
	assert.equal(attached[0]?.loaded, false);
	assert.equal(attached[1]?.machine, 'Parbar');
	assert.equal(attached[1]?.loaded, true);
	assert.equal(attached[1]?.context, 4096);
	assert.equal(modelOnSeveralMachines(attached, 'qwen/qwen4-35b-a3b'), true);
	assert.equal(collapseListedModels(attached).length, 1);
	assert.deepEqual(parseLmsJson('note\n[{"modelKey":"a"}]'), [{ modelKey: 'a' }]);
});
