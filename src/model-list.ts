// OpenAI-compatible GET /v1/models, plus the extra fields some servers add.
// LM Studio's native list has the loaded window, size, and capabilities.

import { parseContext } from './models';

export interface ListedModel {
	id: string;
	name: string | null;
	publisher: string | null;
	kind: string | null;
	loaded: boolean | null;
	context: number | null;
	maxContext: number | null;
	quantization: string | null;
	sizeBytes: number | null;
	tools: boolean | null;
	vision: boolean | null;
	instanceId: string | null;
	loadId: string | null;
	machine: string | null;
	deviceId: string | null;
}

export interface ListedModelColumns {
	state: boolean;
	context: boolean;
	size: boolean;
	caps: boolean;
	machine: boolean;
}

export interface ListedModelFilter {
	model: string;
	state: '' | 'loaded' | 'unloaded';
	context: string;
	size: string;
	tools: boolean;
	vision: boolean;
	machine: string;
}

export type ListedModelSortColumn = 'model' | 'state' | 'context' | 'size' | 'caps' | 'machine';

export interface ListedModelSort {
	column: ListedModelSortColumn | '';
	direction: 'asc' | 'desc';
}

export function parseModelList(json: unknown): string[] {
	return parseOpenAiModels(json).map((model) => model.id);
}

export function parseOpenAiModels(json: unknown): ListedModel[] {
	const root = asRecord(json);
	const data = root?.data;
	if (!isUnknownList(data)) return [];
	const models: ListedModel[] = [];
	for (const item of data) {
		const model = openAiModel(item);
		if (model && !models.some((seen) => seen.id === model.id)) models.push(model);
	}
	return models;
}

export function parseLmStudioModels(json: unknown): ListedModel[] {
	const root = asRecord(json);
	if (!root) return [];
	if (isUnknownList(root.models)) return parseLmStudioV1(root.models);
	if (isUnknownList(root.data)) return parseLmStudioV0(root.data);
	return [];
}

// One row per downloaded chat model. Embeddings and decision models stay out.
export function parseLmStudioChatModels(json: unknown): ListedModel[] {
	const root = asRecord(json);
	if (!root) return [];
	if (isUnknownList(root.models)) return parseLmStudioV1Chat(root.models);
	if (isUnknownList(root.data)) return parseLmStudioV0(root.data).filter(isChatModel);
	return [];
}

export function mergeLmStudioModels(listed: readonly ListedModel[], native: readonly ListedModel[]): ListedModel[] {
	const merged: ListedModel[] = [];
	for (const model of listed) {
		const copies = native.filter((item) => item.id === model.id);
		if (copies.length === 0) merged.push(model);
		else for (const copy of copies) merged.push(mergeModel(model, copy));
	}
	return merged;
}

export function sortListedModels(models: readonly ListedModel[], sort: ListedModelSort = emptyListedModelSort()): ListedModel[] {
	const copy = [...models];
	if (!sort.column) return copy.sort((left, right) => Number(right.loaded === true) - Number(left.loaded === true));
	const sign = sort.direction === 'desc' ? -1 : 1;
	return copy.sort((left, right) => compareListedColumn(left, right, sort.column, sign));
}

export function emptyListedModelFilter(): ListedModelFilter {
	return { model: '', state: '', context: '', size: '', tools: false, vision: false, machine: '' };
}

export function emptyListedModelSort(): ListedModelSort {
	return { column: '', direction: 'asc' };
}

export function nextListedModelSort(sort: ListedModelSort, column: ListedModelSortColumn): ListedModelSort {
	if (sort.column !== column) return { column, direction: 'asc' };
	if (sort.direction === 'asc') return { column, direction: 'desc' };
	return emptyListedModelSort();
}

export function filterListedModels(models: readonly ListedModel[], filter: ListedModelFilter): ListedModel[] {
	return models.filter((model) => modelMatchesFilter(model, filter));
}

export function listedModelColumns(models: readonly ListedModel[]): ListedModelColumns {
	return {
		state: models.some((model) => model.loaded !== null),
		context: models.some((model) => model.context !== null),
		size: models.some((model) => model.sizeBytes !== null || model.quantization !== null),
		caps: models.some((model) => model.tools !== null || model.vision !== null),
		machine: models.some((model) => model.machine !== null),
	};
}

