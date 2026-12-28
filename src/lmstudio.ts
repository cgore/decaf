// LM Studio native REST helpers. Chat still uses /v1/chat/completions so
// Decaf can send tools and the full transcript.

export function lmStudioOrigin(baseUrl: string): string | null {
	try {
		const url = new URL(baseUrl.trim());
		if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
		return url.origin;
	} catch {
		return null;
	}
}

// LM Studio's default server port. An older compatible account on that
// port becomes an LM Studio account, and keeps its id, name, and model.
export function isLmStudioBaseUrl(baseUrl: string): boolean {
	try {
		const url = new URL(baseUrl.trim());
		if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
		const port = url.port || (url.protocol === 'https:' ? '443' : '80');
		return port === '1234';
	} catch {
		return false;
	}
}

export function lmStudioLoadUrl(baseUrl: string): string | null {
	const origin = lmStudioOrigin(baseUrl);
	return origin ? `${origin}/api/v1/models/load` : null;
}

export function lmStudioUnloadUrl(baseUrl: string): string | null {
	const origin = lmStudioOrigin(baseUrl);
	return origin ? `${origin}/api/v1/models/unload` : null;
}

export function lmStudioLoadBody(model: string, context: number | null): { model: string; echo_load_config: true; context_length?: number } {
	const body: { model: string; echo_load_config: true; context_length?: number } = {
		model: model.trim(),
		echo_load_config: true,
	};
	if (context !== null && Number.isSafeInteger(context) && context > 0) body.context_length = context;
	return body;
}

export function lmStudioUnloadBody(instanceId: string): { instance_id: string } {
	return { instance_id: instanceId.trim() };
}

export function parseLmStudioLoad(json: unknown): { instanceId: string; context: number | null } | { error: string } {
	const record = asRecord(json);
	const instanceId = text(record?.instance_id);
	if (!instanceId) return { error: apiError(json) ?? 'LM Studio did not load that model.' };
	const config = asRecord(record?.load_config);
	return { instanceId, context: positive(config?.context_length) };
}

export function parseLmStudioUnload(json: unknown): { instanceId: string } | { error: string } {
	const instanceId = text(asRecord(json)?.instance_id);
	if (!instanceId) return { error: apiError(json) ?? 'LM Studio did not unload that model.' };
	return { instanceId };
}

export function loadContextForModel(listed: { context: number | null } | undefined, stored: number | null): number | null {
	return stored ?? listed?.context ?? null;
}

function apiError(json: unknown): string | null {
	const record = asRecord(json);
	if (!record) return null;
	if (typeof record.error === 'string' && record.error.trim()) return record.error.trim();
	const nested = asRecord(record.error);
	return text(nested?.message);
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
