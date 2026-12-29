// A filed chat uses the project's roots, then that chat's note-only roots.
// Nothing here talks to Obsidian.

import { readRoots, type ReadRoots } from './roots';
import { NOTE_ROOTS_KEY, noteOnlyFlag } from './project-note';

export interface MergedRootLinks {
	project: string[];
	note: string[];
	links: string[];
	legacy: boolean;
	error: string | null;
}

export function mergeRootLinks(projectMarkdown: string | null, chatMarkdown: string): MergedRootLinks {
	const chat = readRoots(chatMarkdown);
	if (chat.error) return { project: [], note: [], links: [], legacy: false, error: chat.error };
	const project = projectMarkdown ? readRoots(projectMarkdown) : emptyLinks();
	if (project.error) return { project: [], note: [], links: [], legacy: false, error: project.error };
	const projectLinks = project.links ?? [];
	const filed = projectMarkdown !== null;
	const noteOnly = !filed || noteOnlyFlag(chatMarkdown, NOTE_ROOTS_KEY) || chat.links === null;
	const legacy = chat.links === null && chat.map.ids.length > 0;
	const noteLinks = noteOnly && !legacy ? (chat.links ?? []) : [];
	const links = uniqueLinks([...projectLinks, ...noteLinks]);
	return {
		project: projectLinks,
		note: noteLinks,
		links,
		legacy,
		error: null,
	};
}

export function mergedChatRoots(projectMarkdown: string | null, chatMarkdown: string): ReadRoots {
	const merged = mergeRootLinks(projectMarkdown, chatMarkdown);
	if (merged.error) return { map: { ids: [], byId: {} }, links: null, error: merged.error };
	if (merged.legacy && merged.project.length === 0) return readRoots(chatMarkdown);
	if (merged.legacy) return { map: readRoots(chatMarkdown).map, links: merged.links, error: null };
	return { map: { ids: [], byId: {} }, links: merged.links, error: null };
}

function uniqueLinks(links: readonly string[]): string[] {
	const seen = new Set<string>();
	const kept: string[] = [];
	for (const link of links) {
		const key = link.trim().toLowerCase();
		if (!key || seen.has(key)) continue;
		seen.add(key);
		kept.push(link);
	}
	return kept;
}

function emptyLinks(): ReadRoots {
	return { map: { ids: [], byId: {} }, links: [], error: null };
}
