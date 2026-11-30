// Tag names and the vault tag index. Nothing here talks to Obsidian.

export const TAG_LIST_LIMIT = 200;
export const TAG_NOTE_LIMIT = 40;
export const TAG_FIELD_LIMIT = 12;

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
