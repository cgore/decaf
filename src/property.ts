// Frontmatter properties. The body and the other keys stay as they are.

import { normalizeNewlines } from './note-text';

export interface PropertyChange {
	text: string;
	summary: string;
}

export type PropertyKind = 'text' | 'number' | 'checkbox' | 'date';

export interface PropertyEdit {
	name: string;
	clear: boolean;
	value: string | null;
	add: readonly string[];
	remove: readonly string[];
	kind: PropertyKind;
}

export const PROPERTY_EDIT_LIMIT = 20;

export function renameNoteProperty(markdown: string, from: string, to: string): PropertyChange | { error: string } {
	if (isTagKey(from) || isTagKey(to)) return { error: 'Change tags with rename_tag.' };
	const source = propertyName(from);
	if ('error' in source) return source;
	const target = propertyName(to);
	if ('error' in target) return target;
	if (source.name === target.name) return { error: 'Those are the same property.' };
	const text = normalizeNewlines(markdown);
	const document = splitFrontmatter(text);
	if (document.inner === null) return { error: `That note has no ${source.name}.` };
	const lines = document.inner.split('\n');
	const found = findProperty(lines, source.name);
	if (!found) return { error: `That note has no ${source.name}.` };
	const occupied = findProperty(lines, target.name);
	if (occupied && occupied.start !== found.start) return { error: `${occupied.key} is already set.` };
	const block = found.raw.split('\n');
	const first = block[0] ?? '';
	const colon = first.indexOf(':');
	block[0] = `${target.name}${first.slice(colon)}`;
	const summary = `Rename ${found.key} to ${target.name}.`;
	return { text: joinFrontmatter(replaceLines(lines, found.start, found.end, block), document.body), summary };
}

function isTagKey(raw: string): boolean {
	return /^(tags|tag)$/i.test(raw.trim());
}

export function replaceNotePropertyValue(markdown: string, property: string, from: string, to: string): PropertyChange | { error: string } {
	if (isTagKey(property)) return { error: 'Change tags with set_tags.' };
	const key = propertyName(property);
	if ('error' in key) return key;
	if (from.includes('\n') || to.includes('\n')) return { error: 'A value is one line.' };
	const source = from.replace(/\s+/g, ' ').trim();
	const target = to.replace(/\s+/g, ' ').trim();
	if (!source) return { error: 'Name a value.' };
	if (source.toLowerCase() === target.toLowerCase()) return { error: 'Those are the same value.' };
	const text = normalizeNewlines(markdown);
	const document = splitFrontmatter(text);
	if (document.inner === null) return { error: `That note has no ${key.name}.` };
	const lines = document.inner.split('\n');
	const found = findProperty(lines, key.name);
	if (!found) return { error: `That note has no ${key.name}.` };
	const read = propertyItems(found);
	if ('error' in read) return { error: `That note's ${found.key} is not ${source}.` };
	const wanted = source.toLowerCase();
	if (!read.list) {
		const current = read.items[0] ?? '';
		if (read.items.length !== 1 || comparable(current) !== wanted) return { error: `That note's ${found.key} is not ${source}.` };
		const line = `${found.key}: ${yamlScalar(target)}`;
		if (line === found.raw) return { error: `${found.key} is already ${target || 'empty'}.` };
		const summary = `Change ${found.key} from ${source} to ${shownValue(target)}.`;
		return { text: joinFrontmatter(replaceLines(lines, found.start, found.end, [line]), document.body), summary };
	}
	if (!read.items.some((item) => comparable(item) === wanted)) return { error: `That note's ${found.key} is not ${source}.` };
	const next: string[] = [];
	const seen = new Set<string>();
	for (const item of read.items) {
		const value = comparable(item) === wanted ? target : item;
		const id = comparable(value);
		if (!id || seen.has(id)) continue;
		seen.add(id);
		next.push(value);
	}
	const rendered = renderList(found.key, next);
	if (rendered.join('\n') === found.raw) return { error: `${found.key} is already ${target || 'empty'}.` };
	const summary = `Change ${found.key} from ${source} to ${shownValue(target)}.`;
	return { text: joinFrontmatter(replaceLines(lines, found.start, found.end, rendered), document.body), summary };
}

export function setNoteProperty(markdown: string, name: string, value: string | null): PropertyChange | { error: string } {
	return setNoteProperties(markdown, [{ name, clear: value === null, value, add: [], remove: [], kind: 'text' }]);
}

