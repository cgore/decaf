// Tag names and the vault tag index. Nothing here talks to Obsidian.

export const TAG_LIST_LIMIT = 200;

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
