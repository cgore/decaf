// A Bases file outline. The YAML is already parsed. Nothing here talks to Obsidian.

import { CONTEXT_LIMIT, capText } from './context';

export const BASE_LIMIT = 40;

export function formatBase(data: unknown, limit = BASE_LIMIT): string {
	if (!data || typeof data !== 'object' || Array.isArray(data)) return 'That base could not be read.';
	const record = data as Record<string, unknown>;
	const sections: string[] = [];
	const filters = filterLines(record.filters);
	if (filters.length > 0) sections.push(capped('Filters:', filters, limit, 'filters'));
	const formulas = objectKeys(record.formulas).map((name) => `- ${name}`);
	if (formulas.length > 0) sections.push(capped('Formulas:', formulas, limit, 'formulas'));
	const properties = objectKeys(record.properties).map((name) => `- ${name}`);
	if (properties.length > 0) sections.push(capped('Properties:', properties, limit, 'properties'));
	const summaries = objectKeys(record.summaries).map((name) => `- ${name}`);
	if (summaries.length > 0) sections.push(capped('Summaries:', summaries, limit, 'summaries'));
	const views = viewLines(record.views);
	if (views.length > 0) sections.push(capped('Views:', views, limit, 'views'));
	if (sections.length === 0) return 'This base has no filters or properties.';
	return sections.join('\n');
}

export function formatBaseFile(data: unknown, text: string, limit = CONTEXT_LIMIT): string {
	const outline = formatBase(data);
	const body = text.length > limit ? `${capText(text, limit)}\n\nThe file was truncated.` : text;
	return `${outline}\n\n${body.length > 0 ? body : '(empty file)'}`;
}

function capped(title: string, lines: string[], limit: number, noun: string): string {
	const shown = lines.slice(0, limit);
	const out = [title, ...shown];
	if (lines.length > shown.length) out.push(`${lines.length - shown.length} more ${noun} are not listed.`);
	return out.join('\n');
}

function objectKeys(value: unknown): string[] {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return [];
	return Object.keys(value as Record<string, unknown>);
}

function filterLines(value: unknown, indent = ''): string[] {
	if (typeof value === 'string') {
		const text = value.replace(/\s+/g, ' ').trim();
		return text ? [`${indent}- ${text}`] : [];
	}
	if (Array.isArray(value)) {
		const lines: string[] = [];
		for (const item of value) lines.push(...filterLines(item, indent));
		return lines;
	}
	if (!value || typeof value !== 'object') return [];
	const record = value as Record<string, unknown>;
	const key = (['and', 'or', 'not'] as const).find((name) => name in record);
	if (!key) return [];
	const lines = [`${indent}- ${key}`];
	const children = record[key];
	const nested = Array.isArray(children) ? children : [children];
	for (const child of nested) lines.push(...filterLines(child, `${indent}  `));
	return lines;
}

function viewLines(value: unknown): string[] {
	if (!Array.isArray(value)) return [];
	const lines: string[] = [];
	for (const item of value) {
		if (!item || typeof item !== 'object' || Array.isArray(item)) continue;
		const view = item as { name?: unknown; type?: unknown };
		const type = typeof view.type === 'string' && view.type.trim() ? view.type.trim() : 'view';
		const name = typeof view.name === 'string' && view.name.trim() ? view.name.trim() : 'Untitled';
		lines.push(`- ${name} (${type})`);
	}
	return lines;
}