export function listedModelCapChoices(models: readonly ListedModel[]): { tools: boolean; vision: boolean } {
	return {
		tools: models.some((model) => model.tools !== null),
		vision: models.some((model) => model.vision !== null),
	};
}

export function listedModelById(models: readonly ListedModel[], id: string): ListedModel | undefined {
	const trimmed = id.trim();
	return models.find((model) => model.id === trimmed);
}

export function contextForListedModel(model: ListedModel | undefined, previous: number | null): number | null {
	return model?.context ?? previous;
}

export function lmStudioModelUrls(baseUrl: string): string[] {
	try {
		const url = new URL(baseUrl.trim());
		if (url.protocol !== 'http:' && url.protocol !== 'https:') return [];
		return [`${url.origin}/api/v1/models`, `${url.origin}/api/v0/models`];
	} catch {
		return [];
	}
}

export function modelContextLabel(model: ListedModel): string {
	if (model.context === null) return '';
	if (model.maxContext !== null && model.maxContext !== model.context) return `${model.context} / ${model.maxContext}`;
	return String(model.context);
}

export function modelSizeLabel(model: ListedModel): string {
	const parts: string[] = [];
	if (model.quantization) parts.push(model.quantization);
	if (model.sizeBytes !== null) parts.push(sizeLabel(model.sizeBytes));
	return parts.join(' · ');
}

export function modelCapsLabel(model: ListedModel): string {
	const parts: string[] = [];
	if (model.tools === true) parts.push('Tools');
	if (model.vision === true) parts.push('Vision');
	return parts.join(' · ');
}

export function modelStateLabel(model: ListedModel): string {
	if (model.loaded === true) return 'Loaded';
	if (model.loaded === false) return 'Not loaded';
	return '';
}

function openAiModel(value: unknown): ListedModel | null {
	const record = asRecord(value);
	const id = text(record?.id);
	if (!record || !id) return null;
	const caps = asRecord(record.capabilities);
	const loadedContext = positive(record.loaded_context_length);
	const maxContext = firstPositive(record.max_context_length, record.context_window, record.context_length, record.max_model_len);
	const loaded = record.state === 'loaded' ? true : record.state === 'not-loaded' ? false : null;
	return {
		id,
		name: text(record.display_name) ?? text(record.name),
		publisher: text(record.owned_by) ?? text(record.publisher),
		kind: text(record.type) ?? gabKind(caps),
		loaded,
		context: loadedContext ?? maxContext,
		maxContext,
		quantization: quantizationName(record.quantization),
		sizeBytes: positive(record.size_bytes),
		tools: flag(caps?.function_calling) ?? flag(caps?.trained_for_tool_use) ?? capabilityFlag(record.capabilities, 'tool_use'),
		vision: flag(caps?.image_input) ?? flag(caps?.vision) ?? (text(record.type) === 'vlm' ? true : null),
		instanceId: loaded === true ? id : null,
		loadId: id,
		machine: null,
		deviceId: null,
	};
}

function parseLmStudioV1(items: readonly unknown[]): ListedModel[] {
	const models: ListedModel[] = [];
	for (const item of items) {
		const record = asRecord(item);
		if (!record) continue;
		const key = text(record.key);
		const loaded = firstLoaded(record.loaded_instances);
		const loadedId = text(loaded?.id);
		const id = loadedId ?? key;
		if (!id) continue;
		const caps = asRecord(record.capabilities);
		const config = asRecord(loaded?.config);
		const loadedContext = positive(config?.context_length);
		const maxContext = positive(record.max_context_length);
		const model: ListedModel = {
			id,
			name: text(record.display_name),
			publisher: text(record.publisher),
			kind: text(record.type),
			loaded: loaded !== null,
			context: loadedContext ?? maxContext,
			maxContext,
			quantization: quantizationName(record.quantization),
			sizeBytes: positive(record.size_bytes),
			tools: flag(caps?.trained_for_tool_use),
			vision: flag(caps?.vision),
			instanceId: loadedId,
			loadId: key ?? id,
			machine: null,
			deviceId: null,
		};
		// The same key can appear once per LM Link machine. Keep each row.
		models.push(model);
		if (key && key !== id) pushNative(models, { ...model, id: key });
		const variant = text(record.selected_variant);
		if (variant && variant !== id && variant !== key) pushNative(models, { ...model, id: variant });
		if (isUnknownList(record.variants)) {
			for (const entry of record.variants) {
				const variantId = text(entry);
				if (variantId && variantId !== id && variantId !== key) pushNative(models, { ...model, id: variantId });
			}
		}
	}
	return models;
}