export function setNoteProperties(markdown: string, edits: readonly PropertyEdit[]): PropertyChange | { error: string } {
	if (edits.length === 0) return { error: 'Name a property.' };
	if (edits.length > PROPERTY_EDIT_LIMIT) return { error: `Pass at most ${PROPERTY_EDIT_LIMIT} properties.` };
	const seen = new Set<string>();
	for (const edit of edits) {
		const key = propertyName(edit.name);
		if ('error' in key) return key;
		const id = key.name.toLowerCase();
		if (seen.has(id)) return { error: `Name ${key.name} once.` };
		seen.add(id);
	}
	let text = markdown;
	const summaries: string[] = [];
	for (const edit of edits) {
		const changed = applyPropertyEdit(text, edit);
		if ('error' in changed) return changed;
		text = changed.text;
		summaries.push(changed.summary);
	}
	return { text, summary: summaries.join(' ') };
}

export function propertyEdits(args: Record<string, unknown>): { edits: PropertyEdit[] } | { error: string } {
	if (args.changes !== undefined) return editsFromChanges(args);
	const edit = oneEdit(args);
	if ('error' in edit) return edit;
	return { edits: [edit] };
}

function editsFromChanges(args: Record<string, unknown>): { edits: PropertyEdit[] } | { error: string } {
	if (singleFieldSet(args)) return { error: 'Pass one property, or pass changes.' };
	if (!isUnknownList(args.changes)) return { error: 'Pass changes as a list.' };
	if (args.changes.length === 0) return { error: 'Name a property.' };
	if (args.changes.length > PROPERTY_EDIT_LIMIT) return { error: `Pass at most ${PROPERTY_EDIT_LIMIT} properties.` };
	const edits: PropertyEdit[] = [];
	for (const item of args.changes) {
		if (!isRecord(item)) return { error: 'Pass changes as a list of properties.' };
		const edit = oneEdit(item);
		if ('error' in edit) return edit;
		edits.push(edit);
	}
	return { edits };
}

function singleFieldSet(args: Record<string, unknown>): boolean {
	if (typeof args.name === 'string' && args.name.trim()) return true;
	if (typeof args.value === 'string') return true;
	if (typeof args.kind === 'string' && args.kind.trim()) return true;
	if (args.clear === true) return true;
	const add = readStrings(args.add);
	const remove = readStrings(args.remove);
	return (add !== null && add.some((item) => item.trim().length > 0)) || (remove !== null && remove.some((item) => item.trim().length > 0));
}

function oneEdit(args: Record<string, unknown>): PropertyEdit | { error: string } {
	const name = typeof args.name === 'string' ? args.name : '';
	if (!name.trim()) return { error: 'Name a property.' };
	const kind = readKind(args.kind);
	if ('error' in kind) return kind;
	const clear = args.clear === true || args.clear === 'true';
	const read = readValue(args.value);
	if ('error' in read) return read;
	const add = readStrings(args.add);
	const remove = readStrings(args.remove);
	if (add === null || remove === null) return { error: 'Pass list items as text.' };
	return { name, clear, value: read.value, add, remove, kind: kind.kind };
}

function readKind(value: unknown): { kind: PropertyKind } | { error: string } {
	if (value === undefined || value === null || value === '') return { kind: 'text' };
	if (typeof value !== 'string') return { error: 'A kind is text, number, checkbox, or date.' };
	const text = value.trim().toLowerCase();
	if (text === '') return { kind: 'text' };
	if (text === 'text' || text === 'number' || text === 'checkbox' || text === 'date') return { kind: text };
	return { error: 'A kind is text, number, checkbox, or date.' };
}

function readValue(value: unknown): { value: string | null } | { error: string } {
	if (value === undefined || value === null) return { value: null };
	if (typeof value !== 'string') return { error: 'Pass the value as text.' };
	return { value };
}

function readStrings(value: unknown): string[] | null {
	if (value === undefined || value === null) return [];
	if (typeof value === 'string') return [value];
	if (!isUnknownList(value)) return null;
	const items: string[] = [];
	for (const item of value) {
		if (typeof item !== 'string') return null;
		items.push(item);
	}
	return items;
}

