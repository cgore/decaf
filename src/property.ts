// One frontmatter property. The body and the other keys stay as they are.

import { normalizeNewlines } from './note-text';

export interface PropertyChange {
	text: string;
	summary: string;
}

export function setNoteProperty(markdown: string, name: string, value: string | null): PropertyChange | { error: string } {
	const key = propertyName(name);
	if ('error' in key) return key;
	const text = normalizeNewlines(markdown);
	const document = splitFrontmatter(text);
	const inner = document.inner;
	const found = inner === null ? null : findProperty(inner.split('\n'), key.name);
	if (value === null) {
		if (!found || inner === null) return { error: `That note has no ${key.name}.` };
		const nextInner = removeLines(inner.split('\n'), found.start, found.end);
		const summary = `Clear ${found.key}. It was ${found.display}.`;
		return { text: joinFrontmatter(nextInner, document.body), summary };
	}
	const scalar = yamlScalar(value);
	const line = `${found?.key ?? key.name}: ${scalar}`;
	if (found && found.raw === line) return { error: `${found.key} is already ${found.display}.` };
	const summary = found ? `Set ${found.key} from ${found.display} to ${shownValue(value)}.` : `Set ${key.name} to ${shownValue(value)}.`;
	if (inner === null) return { text: joinFrontmatter(line, document.body), summary };
	const lines = inner.split('\n');
	const nextInner = found ? replaceLines(lines, found.start, found.end, [line]) : appendLine(lines, line);
	return { text: joinFrontmatter(nextInner, document.body), summary };
}

function propertyName(raw: string): { name: string } | { error: string } {
	const name = raw.trim();
	if (!name) return { error: 'Name a property.' };
	if (name.includes('\n') || name.includes(':')) return { error: 'A property name has no colon or line break.' };
	if (/^(tags|tag)$/i.test(name)) return { error: 'Change tags with set_tags.' };
	if (name === 'position') return { error: 'Name a property.' };
	return { name };
}

function shownValue(value: string): string {
	const text = value.replace(/\s+/g, ' ').trim();
	if (!text) return 'empty';
	return text.length > 80 ? `${text.slice(0, 80)}…` : text;
}

function yamlScalar(value: string): string {
	if (value === '') return '""';
	if (/[\n\r:#{}[\],&*!|>'"%@`]|^\s|\s$/.test(value)) return JSON.stringify(value);
	if (/^(true|false|null|yes|no|on|off)$/i.test(value)) return JSON.stringify(value);
	if (/^-?\d/.test(value)) return JSON.stringify(value);
	if (/^[-?]/.test(value)) return JSON.stringify(value);
	return value;
}

interface FoundProperty {
	key: string;
	start: number;
	end: number;
	raw: string;
	display: string;
}

function findProperty(lines: readonly string[], name: string): FoundProperty | null {
	const wanted = name.toLowerCase();
	for (let index = 0; index < lines.length; index += 1) {
		const line = lines[index] ?? '';
		if (/^\s/.test(line)) continue;
		const colon = line.indexOf(':');
		if (colon <= 0) continue;
		const key = line.slice(0, colon).trim();
		if (key.toLowerCase() !== wanted) continue;
		let end = index + 1;
		const rest = line.slice(colon + 1);
		const marker = rest.trim();
		if (marker === '' || marker === '|' || marker === '>' || marker === '|-' || marker === '>-') {
			while (end < lines.length && /^\s+\S/.test(lines[end] ?? '')) end += 1;
		} else if (marker.startsWith('[') && count(marker, '[') > count(marker, ']')) {
			while (end < lines.length && count(lines.slice(index, end).join('\n'), '[') > count(lines.slice(index, end).join('\n'), ']')) end += 1;
		}
		const raw = lines.slice(index, end).join('\n');
		return { key, start: index, end, raw, display: displayValue(rest, lines.slice(index + 1, end)) };
	}
	return null;
}

function displayValue(rest: string, more: readonly string[]): string {
	const inline = rest.trim();
	if (more.length === 0) return shownValue(unquote(inline));
	const block = more.map((line) => line.trim().replace(/^-\s+/, '')).join(', ');
	return shownValue(block || inline);
}

function unquote(value: string): string {
	if (value.length >= 2 && ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))) {
		try {
			return value.startsWith('"') ? JSON.parse(value) as string : value.slice(1, -1);
		} catch {
			return value.slice(1, -1);
		}
	}
	return value;
}

function removeLines(lines: readonly string[], start: number, end: number): string {
	return [...lines.slice(0, start), ...lines.slice(end)].join('\n').replace(/^\n+|\n+$/g, '');
}

function replaceLines(lines: readonly string[], start: number, end: number, next: readonly string[]): string {
	return [...lines.slice(0, start), ...next, ...lines.slice(end)].join('\n').replace(/\n+$/g, '');
}

function appendLine(lines: readonly string[], line: string): string {
	const kept = lines.join('\n').replace(/\n+$/g, '');
	return kept ? `${kept}\n${line}` : line;
}

function splitFrontmatter(markdown: string): { inner: string | null; body: string } {
	if (!markdown.startsWith('---\n')) return { inner: null, body: markdown };
	const end = markdown.indexOf('\n---', 4);
	if (end < 0) return { inner: null, body: markdown };
	let bodyStart = end + 4;
	if (markdown[bodyStart] === '\n') bodyStart += 1;
	return { inner: markdown.slice(4, end), body: markdown.slice(bodyStart) };
}

function joinFrontmatter(inner: string, body: string): string {
	if (!inner.trim()) return body;
	const gap = body.startsWith('\n') || body.length === 0 ? '\n' : '\n\n';
	return `---\n${inner}\n---${gap}${body}`;
}

function count(text: string, mark: string): number {
	return text.split(mark).length - 1;
}
