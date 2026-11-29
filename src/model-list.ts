// OpenAI-compatible GET /v1/models. LM Studio lists the models it has loaded.

export function parseModelList(json: unknown): string[] {
	if (!json || typeof json !== 'object') return [];
	const data = (json as { data?: unknown }).data;
	if (!Array.isArray(data)) return [];
	const ids: string[] = [];
	for (const item of data) {
		if (!item || typeof item !== 'object') continue;
		const id = (item as { id?: unknown }).id;
		if (typeof id !== 'string') continue;
		const trimmed = id.trim();
		if (trimmed && !ids.includes(trimmed)) ids.push(trimmed);
	}
	return ids;
}
