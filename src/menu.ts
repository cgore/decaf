// Ordering for the Decaf menu's recent chats. This file does not talk to Obsidian.

export const RECENT_CHAT_LIMIT = 40;

export interface RecentChat {
	path: string;
	name: string;
	mtime: number;
}

export function recentChats<T extends RecentChat>(chats: readonly T[], limit = RECENT_CHAT_LIMIT): T[] {
	const ordered = [...chats].sort((a, b) => b.mtime - a.mtime || comparePath(a.path, b.path));
	if (limit < 1) return [];
	return ordered.slice(0, limit);
}

export function recentListOpen(state: unknown, fallback = true): boolean {
	return booleanState(state, 'recentOpen', fallback);
}

export function rootsListOpen(state: unknown, fallback = true): boolean {
	return booleanState(state, 'rootsOpen', fallback);
}

export function skillsListOpen(state: unknown, fallback = true): boolean {
	return booleanState(state, 'skillsOpen', fallback);
}

export function emailsListOpen(state: unknown, fallback = true): boolean {
	return booleanState(state, 'emailsOpen', fallback);
}

export function projectsListOpen(state: unknown, fallback = true): boolean {
	return booleanState(state, 'projectsOpen', fallback);
}

function booleanState(state: unknown, key: string, fallback: boolean): boolean {
	if (!state || typeof state !== 'object') return fallback;
	if (!Object.prototype.hasOwnProperty.call(state, key)) return fallback;
	const value = (state as Record<string, unknown>)[key];
	return typeof value === 'boolean' ? value : fallback;
}

function comparePath(a: string, b: string): number {
	if (a < b) return -1;
	if (a > b) return 1;
	return 0;
}