function parseLmStudioV1Chat(items: readonly unknown[]): ListedModel[] {
	const models: ListedModel[] = [];
	for (const item of items) {
		const record = asRecord(item);
		if (!record) continue;
		const key = text(record.key);
		if (!key) continue;
		const kind = text(record.type);
		if (kind === 'embedding' || kind === 'decision') continue;
		const loaded = firstLoaded(record.loaded_instances);
		const loadedId = text(loaded?.id);
		const caps = asRecord(record.capabilities);
		const config = asRecord(loaded?.config);
		const loadedContext = positive(config?.context_length);
		const maxContext = positive(record.max_context_length);
		// The same key can appear once per LM Link machine. Keep each row.
		models.push({
			id: key,
			name: text(record.display_name),
			publisher: text(record.publisher),
			kind,
			loaded: loaded !== null,
			context: loadedContext ?? maxContext,
			maxContext,
			quantization: quantizationName(record.quantization),
			sizeBytes: positive(record.size_bytes),
			tools: flag(caps?.trained_for_tool_use),
			vision: flag(caps?.vision),
			instanceId: loadedId,
			loadId: key,
			machine: null,
			deviceId: null,
		});
	}
	return models;
}

function parseLmStudioV0(items: readonly unknown[]): ListedModel[] {
	const models: ListedModel[] = [];
	for (const item of items) {
		const model = openAiModel(item);
		if (!model) continue;
		const record = asRecord(item);
		const loaded = record?.state === 'loaded';
		const loadedContext = positive(record?.loaded_context_length);
		const maxContext = positive(record?.max_context_length) ?? model.maxContext;
		pushNative(models, {
			...model,
			kind: text(record?.type) ?? model.kind,
			loaded: record?.state === 'loaded' || record?.state === 'not-loaded' ? loaded : model.loaded,
			context: (loaded ? loadedContext : null) ?? maxContext ?? model.context,
			maxContext,
			vision: model.vision ?? (text(record?.type) === 'vlm' ? true : null),
			instanceId: loaded ? model.id : null,
			loadId: model.id,
			machine: null,
			deviceId: null,
		});
	}
	return models;
}

function mergeModel(listed: ListedModel, native: ListedModel): ListedModel {
	return {
		id: listed.id,
		name: native.name ?? listed.name,
		publisher: native.publisher ?? listed.publisher,
		kind: native.kind ?? listed.kind,
		loaded: native.loaded ?? listed.loaded,
		context: native.context ?? listed.context,
		maxContext: native.maxContext ?? listed.maxContext,
		quantization: native.quantization ?? listed.quantization,
		sizeBytes: native.sizeBytes ?? listed.sizeBytes,
		tools: native.tools ?? listed.tools,
		vision: native.vision ?? listed.vision,
		instanceId: native.instanceId ?? listed.instanceId,
		loadId: native.loadId ?? listed.loadId,
		machine: native.machine ?? listed.machine,
		deviceId: native.deviceId ?? listed.deviceId,
	};
}

function isChatModel(model: ListedModel): boolean {
	return model.kind !== 'embedding' && model.kind !== 'embeddings' && model.kind !== 'decision';
}

function pushNative(models: ListedModel[], model: ListedModel): void {
	if (!models.some((seen) => seen.id === model.id)) models.push(model);
}

function firstLoaded(value: unknown): Record<string, unknown> | null {
	if (!isUnknownList(value)) return null;
	for (const item of value) {
		const record = asRecord(item);
		if (record) return record;
	}
	return null;
}

