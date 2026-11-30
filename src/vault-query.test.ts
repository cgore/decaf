import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findNamedNotes, pathInFolder, vaultFolder, type NamedNote } from './vault-query';

test('a vault folder is a relative path and stays out of .obsidian', () => {
	assert.deepEqual(vaultFolder(' People/Notes/ '), { folder: 'People/Notes' });
	assert.deepEqual(vaultFolder('[[People/Notes]]'), { folder: 'People/Notes' });
	assert.equal('error' in vaultFolder(''), true);
	assert.equal('error' in vaultFolder('../People'), true);
	assert.equal('error' in vaultFolder('.obsidian/plugins'), true);
	assert.equal('error' in vaultFolder('C:/Vault/People'), true);
});

test('a folder holds the notes under it', () => {
	assert.equal(pathInFolder('People/Ada.md', 'People'), true);
	assert.equal(pathInFolder('People/Notes/Ada.md', 'People'), true);
	assert.equal(pathInFolder('People.md', 'People'), false);
	assert.equal(pathInFolder('Peoples/Ada.md', 'People'), false);
});

const named: NamedNote[] = [
	{ path: 'People/Ada Lovelace.md', aliases: ['Augusta'] },
	{ path: 'People/Ada.md', aliases: [] },
	{ path: 'Inbox/Countess.md', aliases: ['Ada Lovelace'] },
	{ path: 'Notes/Other.md', aliases: ['unrelated'] },
];

test('a name or an alias returns paths and leaves the body out', () => {
	const text = findNamedNotes(named, 'ada');
	assert.match(text, /People\/Ada\.md/);
	assert.match(text, /People\/Ada Lovelace\.md/);
	assert.match(text, /Inbox\/Countess\.md/);
	assert.doesNotMatch(text, /Other\.md/);
	assert.doesNotMatch(text, /Augusta|unrelated/);
	assert.ok(text.indexOf('People/Ada.md') < text.indexOf('People/Ada Lovelace.md'));
});

test('an exact name comes before a longer name, and the list is capped', () => {
	const many: NamedNote[] = [
		{ path: 'Exact.md', aliases: [] },
		...Array.from({ length: 45 }, (_, index) => ({ path: `Exact ${index}.md`, aliases: [] as string[] })),
	];
	const text = findNamedNotes(many, 'Exact');
	assert.match(text, /^- Exact\.md/m);
	assert.match(text, /more notes are not listed/);
	assert.equal(findNamedNotes(named, '   '), 'Name a note.');
	assert.equal(findNamedNotes(named, 'missing'), 'No notes named "missing".');
});
