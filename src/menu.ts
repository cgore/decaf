// Ordering for the Decaf menu's recent chats. This file does not talk to Obsidian.

export const RECENT_CHAT_LIMIT = 40;

export interface RecentChat {
	path: string;
	name: string;
	mtime: number;
}

export function recentChats(chats: readonly RecentChat[], limit = RECENT_CHAT_LIMIT): RecentChat[] {
	const ordered = [...chats].sort((a, b) => b.mtime - a.mtime || comparePath(a.path, b.path));
	if (limit < 1) return [];
	return ordered.slice(0, limit);
}

export function recentListOpen(state: unknown, fallback = true): boolean {
	if (!state || typeof state !== 'object') return fallback;
	if (!Object.prototype.hasOwnProperty.call(state, 'recentOpen')) return fallback;
	const value = (state as { recentOpen?: unknown }).recentOpen;
	return typeof value === 'boolean' ? value : fallback;
}

function comparePath(a: string, b: string): number {
	if (a < b) return -1;
	if (a > b) return 1;
	return 0;
}
