// Bookmark paths. Nothing here talks to Obsidian.

export const BOOKMARK_LIMIT = 40;

export interface BookmarkRecord {
	type?: string;
	ctime?: number;
	path?: string;
	subpath?: string;
	title?: string;
	items?: BookmarkRecord[];
}

export function formatBookmarks(items: readonly BookmarkRecord[], limit = BOOKMARK_LIMIT): string {
	const paths = bookmarkPaths(items);
	if (paths.length === 0) return 'No bookmarks.';
	const shown = paths.slice(0, limit);
	const more = paths.length > shown.length ? `\n${paths.length - shown.length} more bookmarks are not listed.` : '';
	return `Bookmarks:\n${shown.map((path) => `- ${path}`).join('\n')}${more}`;
}

export function bookmarkPaths(items: readonly BookmarkRecord[]): string[] {
	const paths: string[] = [];
	const seen = new Set<string>();
	const visit = (list: readonly BookmarkRecord[]) => {
		for (const item of list) {
			if (item.items) visit(item.items);
			const path = bookmarkPath(item);
			if (!path || seen.has(path)) continue;
			seen.add(path);
			paths.push(path);
		}
	};
	visit(items);
	return paths;
}

export function hasBookmark(items: readonly BookmarkRecord[], path: string): boolean {
	return bookmarkPaths(items).includes(path);
}

export function removeBookmark(items: BookmarkRecord[], path: string): boolean {
	for (let index = 0; index < items.length; index += 1) {
		const item = items[index];
		if (!item) continue;
		if (bookmarkPath(item) === path) {
			items.splice(index, 1);
			return true;
		}
		if (item.items && removeBookmark(item.items, path)) return true;
	}
	return false;
}

function bookmarkPath(item: BookmarkRecord): string | null {
	if ((item.type !== 'file' && item.type !== 'folder') || !item.path) return null;
	if (!item.subpath) return item.path;
	return item.subpath.startsWith('#') ? `${item.path}${item.subpath}` : `${item.path}#${item.subpath}`;
}
