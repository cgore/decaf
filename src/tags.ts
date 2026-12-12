// Tag names and the vault tag index. Nothing here talks to Obsidian.

export const TAG_LIST_LIMIT = 200;
export const TAG_NOTE_LIMIT = 40;
export const TAG_FIELD_LIMIT = 12;
export const TAG_RENAME_STEP_LIMIT = 40;
export const TAG_PAGE_LIMIT = 40;

export interface TagCount {
	tag: string;
	notes: number;
}

export function canonicalTag(raw: string): { tag: string } | { error: string } {
	let text = raw.trim();
	if (text.startsWith('#')) text = text.slice(1).trim();
	if (!text) return { error: 'Name a tag.' };
	if (!isTagName(text)) return { error: 'A tag uses letters, numbers, underscores, hyphens, and slashes, and it is not only numbers.' };
	return { tag: text };
}

export function tagKey(tag: string): string {
	return tag.replace(/^#/, '').toLowerCase();
}

export function isTagName(text: string): boolean {
	const parts = text.split('/');
	if (parts.length === 0 || parts.some((part) => part.length === 0)) return false;
	if (!parts.every((part) => /^[\p{L}\p{N}_-]+$/u.test(part))) return false;
	return /[\p{L}_-]/u.test(text);
}

export function tagUnder(tag: string, prefix: string): boolean {
	const key = tagKey(tag);
	const root = tagKey(prefix);
	return key === root || key.startsWith(`${root}/`);
}

export function mergeTagCounts(groups: readonly (readonly string[])[]): TagCount[] {
	const map = new Map<string, TagCount>();
	for (const tags of groups) {
		const seen = new Set<string>();
		for (const raw of tags) {
			const tag = raw.replace(/^#/, '');
			if (!tag) continue;
			const key = tagKey(tag);
			if (seen.has(key)) continue;
			seen.add(key);
			const existing = map.get(key);
			if (existing) existing.notes += 1;
			else map.set(key, { tag, notes: 1 });
		}
	}
	return [...map.values()];
}

export function formatTagList(counts: readonly TagCount[], prefix: string | null, limit = TAG_LIST_LIMIT): string {
	const filtered = (prefix ? counts.filter((item) => tagUnder(item.tag, prefix)) : [...counts]).sort((a, b) => tagKey(a.tag).localeCompare(tagKey(b.tag)));
	if (filtered.length === 0) return prefix ? `No tags under ${prefix}.` : 'No tags.';
	const shown = filtered.slice(0, limit);
	const title = prefix ? `Tags under ${prefix}:` : 'Tags:';
	const lines = shown.map((item) => `- ${item.tag} (${item.notes} ${item.notes === 1 ? 'note' : 'notes'})`);
	const more = filtered.length > shown.length ? `\n${filtered.length - shown.length} more tags are not listed.` : '';
	return `${title}\n${lines.join('\n')}${more}`;
}

export interface TaggedNote {
	path: string;
	tags: readonly string[];
	frontmatter: Record<string, unknown> | null;
}

export interface TagQuery {
	tags: readonly string[];
	untagged: boolean;
	nested: boolean;
	exclude: string | null;
	match: 'any' | 'all';
	all?: boolean;
}

export function noteHasTag(tags: readonly string[], wanted: string, nested: boolean): boolean {
	const root = tagKey(wanted);
	return tags.some((tag) => {
		const key = tagKey(tag);
		return key === root || (nested && key.startsWith(`${root}/`));
	});
}

export function noteMatches(note: TaggedNote, query: TagQuery): boolean {
	if (query.exclude && noteHasTag(note.tags, query.exclude, query.nested)) return false;
	if (query.all) return true;
	if (query.untagged) return note.tags.length === 0;
	if (query.tags.length === 0) return false;
	const has = (tag: string) => noteHasTag(note.tags, tag, query.nested);
	return query.match === 'all' ? query.tags.every(has) : query.tags.some(has);
}

export function formatTaggedNotes(notes: readonly TaggedNote[], query: TagQuery, limit = TAG_NOTE_LIMIT): string {
	const matched = notes.filter((note) => noteMatches(note, query)).sort((a, b) => a.path.localeCompare(b.path));
	const title = taggedTitle(query);
	if (matched.length === 0) return `No notes match. ${title.replace(/:$/, '')}.`;
	const shown = matched.slice(0, limit);
	const lines = [title];
	for (const note of shown) {
		lines.push(`- ${note.path}`);
		for (const field of frontmatterLines(note.frontmatter)) lines.push(field);
	}
	if (matched.length > shown.length) lines.push(`${matched.length - shown.length} more notes match.`);
	return lines.join('\n');
}

export interface NoteTag {
	tag: string;
	where: 'frontmatter' | 'body';
}

export function formatNoteTags(path: string, items: readonly NoteTag[]): string {
	const seen = new Set<string>();
	const rows: NoteTag[] = [];
	for (const item of items) {
		const tag = item.tag.replace(/^#/, '');
		if (!tag) continue;
		const key = `${tagKey(tag)}:${item.where}`;
		if (seen.has(key)) continue;
		seen.add(key);
		rows.push({ tag, where: item.where });
	}
	rows.sort((a, b) => tagKey(a.tag).localeCompare(tagKey(b.tag)) || a.where.localeCompare(b.where));
	if (rows.length === 0) return `No tags on ${path}.`;
	return [`Tags on ${path}:`, ...rows.map((row) => `- ${row.tag} (${row.where})`)].join('\n');
}

function taggedTitle(query: TagQuery): string {
	const exact = query.nested ? '' : ', not its children';
	const excluded = query.exclude ? `, excluding ${query.exclude}` : '';
	if (query.untagged) return `Notes with no tags${excluded}:`;
	const joiner = query.match === 'all' ? ' and ' : ' or ';
	return `Notes tagged ${query.tags.join(joiner)}${exact}${excluded}:`;
}

function frontmatterLines(frontmatter: Record<string, unknown> | null): string[] {
	if (!frontmatter) return [];
	const lines: string[] = [];
	for (const key of Object.keys(frontmatter)) {
		if (key === 'position') continue;
		const value = formatField(frontmatter[key]);
		if (!value) continue;
		lines.push(`  ${key}: ${value}`);
		if (lines.length >= TAG_FIELD_LIMIT) break;
	}
	return lines;
}

function formatField(value: unknown): string {
	let text = '';
	if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') text = String(value);
	else if (Array.isArray(value)) text = value.map((item) => formatField(item)).filter((item) => item.length > 0).join(', ');
	else if (value && typeof value === 'object') text = JSON.stringify(value);
	text = text.replace(/\s+/g, ' ').trim();
	return text.length > 120 ? `${text.slice(0, 117)}…` : text;
}

export interface TagEditRequest {
	add: readonly string[];
	remove: readonly string[];
	nested: boolean;
}

export function renameNoteTags(markdown: string, from: string, to: string, nested: boolean): { text: string; summary: string } | { error: string } {
	const source = canonicalTag(from);
	const target = canonicalTag(to);
	if ('error' in source) return source;
	if ('error' in target) return target;
	if (source.tag === target.tag) return { error: 'Those are the same tag.' };
	return renameNoteTagsMany(markdown, [{ from: source.tag, to: target.tag, nested }]);
}

export function renameNoteTagsMany(markdown: string, steps: readonly TagRenameStep[]): { text: string; summary: string } | { error: string } {
	if (steps.length === 0) return { error: 'Pass a rename.' };
	const text = normalize(markdown);
	const before = documentTags(text);
	let next = text;
	for (const step of steps) {
		if (step.from === step.to) return { error: 'Those are the same tag.' };
		next = rewriteTags(next, (tag) => renamedTag(tag, step.from, step.to, step.nested));
	}
	if (next === text) {
		const first = steps[0];
		if (steps.length === 1 && first) return { error: `That note does not use ${first.from}.` };
		return { error: 'That note does not use those tags.' };
	}
	return { text: next, summary: renameSummary(before, documentTags(next)) };
}

function renamedTag(tag: string, from: string, to: string, nested: boolean): string | undefined {
	const key = tagKey(tag);
	const root = tagKey(from);
	if (key === root) return to;
	if (!nested || !key.startsWith(`${root}/`)) return undefined;
	return `${to}${tag.slice(root.length)}`;
}

function renameSummary(before: readonly string[], after: readonly string[]): string {
	const afterByKey = new Map(after.map((tag) => [tagKey(tag), tag]));
	const beforeByKey = new Map(before.map((tag) => [tagKey(tag), tag]));
	const removed: string[] = [];
	const added: string[] = [];
	const retitledFrom: string[] = [];
	const retitledTo: string[] = [];
	for (const tag of before) {
		const next = afterByKey.get(tagKey(tag));
		if (!next) removed.push(tag);
		else if (next !== tag) {
			retitledFrom.push(tag);
			retitledTo.push(next);
		}
	}
	for (const tag of after) {
		if (!beforeByKey.has(tagKey(tag))) added.push(tag);
	}
	const parts: string[] = [];
	if (removed.length > 0) parts.push(`Rename ${removed.join(', ')} to ${added.join(', ')}.`);
	if (retitledFrom.length > 0) parts.push(`Rename ${retitledFrom.join(', ')} to ${retitledTo.join(', ')}.`);
	return parts.join(' ');
}

function rewriteTags(markdown: string, map: (tag: string) => string | undefined): string {
	const { inner, body } = splitDocument(markdown);
	const nextBody = scanBodyTags(body, (tag) => {
		const next = map(tag);
		return next === undefined || next === tag ? undefined : next;
	});
	if (inner === null) return nextBody;
	const lines = inner.split('\n');
	const keys = parseTagKeys(lines);
	for (const key of keys) key.values = dedupe(key.values.map((tag) => map(tag) ?? tag));
	const aliases = parseAliasKeys(lines);
	const replacements = new Map<number, { end: number; lines: string[] }>();
	for (const key of aliases) {
		if (!applyAliasMap(key, map)) continue;
		replacements.set(key.startLine, { end: key.endLine, lines: renderAliasKey(key) });
	}
	const innerText = replacements.size === 0 ? renderTagKeys(lines, keys) : renderMappedKeys(lines, keys, replacements);
	return `---\n${innerText}\n---\n${nextBody}`;
}

function renderMappedKeys(lines: readonly string[], keys: readonly TagKeyBlock[], aliases: ReadonlyMap<number, { end: number; lines: string[] }>): string {
	const replacements = new Map<number, string[]>();
	const skip = new Set<number>();
	for (const [start, block] of aliases) {
		replacements.set(start, block.lines);
		for (let line = start; line < block.end; line += 1) skip.add(line);
	}
	for (const key of keys) {
		replacements.set(key.startLine, renderTagKey(key));
		for (let line = key.startLine; line < key.endLine; line += 1) skip.add(line);
	}
	const out: string[] = [];
	for (let index = 0; index < lines.length; index += 1) {
		if (replacements.has(index)) out.push(...(replacements.get(index) ?? []));
		if (skip.has(index)) continue;
		out.push(lines[index] ?? '');
	}
	return out.join('\n').replace(/\n+$/, '');
}

export function changeNoteTags(markdown: string, request: TagEditRequest): { text: string; summary: string } | { error: string } {
	const adds = uniqueTags(request.add);
	const removes = uniqueTags(request.remove);
	if ('error' in adds) return adds;
	if ('error' in removes) return removes;
	if (adds.tags.length === 0 && removes.tags.length === 0) return { error: 'Pass a tag to add or remove.' };
	const text = normalize(markdown);
	const before = documentTags(text);
	const next = applyTagEdit(text, adds.tags, removes.tags, request.nested);
	const after = documentTags(next);
	const summary = tagDiffSummary(before, after);
	if (!summary) {
		if (adds.tags.length > 0 && removes.tags.length > 0) return { error: 'Those tags are already set, and the tags to remove are absent.' };
		if (adds.tags.length > 0) return { error: 'That note already has those tags.' };
		return { error: 'That note does not have those tags.' };
	}
	return { text: next, summary };
}

export function tagChangePreview(before: string, after: string, limit = 30): string {
	const oldLines = normalize(before).split('\n');
	const newLines = normalize(after).split('\n');
	let start = 0;
	while (start < oldLines.length && start < newLines.length && oldLines[start] === newLines[start]) start += 1;
	let oldEnd = oldLines.length - 1;
	let newEnd = newLines.length - 1;
	while (oldEnd >= start && newEnd >= start && oldLines[oldEnd] === newLines[newEnd]) {
		oldEnd -= 1;
		newEnd -= 1;
	}
	const lines = [
		...oldLines.slice(start, oldEnd + 1).map((line) => `- ${line}`),
		...newLines.slice(start, newEnd + 1).map((line) => `+ ${line}`),
	];
	if (lines.length === 0) return '(no text change)';
	if (lines.length <= limit) return lines.join('\n');
	return `${lines.slice(0, limit).join('\n')}\n…`;
}

function uniqueTags(values: readonly string[]): { tags: string[] } | { error: string } {
	const tags: string[] = [];
	const seen = new Set<string>();
	for (const value of values) {
		if (!value.trim()) continue;
		const parsed = canonicalTag(value);
		if ('error' in parsed) return parsed;
		const key = tagKey(parsed.tag);
		if (seen.has(key)) continue;
		seen.add(key);
		tags.push(parsed.tag);
	}
	return { tags };
}

function documentTags(markdown: string): string[] {
	const { inner, body } = splitDocument(normalize(markdown));
	const found = new Map<string, string>();
	const remember = (tag: string) => {
		const key = tagKey(tag);
		if (!found.has(key)) found.set(key, tag.replace(/^#/, ''));
	};
	if (inner !== null) {
		for (const key of parseTagKeys(inner.split('\n'))) {
			for (const tag of key.values) remember(tag);
		}
	}
	scanBodyTags(body, (tag) => {
		remember(tag);
		return undefined;
	});
	return [...found.values()];
}

function tagDiffSummary(before: readonly string[], after: readonly string[]): string {
	const beforeKeys = new Map(before.map((tag) => [tagKey(tag), tag]));
	const afterKeys = new Map(after.map((tag) => [tagKey(tag), tag]));
	const added = [...afterKeys.keys()].filter((key) => !beforeKeys.has(key)).map((key) => afterKeys.get(key) ?? key);
	const removed = [...beforeKeys.keys()].filter((key) => !afterKeys.has(key)).map((key) => beforeKeys.get(key) ?? key);
	const parts: string[] = [];
	if (added.length > 0) parts.push(`Add ${added.join(', ')}.`);
	if (removed.length > 0) parts.push(`Remove ${removed.join(', ')}.`);
	return parts.join(' ');
}

function applyTagEdit(markdown: string, add: readonly string[], remove: readonly string[], nested: boolean): string {
	const { inner, body } = splitDocument(markdown);
	const removeKey = (tag: string) => remove.some((item) => {
		const root = tagKey(item);
		const key = tagKey(tag);
		return key === root || (nested && key.startsWith(`${root}/`));
	});
	const nextBody = scanBodyTags(body, (tag) => (removeKey(tag) ? null : undefined));
	const lines = inner === null ? [] : inner.split('\n');
	const keys = inner === null ? [] : parseTagKeys(lines);
	const target = keys.find((key) => key.name === 'tags') ?? keys[0] ?? null;
	for (const key of keys) key.values = key.values.filter((tag) => !removeKey(tag));
	const present = new Set(keys.flatMap((key) => key.values.map((tag) => tagKey(tag))));
	for (const tag of scanKept(nextBody)) present.add(tagKey(tag));
	const additions = add.filter((tag) => !present.has(tagKey(tag)) && !removeKey(tag));
	if (target) target.values.push(...additions);
	else if (additions.length > 0) {
		keys.push({ name: 'tags', startLine: lines.length, endLine: lines.length, style: 'block', indent: '  ', values: [...additions] });
	}
	const nextInner = renderTagKeys(lines, keys);
	if (inner === null) {
		if (nextInner.trim().length === 0) return `${nextBody}`;
		const gap = nextBody.startsWith('\n') || nextBody.length === 0 ? '\n' : '\n\n';
		return `---\n${nextInner}\n---${gap}${nextBody}`;
	}
	return `---\n${nextInner}\n---\n${nextBody}`;
}

interface TagKeyBlock {
	name: 'tags' | 'tag';
	startLine: number;
	endLine: number;
	style: 'block' | 'flow' | 'scalar';
	indent: string;
	values: string[];
}

function renderTagKeys(lines: string[], keys: readonly TagKeyBlock[]): string {
	const replacements = new Map<number, string[]>();
	const skip = new Set<number>();
	for (const key of keys) {
		const rendered = renderTagKey(key);
		replacements.set(key.startLine, rendered);
		for (let line = key.startLine; line < key.endLine; line += 1) skip.add(line);
	}
	const out: string[] = [];
	for (let index = 0; index < lines.length; index += 1) {
		if (replacements.has(index)) out.push(...(replacements.get(index) ?? []));
		if (skip.has(index)) continue;
		out.push(lines[index] ?? '');
	}
	for (const key of keys) {
		if (key.startLine >= lines.length) out.push(...renderTagKey(key));
	}
	return out.join('\n').replace(/\n+$/, '');
}

function renderTagKey(key: TagKeyBlock): string[] {
	const values = dedupe(key.values);
	if (values.length === 0) return [];
	if (key.style === 'flow') return [`${key.name}: [${values.join(', ')}]`];
	if (key.style === 'scalar' && values.length === 1) return [`${key.name}: ${values[0]}`];
	return [`${key.name}:`, ...values.map((value) => `${key.indent}- ${value}`)];
}

function dedupe(values: readonly string[]): string[] {
	const seen = new Set<string>();
	const out: string[] = [];
	for (const value of values) {
		const key = tagKey(value);
		if (seen.has(key)) continue;
		seen.add(key);
		out.push(value);
	}
	return out;
}

interface AliasPiece {
	raw: string;
	tag: string | null;
}

interface AliasKeyBlock {
	name: string;
	startLine: number;
	endLine: number;
	style: 'block' | 'flow' | 'scalar';
	indent: string;
	values: AliasPiece[];
}

function applyAliasMap(key: AliasKeyBlock, map: (tag: string) => string | undefined): boolean {
	let changed = false;
	const next = key.values.map((piece) => {
		if (!piece.tag) return piece;
		const renamed = map(piece.tag);
		if (renamed === undefined || renamed === piece.tag) return piece;
		changed = true;
		return { raw: JSON.stringify(`#${renamed}`), tag: renamed };
	});
	if (!changed) return false;
	key.values = dedupeAliases(next);
	return true;
}

function dedupeAliases(values: readonly AliasPiece[]): AliasPiece[] {
	const seen = new Set<string>();
	const out: AliasPiece[] = [];
	for (const piece of values) {
		const id = piece.tag ? `tag:${tagKey(piece.tag)}` : `raw:${piece.raw}`;
		if (seen.has(id)) continue;
		seen.add(id);
		out.push(piece);
	}
	return out;
}

function renderAliasKey(key: AliasKeyBlock): string[] {
	const tokens = key.values.map((piece) => piece.raw);
	if (key.style === 'flow') return [`${key.name}: [${tokens.join(', ')}]`];
	if (key.style === 'scalar') return [`${key.name}: ${tokens[0] ?? ''}`];
	return [`${key.name}:`, ...tokens.map((token) => `${key.indent}- ${token}`)];
}

function parseAliasKeys(lines: readonly string[]): AliasKeyBlock[] {
	const keys: AliasKeyBlock[] = [];
	for (let index = 0; index < lines.length; index += 1) {
		const line = lines[index] ?? '';
		const match = /^(aliases|alias)\s*:\s*(.*)$/i.exec(line);
		if (!match) continue;
		const colon = line.indexOf(':');
		const name = colon >= 0 ? line.slice(0, colon) : 'aliases';
		const raw = (match[2] ?? '').trim();
		if (raw === '' || raw === '|' || raw === '>') {
			const values: AliasPiece[] = [];
			let indent = '  ';
			let next = index + 1;
			while (next < lines.length && /^\s+-\s+/.test(lines[next] ?? '')) {
				const item = lines[next] ?? '';
				indent = /^(\s+)/.exec(item)?.[1] ?? indent;
				values.push(aliasPiece(item.replace(/^\s+-\s+/, '')));
				next += 1;
			}
			keys.push({ name, startLine: index, endLine: next, style: 'block', indent, values });
			index = next - 1;
			continue;
		}
		if (raw.startsWith('[')) {
			let blob = raw;
			let next = index;
			while (blob.split('[').length > blob.split(']').length && next + 1 < lines.length) {
				next += 1;
				blob += `\n${lines[next] ?? ''}`;
			}
			const inside = blob.replace(/^\s*\[/, '').replace(/\]\s*$/, '');
			keys.push({ name, startLine: index, endLine: next + 1, style: 'flow', indent: '  ', values: splitFlow(inside).map((token) => aliasPiece(token)) });
			index = next;
			continue;
		}
		keys.push({ name, startLine: index, endLine: index + 1, style: 'scalar', indent: '  ', values: [aliasPiece(raw)] });
	}
	return keys;
}

function aliasPiece(token: string): AliasPiece {
	const raw = token.trim();
	return { raw, tag: hashTag(raw) };
}

function hashTag(raw: string): string | null {
	let text = raw.trim();
	if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) text = text.slice(1, -1).trim();
	if (!text.startsWith('#')) return null;
	const parsed = canonicalTag(text);
	if ('error' in parsed) return null;
	return parsed.tag;
}

function splitFlow(inside: string): string[] {
	const parts: string[] = [];
	let current = '';
	let quote: '"' | "'" | null = null;
	for (const ch of inside) {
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
		if (ch === ',') {
			if (current.trim()) parts.push(current.trim());
			current = '';
			continue;
		}
		current += ch;
	}
	if (current.trim()) parts.push(current.trim());
	return parts;
}

function parseTagKeys(lines: readonly string[]): TagKeyBlock[] {
	const keys: TagKeyBlock[] = [];
	for (let index = 0; index < lines.length; index += 1) {
		const match = /^(tags|tag):\s*(.*)$/.exec(lines[index] ?? '');
		if (!match?.[1]) continue;
		const name = match[1] === 'tag' ? 'tag' : 'tags';
		const raw = (match[2] ?? '').trim();
		if (raw === '' || raw === '|' || raw === '>') {
			const values: string[] = [];
			let indent = '  ';
			let next = index + 1;
			while (next < lines.length && /^\s+-\s+/.test(lines[next] ?? '')) {
				const line = lines[next] ?? '';
				indent = /^(\s+)/.exec(line)?.[1] ?? indent;
				const value = unquoteTag(line.replace(/^\s+-\s+/, ''));
				if (value) values.push(value);
				next += 1;
			}
			keys.push({ name, startLine: index, endLine: next, style: 'block', indent, values });
			index = next - 1;
			continue;
		}
		if (raw.startsWith('[')) {
			let blob = raw;
			let next = index;
			while ((blob.split('[').length) > blob.split(']').length && next + 1 < lines.length) {
				next += 1;
				blob += `\n${lines[next] ?? ''}`;
			}
			const inside = blob.replace(/^\s*\[/, '').replace(/\]\s*$/, '');
			const values = inside.split(',').map((part) => unquoteTag(part)).filter((part) => part.length > 0);
			keys.push({ name, startLine: index, endLine: next + 1, style: 'flow', indent: '  ', values });
			index = next;
			continue;
		}
		const value = unquoteTag(raw);
		keys.push({ name, startLine: index, endLine: index + 1, style: 'scalar', indent: '  ', values: value ? [value] : [] });
	}
	return keys;
}

function unquoteTag(raw: string): string {
	let text = raw.trim();
	if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) text = text.slice(1, -1).trim();
	if (text.startsWith('#')) text = text.slice(1).trim();
	return isTagName(text) ? text : '';
}

function splitDocument(markdown: string): { inner: string | null; body: string } {
	if (!markdown.startsWith('---\n')) return { inner: null, body: markdown };
	const end = markdown.indexOf('\n---', 4);
	if (end < 0) return { inner: null, body: markdown };
	let bodyStart = end + 4;
	if (markdown[bodyStart] === '\n') bodyStart += 1;
	return { inner: markdown.slice(4, end), body: markdown.slice(bodyStart) };
}

function scanKept(body: string): string[] {
	const tags: string[] = [];
	scanBodyTags(body, (tag) => {
		tags.push(tag);
		return undefined;
	});
	return tags;
}

function scanBodyTags(body: string, map: (tag: string) => string | null | undefined): string {
	let result = '';
	let index = 0;
	while (index < body.length) {
		if (atLineStart(body, index) && (body.startsWith('```', index) || body.startsWith('~~~', index))) {
			const fence = body.slice(index, index + 3);
			const close = body.indexOf(`\n${fence}`, index + 3);
			const end = close < 0 ? body.length : close + 1 + fence.length;
			result += body.slice(index, end);
			index = end;
			continue;
		}
		if (body[index] === '`') {
			const close = body.indexOf('`', index + 1);
			const end = close < 0 ? body.length : close + 1;
			result += body.slice(index, end);
			index = end;
			continue;
		}
		if (body[index] === '#' && tagBoundary(body, index)) {
			const read = readTagAt(body, index + 1);
			if (read) {
				const next = map(read.tag);
				if (next === undefined) result += body.slice(index, read.end);
				else if (next !== null) result += `#${next}`;
				index = read.end;
				continue;
			}
		}
		result += body[index];
		index += 1;
	}
	return result;
}

function atLineStart(text: string, index: number): boolean {
	return index === 0 || text[index - 1] === '\n';
}

function tagBoundary(text: string, index: number): boolean {
	if (index === 0) return true;
	const previous = text[index - 1] ?? '';
	return !/[\p{L}\p{N}_/-]/u.test(previous);
}

function readTagAt(text: string, start: number): { tag: string; end: number } | null {
	let end = start;
	while (end < text.length && /[\p{L}\p{N}_/-]/u.test(text[end] ?? '')) end += 1;
	const tag = text.slice(start, end);
	if (!isTagName(tag)) return null;
	return { tag, end };
}

function normalize(markdown: string): string {
	return markdown.replace(/\r\n/g, '\n');
}

export interface TagRenameStep {
	from: string;
	to: string;
	nested: boolean;
}

export function tagRenameSteps(args: Record<string, unknown>): { steps: TagRenameStep[] } | { error: string } {
	const hasChanges = args.changes !== undefined && args.changes !== null;
	const fromText = typeof args.from === 'string' ? args.from.trim() : '';
	const toText = typeof args.to === 'string' ? args.to.trim() : '';
	if (hasChanges && (fromText.length > 0 || toText.length > 0)) return { error: 'Pass from and to, or pass changes.' };
	const batchNested = readFlag(args.nested, true);
	const rawSteps: { from: string; to: string; nested: boolean }[] = [];
	if (hasChanges) {
		if (!Array.isArray(args.changes)) return { error: 'Pass changes as a list of renames.' };
		if (args.changes.length === 0) return { error: 'Pass a rename.' };
		if (args.changes.length > TAG_RENAME_STEP_LIMIT) return { error: `Pass at most ${TAG_RENAME_STEP_LIMIT} renames.` };
		for (const item of args.changes) {
			if (!item || typeof item !== 'object' || Array.isArray(item)) return { error: 'Pass changes as a list of renames.' };
			const record = item as Record<string, unknown>;
			if (typeof record.from !== 'string' || typeof record.to !== 'string') return { error: 'Each rename needs from and to.' };
			rawSteps.push({ from: record.from, to: record.to, nested: readFlag(record.nested, batchNested) });
		}
	} else {
		if (typeof args.from !== 'string' || typeof args.to !== 'string') return { error: 'Pass from and to.' };
		rawSteps.push({ from: args.from, to: args.to, nested: batchNested });
	}
	const steps: TagRenameStep[] = [];
	const seen = new Set<string>();
	for (const raw of rawSteps) {
		const from = canonicalTag(raw.from);
		const to = canonicalTag(raw.to);
		if ('error' in from) return from;
		if ('error' in to) return to;
		if (from.tag === to.tag) return { error: 'Those are the same tag.' };
		const key = tagKey(from.tag);
		if (seen.has(key)) return { error: `Name ${from.tag} once.` };
		seen.add(key);
		steps.push({ from: from.tag, to: to.tag, nested: raw.nested });
	}
	return { steps };
}

export function noteUsesRename(tags: readonly string[], steps: readonly TagRenameStep[]): boolean {
	return steps.some((step) => tags.some((tag) => (step.nested ? tagUnder(tag, step.from) : tagKey(tag) === tagKey(step.from))));
}

export function tagRenameMerges(steps: readonly TagRenameStep[], existing: readonly string[]): string[] {
	let display = new Map<string, string>();
	for (const tag of existing) {
		const bare = tag.replace(/^#/, '');
		if (!bare) continue;
		const key = tagKey(bare);
		if (!display.has(key)) display.set(key, bare);
	}
	const original = new Set(display.keys());
	let origins = new Map<string, Set<string>>();
	for (const key of original) origins.set(key, new Set([key]));
	for (const step of steps) {
		const nextDisplay = new Map<string, string>();
		const nextOrigins = new Map<string, Set<string>>();
		const send = (shown: string, sourceKey: string) => {
			const renamed = renamedTag(shown, step.from, step.to, step.nested);
			const destShown = renamed ?? shown;
			const destKey = tagKey(destShown);
			if (renamed !== undefined || !nextDisplay.has(destKey)) nextDisplay.set(destKey, destShown);
			const bucket = nextOrigins.get(destKey) ?? new Set<string>();
			const prior = origins.get(sourceKey) ?? new Set([sourceKey]);
			for (const item of prior) bucket.add(item);
			nextOrigins.set(destKey, bucket);
		};
		for (const [key, shown] of display) send(shown, key);
		display = nextDisplay;
		origins = nextOrigins;
	}
	const merges: string[] = [];
	const seen = new Set<string>();
	for (const [key, shown] of display) {
		const sources = [...(origins.get(key) ?? [])];
		const combined = sources.length > 1;
		const preexisted = original.has(key) && sources.some((source) => source !== key);
		if (!combined && !preexisted) continue;
		if (seen.has(key)) continue;
		seen.add(key);
		merges.push(shown);
	}
	return merges.sort((a, b) => tagKey(a).localeCompare(tagKey(b)));
}

export function tagAliasNames(...values: unknown[]): string[] {
	const found: string[] = [];
	const seen = new Set<string>();
	const visit = (value: unknown) => {
		if (typeof value === 'string') {
			const tag = hashTag(value);
			if (!tag) return;
			const key = tagKey(tag);
			if (seen.has(key)) return;
			seen.add(key);
			found.push(tag);
			return;
		}
		if (Array.isArray(value)) {
			for (const item of value) visit(item);
		}
	};
	for (const value of values) visit(value);
	return found;
}

export function tagPageBody(tag: string): string {
	return `---\naliases: [${JSON.stringify(`#${tag}`)}]\n---\n`;
}

export function tagPagePath(folder: string, tag: string): string {
	const name = `${tag.split('/').join(' ')}.md`;
	const parent = folder.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
	return parent ? `${parent}/${name}` : name;
}

export function spareNotePath(desired: string, taken: (path: string) => boolean): string | null {
	if (!taken(desired)) return desired;
	const slash = desired.lastIndexOf('/');
	const dir = slash >= 0 ? desired.slice(0, slash + 1) : '';
	const file = desired.slice(slash + 1).replace(/\.md$/i, '');
	for (let index = 1; index <= TAG_PAGE_LIMIT; index += 1) {
		const candidate = `${dir}${file} ${index}.md`;
		if (!taken(candidate)) return candidate;
	}
	return null;
}

export interface TagEditPlan {
	add: string[];
	remove: string[];
	nested: boolean;
	target: { kind: 'paths'; paths: string[] } | { kind: 'query'; query: TagQuery; folder: string | null };
}

export function planTagEdit(args: Record<string, unknown>): TagEditPlan | { error: string } {
	const add = textList(args.add);
	const remove = textList(args.remove);
	if (add === null || remove === null) return { error: 'Pass tags as text.' };
	const path = typeof args.path === 'string' ? args.path.trim() : '';
	const paths = textList(args.paths);
	if (paths === null) return { error: 'Pass paths as text.' };
	const listed = [...(path ? [path] : []), ...paths.map((item) => item.trim()).filter((item) => item.length > 0)];
	const folder = typeof args.folder === 'string' ? args.folder.trim() : '';
	const tag = textList(args.tag);
	const tags = textList(args.tags);
	if (tag === null || tags === null) return { error: 'Pass tags as text.' };
	const names = [...tag, ...tags];
	const exclude = typeof args.exclude === 'string' ? args.exclude.trim() : '';
	const untagged = readFlag(args.untagged, false);
	const hasQuery = untagged || folder.length > 0 || exclude.length > 0 || names.some((name) => name.trim().length > 0);
	if (listed.length > 0 && hasQuery) return { error: 'Pass a path, or a tag query.' };
	if (listed.length === 0 && !hasQuery) return { error: 'Pass a path.' };
	if (add.every((tag) => !tag.trim()) && remove.every((tag) => !tag.trim())) return { error: 'Pass a tag to add or remove.' };
	if (listed.length > 0) {
		if (listed.length > TAG_LIST_LIMIT) return { error: `Pass at most ${TAG_LIST_LIMIT} notes.` };
		return { add, remove, nested: readFlag(args.nested, false), target: { kind: 'paths', paths: listed } };
	}
	const match = typeof args.match === 'string' && args.match.trim().toLowerCase() === 'all' ? 'all' : 'any';
	const selected = tagSelection({ tags: names, untagged, nested: readFlag(args.match_nested, true), exclude: exclude || null, match, folder: folder || null });
	if ('error' in selected) return selected;
	return { add, remove, nested: readFlag(args.nested, false), target: selected.target };
}

export function describeTagEdit(request: TagEditRequest): string | { error: string } {
	const adds = uniqueTags(request.add);
	const removes = uniqueTags(request.remove);
	if ('error' in adds) return adds;
	if ('error' in removes) return removes;
	if (adds.tags.length === 0 && removes.tags.length === 0) return { error: 'Pass a tag to add or remove.' };
	const parts: string[] = [];
	if (adds.tags.length > 0) parts.push(`Add ${adds.tags.join(', ')}.`);
	if (removes.tags.length > 0) parts.push(request.nested ? `Remove ${removes.tags.join(', ')} and child tags.` : `Remove ${removes.tags.join(', ')}.`);
	return parts.join(' ');
}

export function tagSelection(input: {
	tags: readonly string[];
	untagged: boolean;
	nested: boolean;
	exclude: string | null;
	match: 'any' | 'all';
	folder: string | null;
}): { target: { kind: 'query'; query: TagQuery; folder: string | null } } | { error: string } {
	const tags: string[] = [];
	for (const name of input.tags) {
		if (!name.trim()) continue;
		const parsed = canonicalTag(name);
		if ('error' in parsed) return parsed;
		tags.push(parsed.tag);
	}
	let exclude: string | null = null;
	if (input.exclude && input.exclude.trim()) {
		const parsed = canonicalTag(input.exclude);
		if ('error' in parsed) return parsed;
		exclude = parsed.tag;
	}
	const folder = input.folder && input.folder.trim() ? input.folder.trim() : null;
	if (!input.untagged && tags.length === 0 && !folder) return { error: 'Pass a tag, or set untagged to true.' };
	const query: TagQuery = {
		tags,
		untagged: input.untagged,
		nested: input.nested,
		exclude,
		match: input.match,
		all: !input.untagged && tags.length === 0 ? true : undefined,
	};
	return { target: { kind: 'query', query, folder } };
}

function readFlag(value: unknown, fallback: boolean): boolean {
	if (typeof value === 'boolean') return value;
	if (typeof value === 'string') {
		const text = value.trim().toLowerCase();
		if (text === 'true') return true;
		if (text === 'false') return false;
	}
	return fallback;
}

function textList(value: unknown): string[] | null {
	if (value === undefined || value === null) return [];
	if (typeof value === 'string') return [value];
	if (Array.isArray(value) && value.every((item) => typeof item === 'string')) return value;
	return null;
}
