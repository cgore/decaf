import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chosenNote, existingNoteChoices, noteChoices, type TextMatch, type VaultNote } from './note-choice';

const notes: VaultNote[] = [
	{ path: 'Projects/Obsidian Decaf Plugin.md', name: 'Obsidian Decaf Plugin', parent: 'Projects', aliases: ['Decaf plugin'] },
	{ path: 'Projects/Other.md', name: 'Other', parent: 'Projects', aliases: [] },
	{ path: 'Index.md', name: 'Index', parent: '', aliases: [] },
	{ path: 'Archive/Index.md', name: 'Index', parent: 'Archive', aliases: [] },
];

test('a typed query lists matching notes and a new note', () => {
	const choices = noteChoices(notes, 'decaf', includes('decaf'), 20);
	assert.equal(choices.at(-1)?.kind, 'create');
	assert.equal(choices[0]?.kind, 'note');
	if (choices[0]?.kind !== 'note' || choices.at(-1)?.kind !== 'create') return;
	assert.equal(choices[0].path, 'Projects/Obsidian Decaf Plugin.md');
	assert.equal(choices[0].titleMatches?.[0]?.[0], choices[0].name.toLowerCase().indexOf('decaf'));
	assert.equal(choices.at(-1)?.name, 'decaf');
	assert.equal(noteChoices(notes, '   ', includes(''), 20).length, 0);
	assert.equal(noteChoices(notes, 'decaf', includes('decaf'), 0).length, 0);
});

test('an alias match and a folder match stay available', () => {
	const alias = noteChoices(notes, 'plugin', includes('plugin'), 20);
	assert.equal(alias[0]?.kind, 'note');
	if (alias[0]?.kind !== 'note') return;
	assert.equal(alias[0].name, 'Obsidian Decaf Plugin');
	const folder = noteChoices(notes, 'archive', includes('archive'), 20);
	assert.equal(folder[0]?.kind, 'note');
	if (folder[0]?.kind !== 'note') return;
	assert.equal(folder[0].path, 'Archive/Index.md');
});

test('duplicate names use the path as the label', () => {
	const choices = noteChoices(notes, 'index', includes('index'), 20);
	const labels = choices.filter((choice) => choice.kind === 'note').map((choice) => choice.label);
	assert.deepEqual(labels.sort(), ['Archive/Index', 'Index'].sort());
});

test('the list stops at the limit and still offers a new note', () => {
	const choices = noteChoices(notes, 'i', includes('i'), 1);
	assert.equal(choices.length, 2);
	assert.equal(choices[1]?.kind, 'create');
});

test('an existing-note search leaves the new-note row out', () => {
	const choices = existingNoteChoices(notes, 'decaf', includes('decaf'), 20);
	assert.equal(choices.length, 1);
	assert.equal(choices[0]?.path, 'Projects/Obsidian Decaf Plugin.md');
	assert.equal(existingNoteChoices(notes, '   ', includes(''), 20).length, 0);
});

test('an exact note is chosen, a shared name asks, and a new name creates', () => {
	assert.deepEqual(chosenNote(notes, 'Other', null), { kind: 'note', path: 'Projects/Other.md', name: 'Other' });
	assert.deepEqual(chosenNote(notes, 'Projects/Obsidian Decaf Plugin', null), { kind: 'note', path: 'Projects/Obsidian Decaf Plugin.md', name: 'Obsidian Decaf Plugin' });
	const shared = chosenNote(notes, 'Index', null);
	assert.equal('error' in shared ? shared.error : '', 'That name matches more than one note.');
	assert.deepEqual(chosenNote(notes, 'Archive/Index', 'Archive/Index.md'), { kind: 'note', path: 'Archive/Index.md', name: 'Index' });
	assert.deepEqual(chosenNote(notes, 'Brand new', null), { kind: 'create', name: 'Brand new' });
	const blank = chosenNote(notes, '  ', null);
	assert.equal('error' in blank ? blank.error : '', 'Enter a note.');
});

function includes(query: string): (text: string) => TextMatch | null {
	const needle = query.trim().toLowerCase();
	return (text) => {
		if (!needle) return null;
		const at = text.toLowerCase().indexOf(needle);
		if (at < 0) return null;
		return { score: 100 - at, matches: [[at, at + needle.length]] };
	};
}
