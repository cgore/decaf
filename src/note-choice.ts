// Picks a vault note from a typed query, or a new note when nothing matches.
// The search function is supplied by the caller so this file stays free of Obsidian.

export interface VaultNote {
	path: string;
	name: string;
	parent: string;
	aliases: readonly string[];
}

export interface TextMatch {
	score: number;
	matches: [number, number][];
}

export interface ExistingNoteChoice {
	kind: 'note';
	path: string;
	name: string;
	parent: string;
	label: string;
	score: number;
	titleMatches: [number, number][] | null;
}

export interface NewNoteChoice {
	kind: 'create';
	name: string;
}

export type NoteChoice = ExistingNoteChoice | NewNoteChoice;

export function noteChoices(notes: readonly VaultNote[], query: string, search: (text: string) => TextMatch | null, limit: number): NoteChoice[] {
	const trimmed = query.trim();
	if (!trimmed || limit < 1) return [];
	const labels = noteLabels(notes);
	const found: ExistingNoteChoice[] = [];
	for (const note of notes) {
		const hit = bestNoteMatch(note, trimmed, search);
		if (!hit) continue;
		found.push({
			kind: 'note',
			path: note.path,
			name: note.name,
			parent: note.parent,
			label: labels.get(note.path) ?? note.name,
			score: hit.score,
			titleMatches: hit.titleMatches,
		});
	}
	found.sort((left, right) => right.score - left.score || left.name.localeCompare(right.name) || left.path.localeCompare(right.path));
	return [...found.slice(0, limit), { kind: 'create', name: trimmed }];
}

export function existingNoteChoices(notes: readonly VaultNote[], query: string, search: (text: string) => TextMatch | null, limit: number): ExistingNoteChoice[] {
	return noteChoices(notes, query, search, limit).filter((choice): choice is ExistingNoteChoice => choice.kind === 'note');
}

export function chosenNote(notes: readonly VaultNote[], typed: string, selectedPath: string | null): { kind: 'note'; path: string; name: string } | { kind: 'create'; name: string } | { error: string } {
	const query = typed.trim();
	if (!query) return { error: 'Enter a note.' };
	const labels = noteLabels(notes);
	if (selectedPath) {
		const selected = notes.find((note) => note.path === selectedPath);
		const label = selected ? labels.get(selected.path) ?? selected.name : '';
		if (selected && (query === label || matchesTyped(selected, query))) return { kind: 'note', path: selected.path, name: selected.name };
	}
	const matches = notes.filter((note) => matchesTyped(note, query));
	if (matches.length > 1) return { error: 'That name matches more than one note.' };
	const only = matches[0];
	if (only) return { kind: 'note', path: only.path, name: only.name };
	return { kind: 'create', name: query };
}

export function noteLabels(notes: readonly VaultNote[]): Map<string, string> {
	const counts = new Map<string, number>();
	for (const note of notes) {
		const key = note.name.toLowerCase();
		counts.set(key, (counts.get(key) ?? 0) + 1);
	}
	const labels = new Map<string, string>();
	for (const note of notes) {
		const unique = (counts.get(note.name.toLowerCase()) ?? 0) < 2;
		const path = note.path.replace(/\.md$/i, '');
		labels.set(note.path, unique ? note.name : path);
	}
	return labels;
}

function bestNoteMatch(note: VaultNote, query: string, search: (text: string) => TextMatch | null): { score: number; titleMatches: [number, number][] | null } | null {
	const nameHit = search(note.name);
	const exact = note.name.toLowerCase() === query.toLowerCase() || noteKey(note.path) === noteKey(query);
	let score = nameHit ? nameHit.score : null;
	const fields = [note.parent, note.path.replace(/\.md$/i, ''), ...note.aliases];
	for (const text of fields) {
		if (!text.trim()) continue;
		const hit = search(text);
		if (!hit) continue;
		if (score === null || hit.score > score) score = hit.score;
	}
	if (score === null) return null;
	return { score: exact ? score + 1_000_000 : score, titleMatches: nameHit ? nameHit.matches : null };
}

function matchesTyped(note: VaultNote, typed: string): boolean {
	const key = noteKey(typed);
	if (!key) return false;
	if (noteKey(note.name) === key || noteKey(note.path) === key) return true;
	return note.aliases.some((alias) => noteKey(alias) === key);
}

function noteKey(value: string): string {
	return value.trim().replace(/\\/g, '/').replace(/\.md$/i, '').toLowerCase();
}