function applyPropertyEdit(markdown: string, edit: PropertyEdit): PropertyChange | { error: string } {
	const key = propertyName(edit.name);
	if ('error' in key) return key;
	const adds = cleanItems(edit.add);
	const removes = cleanItems(edit.remove);
	if ('error' in adds) return adds;
	if ('error' in removes) return removes;
	const hasList = adds.items.length > 0 || removes.items.length > 0;
	const hasValue = edit.value !== null;
	if (edit.clear && (hasValue || hasList)) return { error: 'Pass a value, or clear the property.' };
	if (hasValue && hasList) return { error: 'Pass a value, or add and remove list items.' };
	if (hasList && edit.kind !== 'text') return { error: 'A list item is text.' };
	if (!edit.clear && !hasValue && !hasList) return { error: 'Pass a value, or clear the property.' };
	const text = normalizeNewlines(markdown);
	const document = splitFrontmatter(text);
	const inner = document.inner;
	const found = inner === null ? null : findProperty(inner.split('\n'), key.name);
	if (edit.clear) {
		if (!found || inner === null) return { error: `That note has no ${key.name}.` };
		const nextInner = removeLines(inner.split('\n'), found.start, found.end);
		return { text: joinFrontmatter(nextInner, document.body), summary: `Clear ${found.key}. It was ${found.display}.` };
	}
	if (hasList) return applyListEdit(document, found, key.name, adds.items, removes.items);
	const written = typedScalar(edit.value ?? '', edit.kind);
	if ('error' in written) return written;
	const line = `${found?.key ?? key.name}: ${written.text}`;
	if (found && found.raw === line) return { error: `${found.key} is already ${found.display}.` };
	const summary = found ? `Set ${found.key} from ${found.display} to ${written.shown}.` : `Set ${key.name} to ${written.shown}.`;
	if (inner === null) return { text: joinFrontmatter(line, document.body), summary };
	const lines = inner.split('\n');
	const nextInner = found ? replaceLines(lines, found.start, found.end, [line]) : appendLine(lines, line);
	return { text: joinFrontmatter(nextInner, document.body), summary };
}

function applyListEdit(
	document: { inner: string | null; body: string },
	found: FoundProperty | null,
	name: string,
	add: readonly string[],
	remove: readonly string[],
): PropertyChange | { error: string } {
	let current: string[] = [];
	if (found) {
		const read = propertyItems(found);
		if ('error' in read) return read;
		current = read.items;
	} else if (remove.length > 0 && add.length === 0) {
		return { error: `That note has no ${name}.` };
	}
	const next = mergeItems(current, add, remove);
	if (sameItems(current, next)) {
		if (add.length > 0 && remove.length > 0) return { error: 'Those items are already set, and the items to remove are absent.' };
		if (add.length > 0) return { error: `${found?.key ?? name} already has those items.` };
		return { error: `${found?.key ?? name} does not have those items.` };
	}
	const key = found?.key ?? name;
	const rendered = renderList(key, next);
	const summary = listSummary(key, add, remove);
	if (document.inner === null) return { text: joinFrontmatter(rendered.join('\n'), document.body), summary };
	const lines = document.inner.split('\n');
	const nextInner = found ? replaceLines(lines, found.start, found.end, rendered) : appendLine(lines, rendered.join('\n'));
	return { text: joinFrontmatter(nextInner, document.body), summary };
}

function cleanItems(values: readonly string[]): { items: string[] } | { error: string } {
	const items: string[] = [];
	const seen = new Set<string>();
	for (const value of values) {
		if (value.includes('\n')) return { error: 'A list item is one line.' };
		const text = value.trim();
		if (!text) continue;
		const key = comparable(text);
		if (seen.has(key)) continue;
		seen.add(key);
		items.push(text);
	}
	return { items };
}

function mergeItems(current: readonly string[], add: readonly string[], remove: readonly string[]): string[] {
	const dropping = new Set(remove.map((item) => comparable(item)));
	const next = current.filter((item) => !dropping.has(comparable(item)));
	const seen = new Set(next.map((item) => comparable(item)));
	for (const item of add) {
		const key = comparable(item);
		if (seen.has(key)) continue;
		seen.add(key);
		next.push(item);
	}
	return next;
}

function sameItems(left: readonly string[], right: readonly string[]): boolean {
	if (left.length !== right.length) return false;
	return left.every((item, index) => comparable(item) === comparable(right[index] ?? ''));
}