function gabKind(caps: Record<string, unknown> | null): string | null {
	if (!caps) return null;
	if (caps.embeddings === true) return 'embedding';
	if (caps.text === true) return 'text';
	if (caps.images === true) return 'image';
	return null;
}

function modelMatchesFilter(model: ListedModel, filter: ListedModelFilter): boolean {
	return textMatches(modelColumnText(model), filter.model)
		&& stateMatches(model, filter.state)
		&& contextMatches(model, filter.context)
		&& textMatches(modelSizeLabel(model), filter.size)
		&& (!filter.tools || model.tools === true)
		&& (!filter.vision || model.vision === true)
		&& textMatches(model.machine ?? '', filter.machine);
}

function stateMatches(model: ListedModel, state: ListedModelFilter['state']): boolean {
	if (state === 'loaded') return model.loaded === true;
	if (state === 'unloaded') return model.loaded === false;
	return true;
}

function contextMatches(model: ListedModel, query: string): boolean {
	const minimum = parseContext(query);
	if (minimum === null) return true;
	const window = model.maxContext ?? model.context;
	return window !== null && window >= minimum;
}

function textMatches(textValue: string, query: string): boolean {
	const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
	if (tokens.length === 0) return true;
	const haystack = textValue.toLowerCase();
	return tokens.every((token) => haystack.includes(token));
}

function modelColumnText(model: ListedModel): string {
	return [model.name ?? '', model.id, model.publisher ?? '', model.kind ?? ''].join(' ');
}

function compareListedColumn(left: ListedModel, right: ListedModel, column: ListedModelSortColumn | '', sign: number): number {
	if (column === 'model') {
		return compareNullableText(left.name ?? left.id, right.name ?? right.id, sign)
			|| compareNullableText(left.id, right.id, sign);
	}
	if (column === 'state') return compareNullableNumber(stateRank(left), stateRank(right), sign);
	if (column === 'context') return compareNullableNumber(left.context ?? left.maxContext, right.context ?? right.maxContext, sign);
	if (column === 'size') {
		return compareNullableNumber(left.sizeBytes, right.sizeBytes, sign)
			|| compareNullableText(left.quantization, right.quantization, sign);
	}
	if (column === 'caps') return compareNullableNumber(capsRank(left), capsRank(right), sign);
	if (column === 'machine') return compareNullableText(left.machine, right.machine, sign);
	return 0;
}

function stateRank(model: ListedModel): number | null {
	if (model.loaded === true) return 0;
	if (model.loaded === false) return 1;
	return null;
}

function capsRank(model: ListedModel): number | null {
	if (model.tools === null && model.vision === null) return null;
	return (model.tools === true ? 1 : 0) + (model.vision === true ? 2 : 0);
}

function compareNullableNumber(left: number | null, right: number | null, sign: number): number {
	if (left === null && right === null) return 0;
	if (left === null) return 1;
	if (right === null) return -1;
	return (left - right) * sign;
}

function compareNullableText(left: string | null, right: string | null, sign: number): number {
	const a = left?.trim() ?? '';
	const b = right?.trim() ?? '';
	if (!a && !b) return 0;
	if (!a) return 1;
	if (!b) return -1;
	return a.localeCompare(b, undefined, { sensitivity: 'base' }) * sign;
}

function sizeLabel(bytes: number): string {
	const gb = 1024 * 1024 * 1024;
	const mb = 1024 * 1024;
	if (bytes >= gb) return `${(Math.round((bytes / gb) * 10) / 10).toFixed(1)} GB`;
	if (bytes >= mb) return `${Math.round(bytes / mb)} MB`;
	return `${Math.round(bytes / 1024)} kB`;
}

function quantizationName(value: unknown): string | null {
	if (typeof value === 'string') return text(value);
	return text(asRecord(value)?.name);
}

function capabilityFlag(value: unknown, name: string): boolean | null {
	if (!isUnknownList(value)) return null;
	return value.some((item) => item === name) ? true : null;
}

function flag(value: unknown): boolean | null {
	return typeof value === 'boolean' ? value : null;
}

function firstPositive(...values: unknown[]): number | null {
	for (const value of values) {
		const amount = positive(value);
		if (amount !== null) return amount;
	}
	return null;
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
