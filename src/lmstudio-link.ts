// LM Link machine names. The HTTP model list repeats a model once per
// machine and leaves the machine off. `lms ls --json` names the device,
// and `lms link status --json` turns that id into a name.

import type { ListedModel } from './model-list';

export interface LmLinkDevice {
	id: string;
	name: string;
}

export interface LmLinkStatus {
	localId: string | null;
	localName: string | null;
	devices: LmLinkDevice[];
}

export interface LmLinkModel {
	modelKey: string;
	deviceId: string | null;
	sizeBytes: number | null;
	format: string | null;
	quantization: string | null;
}

export interface LmLinkLoaded {
	modelKey: string;
	identifier: string | null;
	deviceId: string | null;
	context: number | null;
}

export function isLoopbackLmStudioUrl(baseUrl: string): boolean {
	try {
		const host = new URL(baseUrl.trim()).hostname.toLowerCase();
		return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
	} catch {
		return false;
	}
}

export function parseLmLinkStatus(json: unknown): LmLinkStatus | null {
	const root = asRecord(json);
	if (!root) return null;
	const localId = text(root.deviceIdentifier);
	const localName = text(root.deviceName);
	const devices: LmLinkDevice[] = [];
	if (localId && localName) devices.push({ id: localId, name: localName });
	if (isUnknownList(root.peers)) {
		for (const peer of root.peers) {
			const record = asRecord(peer);
			const id = text(record?.deviceIdentifier);
			const name = text(record?.deviceName);
			if (id && name && !devices.some((device) => device.id === id)) devices.push({ id, name });
		}
	}
	if (!localId && devices.length === 0) return null;
	return { localId, localName, devices };
}

export function parseLmLinkModels(json: unknown): LmLinkModel[] {
	if (!isUnknownList(json)) return [];
	const models: LmLinkModel[] = [];
	for (const item of json) {
		const record = asRecord(item);
		const modelKey = text(record?.modelKey);
		if (!record || !modelKey) continue;
		models.push({
			modelKey,
			deviceId: text(record.deviceIdentifier),
			sizeBytes: positive(record.sizeBytes),
			format: text(record.format),
			quantization: quantizationName(record.quantization),
		});
	}
	return models;
}

export function parseLmLinkLoaded(json: unknown): LmLinkLoaded[] {
	if (!isUnknownList(json)) return [];
	const loaded: LmLinkLoaded[] = [];
	for (const item of json) {
		const record = asRecord(item);
		const modelKey = text(record?.modelKey) ?? text(record?.identifier);
		if (!record || !modelKey) continue;
		loaded.push({
			modelKey,
			identifier: text(record.identifier),
			deviceId: text(record.deviceIdentifier),
			context: positive(record.contextLength),
		});
	}
	return loaded;
}

export function attachLmLinkMachines(
	models: readonly ListedModel[],
	listed: readonly LmLinkModel[],
	status: LmLinkStatus,
	loaded: readonly LmLinkLoaded[] | null,
): ListedModel[] {
	const unused = listed.map((model) => ({ model, used: false }));
	const names = new Map(status.devices.map((device) => [device.id, device.name]));
	return models.map((model) => {
		const match = takeMatch(unused, model);
		if (!match) return model;
		const deviceId = match.deviceId ?? status.localId;
		const machine = deviceId ? names.get(deviceId) ?? status.localName : status.localName;
		const next: ListedModel = { ...model, deviceId, machine: machine ?? null };
		if (!loaded) return next;
		const instance = loaded.find((item) => loadedHere(item, next, status.localId));
		if (!instance) return { ...next, loaded: false, instanceId: null };
		return {
			...next,
			loaded: true,
			instanceId: instance.identifier ?? next.instanceId ?? next.id,
			context: instance.context ?? next.context,
		};
	});
}

export function collapseListedModels(models: readonly ListedModel[]): ListedModel[] {
	const kept: ListedModel[] = [];
	for (const model of models) {
		if (!kept.some((seen) => seen.id === model.id)) kept.push(model);
	}
	return kept;
}

export function modelOnSeveralMachines(models: readonly ListedModel[], id: string): boolean {
	const devices = new Set<string>();
	for (const model of models) {
		if (model.id !== id || !model.deviceId) continue;
		devices.add(model.deviceId);
	}
	return devices.size > 1;
}

export function listedModelRowKey(model: ListedModel): string {
	return `${model.id}\n${model.deviceId ?? ''}`;
}

export function parseLmsJson(textValue: string): unknown {
	const trimmed = textValue.trim();
	const start = trimmed.search(/[[{]/);
	if (start < 0) return null;
	try {
		return JSON.parse(trimmed.slice(start)) as unknown;
	} catch {
		return null;
	}
}

function takeMatch(unused: { model: LmLinkModel; used: boolean }[], model: ListedModel): LmLinkModel | null {
	let best: { model: LmLinkModel; used: boolean } | null = null;
	let bestScore = -1;
	for (const entry of unused) {
		if (entry.used || entry.model.modelKey !== model.id) continue;
		const score = matchScore(entry.model, model);
		if (score > bestScore) {
			best = entry;
			bestScore = score;
		}
	}
	if (!best) return null;
	best.used = true;
	return best.model;
}

function matchScore(listed: LmLinkModel, model: ListedModel): number {
	let score = 0;
	if (listed.sizeBytes !== null && listed.sizeBytes === model.sizeBytes) score += 4;
	if (listed.format && model.kind && listed.format === model.kind) score += 1;
	if (listed.quantization && model.quantization && listed.quantization === model.quantization) score += 2;
	if (listed.format && listed.format === modelFormat(model)) score += 2;
	return score;
}

function modelFormat(model: ListedModel): string | null {
	return model.kind === 'gguf' || model.kind === 'mlx' || model.kind === 'safetensors' ? model.kind : null;
}

function loadedHere(item: LmLinkLoaded, model: ListedModel, localId: string | null): boolean {
	const sameModel = item.modelKey === model.id || item.identifier === model.id || item.modelKey === model.loadId;
	if (!sameModel) return false;
	const deviceId = item.deviceId ?? localId;
	return deviceId !== null && deviceId === model.deviceId;
}

function quantizationName(value: unknown): string | null {
	if (typeof value === 'string') return text(value);
	return text(asRecord(value)?.name);
}

function positive(value: unknown): number | null {
	return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 ? value : null;
}

function text(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const trimmed = value.trim();
	return trimmed ? trimmed : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
	return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function isUnknownList(value: unknown): value is readonly unknown[] {
	return Array.isArray(value);
}