function listSummary(name: string, add: readonly string[], remove: readonly string[]): string {
	const added = joinLabels(add);
	const removed = joinLabels(remove);
	if (added && removed) return `Add ${added} to ${name} and remove ${removed}.`;
	if (added) return `Add ${added} to ${name}.`;
	return `Remove ${removed} from ${name}.`;
}

function joinLabels(items: readonly string[]): string {
	if (items.length === 0) return '';
	if (items.length === 1) return items[0] ?? '';
	if (items.length === 2) return `${items[0]} and ${items[1]}`;
	return `${items.slice(0, -1).join(', ')}, and ${items[items.length - 1] ?? ''}`;
}

function renderList(key: string, items: readonly string[]): string[] {
	if (items.length === 0) return [`${key}: []`];
	return [`${key}:`, ...items.map((item) => `  - ${yamlScalar(item)}`)];
}

function propertyItems(found: FoundProperty): { items: string[]; list: boolean } | { error: string } {
	const lines = found.raw.split('\n');
	const first = lines[0] ?? '';
	const colon = first.indexOf(':');
	const rest = colon < 0 ? '' : first.slice(colon + 1);
	const more = lines.slice(1);
	const marker = rest.trim();
	if (/^[|>][+-]?$/.test(marker) || marker.startsWith('{')) return { error: 'That property is not a list.' };
	if (marker.startsWith('[')) {
		const flow = parseFlowList(more.length > 0 && !marker.endsWith(']') ? [marker, ...more.map((line) => line.trim())].join(' ') : marker);
		if (!flow) return { error: 'That property is not a list.' };
		return { items: flow, list: true };
	}
	if (marker === '') {
		if (more.length === 0) return { items: [], list: false };
		if (more.every((line) => /^\s+-\s/.test(line) || /^\s+-$/.test(line))) return { items: more.map(listItemText).filter((item) => item.length > 0), list: true };
		return { error: 'That property is not a list.' };
	}
	if (more.length > 0) return { error: 'That property is not a list.' };
	const scalar = unquote(marker);
	return { items: scalar ? [scalar] : [], list: false };
}

function listItemText(line: string): string {
	return unquote(line.replace(/^\s*-\s?/, '').trim());
}

function parseFlowList(text: string): string[] | null {
	const body = text.trim();
	if (!body.startsWith('[') || !body.endsWith(']')) return null;
	const inner = body.slice(1, -1).trim();
	if (!inner) return [];
	const items: string[] = [];
	let current = '';
	let quote: '"' | "'" | null = null;
	for (const ch of inner) {
		if (quote) {
			current += ch;
			if (ch === quote) quote = null;
			continue;
		}
		if (ch === '"' || ch === "'") {
			quote = ch;
			current += ch;
			continue;
		}
		if (ch === '[' || ch === ']' || ch === '{' || ch === '}') return null;
		if (ch === ',') {
			items.push(unquote(current.trim()));
			current = '';
			continue;
		}
		current += ch;
	}
	if (quote) return null;
	items.push(unquote(current.trim()));
	return items.filter((item) => item.length > 0);
}

function typedScalar(value: string, kind: PropertyKind): { text: string; shown: string } | { error: string } {
	if (kind === 'text') return { text: yamlScalar(value), shown: shownValue(value) };
	const trimmed = value.trim();
	if (kind === 'number') {
		if (!/^-?\d+(\.\d+)?$/.test(trimmed)) return { error: 'Pass a number.' };
		const number = Number(trimmed);
		if (!Number.isFinite(number)) return { error: 'Pass a number.' };
		const shown = String(number);
		return { text: shown, shown };
	}
	if (kind === 'checkbox') {
		const flag = trimmed.toLowerCase();
		if (flag !== 'true' && flag !== 'false') return { error: 'A checkbox is true or false.' };
		return { text: flag, shown: flag };
	}
	if (!isIsoDate(trimmed)) return { error: 'A date is YYYY-MM-DD.' };
	return { text: trimmed, shown: trimmed };
}

function isIsoDate(value: string): boolean {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
	if (!match) return false;
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	const date = new Date(Date.UTC(year, month - 1, day));
	return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function comparable(value: string): string {
	return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isUnknownList(value: unknown): value is readonly unknown[] {
	return Array.isArray(value);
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
