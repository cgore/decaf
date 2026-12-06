import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findNamedNotes, formatFileList, formatFolderLinks, formatGrep, formatHeadingLinks, formatNoteMetadata, formatOpenNotes, formatOrphans, formatPropertyNames, formatPropertyNotes, formatPropertyValues, formatRecent, formatTree, formatUnresolved, frontmatterRows, grepLimit, grepLines, linkHeading, listFolder, noteInFolder, orphanPaths, pathInFolder, vaultFolder, wordCount, type NamedNote, type PropertyNote } from './vault-query';

const configDir = '.obsidian';

test('an empty path lists the vault root, and a named path stays inside the vault', () => {
	assert.deepEqual(listFolder('', configDir), { folder: '' });
	assert.deepEqual(listFolder(' / ', configDir), { folder: '' });
	assert.deepEqual(listFolder('.', configDir), { folder: '' });
	assert.deepEqual(listFolder(' People/Notes/ ', configDir), { folder: 'People/Notes' });
	assert.equal('error' in listFolder('../People', configDir), true);
	assert.equal('error' in listFolder('.obsidian/plugins', configDir), true);
	assert.equal('error' in listFolder('vault-config/plugins', 'vault-config'), true);
	assert.deepEqual(listFolder('.obsidian/plugins', 'vault-config'), { folder: '.obsidian/plugins' });
	assert.equal('error' in listFolder('C:/Vault/People', configDir), true);
});

test('a direct listing names files and folders and includes a file size', () => {
	const text = formatFileList([
		{ name: 'photo.png', kind: 'file', size: 1536 },
		{ name: 'Work', kind: 'folder', size: null },
		{ name: 'Ada.md', kind: 'file', size: 412 },
		{ name: '.obsidian', kind: 'folder', size: null },
		{ name: 'Work', kind: 'folder', size: null },
	], configDir);
	assert.equal(text, '- folder Work\n- file Ada.md (412 B)\n- file photo.png (1.5 kB)');
	assert.equal(formatFileList([], configDir), 'That folder is empty.');
	const many = Array.from({ length: 41 }, (_, index) => ({ name: `Note ${String(index).padStart(2, '0')}.md`, kind: 'file' as const, size: 10 }));
	const capped = formatFileList(many, configDir);
	assert.match(capped, /- file Note 39\.md \(10 B\)/);
	assert.doesNotMatch(capped, /Note 40\.md/);
	assert.match(capped, /1 more items are not listed\./);
});

test('a vault folder is a relative path and stays out of .obsidian', () => {
	assert.deepEqual(vaultFolder(' People/Notes/ ', configDir), { folder: 'People/Notes' });
	assert.deepEqual(vaultFolder('[[People/Notes]]', configDir), { folder: 'People/Notes' });
	assert.equal('error' in vaultFolder('', configDir), true);
	assert.equal('error' in vaultFolder('../People', configDir), true);
	assert.equal('error' in vaultFolder('.obsidian/plugins', configDir), true);
	assert.equal('error' in vaultFolder('C:/Vault/People', configDir), true);
});

test('a folder holds the notes under it', () => {
	assert.equal(pathInFolder('People/Ada.md', 'People'), true);
	assert.equal(pathInFolder('People/Notes/Ada.md', 'People'), true);
	assert.equal(pathInFolder('People.md', 'People'), false);
	assert.equal(pathInFolder('Peoples/Ada.md', 'People'), false);
});

test('folder links keep unique destinations and can stay in the folder', () => {
	assert.equal(noteInFolder('People/Ada.md', 'People', false, configDir), true);
	assert.equal(noteInFolder('People/Work/Ada.md', 'People', false, configDir), false);
	assert.equal(noteInFolder('People/Work/Ada.md', 'People', true, configDir), true);
	assert.equal(noteInFolder('.obsidian/plugins/data.json', '.obsidian/plugins', false, configDir), false);
	assert.equal(noteInFolder('.obsidian/plugins/data.json', '.obsidian/plugins', false, 'vault-config'), true);
	const text = formatFolderLinks(['Notes/B.md', 'People/Ada.md', 'Notes/B.md', 'Notes/A.md'], configDir);
	assert.equal(text, '- Notes/A.md\n- Notes/B.md\n- People/Ada.md');
	assert.equal(formatFolderLinks([], configDir), 'No links out of that folder.');
	const many = Array.from({ length: 41 }, (_, index) => `Notes/${String(index).padStart(2, '0')}.md`);
	const capped = formatFolderLinks(many, configDir);
	assert.match(capped, /- Notes\/39\.md/);
	assert.doesNotMatch(capped, /Notes\/40\.md/);
	assert.match(capped, /1 more links are not listed\./);
});

const named: NamedNote[] = [
	{ path: 'People/Ada Lovelace.md', aliases: ['Augusta'] },
	{ path: 'People/Ada.md', aliases: [] },
	{ path: 'Inbox/Countess.md', aliases: ['Ada Lovelace'] },
	{ path: 'Notes/Other.md', aliases: ['unrelated'] },
];

test('a note with no incoming link is unlinked, and a self-link stays unlinked', () => {
	const notes = ['Alone.md', 'Linked.md', 'Self.md', '.obsidian/cache.md'];
	const links = [
		{ source: 'Linked.md', destination: 'Alone.md' },
		{ source: 'Self.md', destination: 'Self.md' },
	];
	assert.deepEqual(orphanPaths(notes, links, configDir), ['Linked.md', 'Self.md']);
	const text = formatOrphans(['B.md', 'A.md', 'B.md'], configDir);
	assert.equal(text, 'Notes nothing links to:\n- A.md\n- B.md');
	assert.equal(formatOrphans([], configDir), 'No notes are unlinked.');
});

test('a line search returns every match, and the limit stops the list', () => {
	assert.equal(grepLimit(undefined), 20);
	assert.equal(grepLimit('1000'), 100);
	assert.equal(grepLimit(0), 1);
	const found = grepLines('People/Ada.md', 'Ada Lovelace\r\nmet ADA\r\nno', 'ada', 20);
	assert.deepEqual(found.hits, [
		{ path: 'People/Ada.md', line: 1, text: 'Ada Lovelace' },
		{ path: 'People/Ada.md', line: 2, text: 'met ADA' },
	]);
	assert.equal(found.more, false);
	const capped = grepLines('Notes/A.md', 'Ada\nAda again\nAda once more', 'ada', 2);
	assert.equal(capped.hits.length, 2);
	assert.equal(capped.more, true);
	const long = grepLines('Notes/A.md', `x ${'a'.repeat(250)}`, 'x', 5);
	assert.equal(long.hits[0]?.text.endsWith('…'), true);
	assert.equal(long.hits[0]?.text.length, 201);
	const text = formatGrep('People', 'ada', found.hits, false);
	assert.match(text, /People\/Ada\.md:1: Ada Lovelace/);
	assert.match(text, /People\/Ada\.md:2: met ADA/);
	assert.match(formatGrep('the vault', 'ada', found.hits, true), /Showing 2 matches\./);
	assert.equal(formatGrep('the vault', 'missing', [], false), 'No matches for "missing" in the vault.');
});

test('note metadata counts the body and leaves the body out', () => {
	assert.equal(wordCount('---\r\ntags: [person]\r\n---\r\nAda Lovelace wrote notes.'), 4);
	assert.equal(wordCount('One two.'), 2);
	const rows = frontmatterRows({ status: 'open', tags: ['person'], position: { start: { line: 0 } }, alias: 'Ada' });
	assert.deepEqual(rows, [{ key: 'status', value: 'open' }]);
	const text = formatNoteMetadata({
		path: 'People/Ada.md',
		size: 1536,
		created: '2026-12-03 15:04',
		modified: '2026-12-03 15:10',
		words: 4,
		headings: 1,
		frontmatter: rows,
		tags: ['person', 'person'],
		aliases: ['Ada'],
		links: ['People/Bea.md'],
	});
	assert.match(text, /^People\/Ada\.md/);
	assert.match(text, /Size 1\.5 kB\. Created 2026-12-03 15:04\. Modified 2026-12-03 15:10\. 4 words\. 1 heading\./);
	assert.match(text, /Frontmatter:\n- status: open/);
	assert.match(text, /Tags:\n- person/);
	assert.doesNotMatch(text, /person\n- person/);
	assert.match(text, /Aliases:\n- Ada/);
	assert.match(text, /Links:\n- People\/Bea\.md/);
	assert.doesNotMatch(text, /wrote notes/);
});

test('open notes name the active tab and skip a duplicate', () => {
	const text = formatOpenNotes([
		{ path: 'People/Bea.md', active: false },
		{ path: 'People/Ada.md', active: true },
		{ path: 'People/Ada.md', active: false },
		{ path: '.obsidian/workspace.json', active: false },
	], configDir);
	assert.equal(text, 'Open notes:\n- People/Ada.md (active)\n- People/Bea.md');
	assert.equal(formatOpenNotes([], configDir), 'No notes are open.');
});

test('a folder tree lists folders and notes below a path', () => {
	const text = formatTree([
		{ path: 'People/Work', kind: 'folder' },
		{ path: 'People/Ada.md', kind: 'note' },
		{ path: 'People/Work', kind: 'folder' },
		{ path: '.obsidian/plugins', kind: 'folder' },
	], configDir);
	assert.equal(text, '- note People/Ada.md\n- folder People/Work');
	assert.equal(formatTree([], configDir), 'Nothing is below that folder.');
});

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

const properties: PropertyNote[] = [
	{ path: 'People/Ada.md', frontmatter: { status: 'open', tags: ['person', 'contact'], position: { start: { line: 0 } } } },
	{ path: 'People/Bea.md', frontmatter: { Status: 'done', tags: ['person'] } },
	{ path: 'Inbox/Loose.md', frontmatter: null },
];

test('property names count notes and a prefix narrows them', () => {
	const text = formatPropertyNames(properties, null);
	assert.match(text, /status \(2 notes\)/i);
	assert.match(text, /tags \(2 notes\)/);
	assert.doesNotMatch(text, /position/);
	const narrowed = formatPropertyNames(properties, 'sta');
	assert.match(narrowed, /status/i);
	assert.doesNotMatch(narrowed, /tags/);
	assert.equal(formatPropertyNames(properties, 'missing'), 'No properties under missing.');
});

test('one property lists its values and a list counts each item', () => {
	const text = formatPropertyValues(properties, 'tags');
	assert.match(text, /person \(2 notes\)/);
	assert.match(text, /contact \(1 note\)/);
	assert.match(formatPropertyValues(properties, 'status'), /open \(1 note\)/);
	assert.match(formatPropertyValues(properties, 'status'), /done \(1 note\)/);
	assert.equal(formatPropertyValues(properties, 'missing'), 'No notes have missing.');
});

test('a property match returns the path and frontmatter', () => {
	const notes: PropertyNote[] = [
		...properties,
		{ path: 'Tasks/One.md', frontmatter: { done: true, count: 1, aliases: ['Ada Lovelace'] } },
		{ path: 'People/Cara.md', frontmatter: { status: 'contacted', tags: ['person'] } },
	];
	const contact = formatPropertyNotes(notes, { property: 'tags', value: 'contact', missing: false });
	assert.match(contact, /Notes where tags is contact:/);
	assert.match(contact, /People\/Ada\.md/);
	assert.match(contact, /status: open/);
	assert.doesNotMatch(contact, /Bea|Cara|contacted/);
	const status = formatPropertyNotes(notes, { property: 'status', value: 'DONE', missing: false }, 'People');
	assert.match(status, /Notes in People where status is done:/);
	assert.match(status, /People\/Bea\.md/);
	assert.doesNotMatch(status, /Ada\.md/);
	assert.match(formatPropertyNotes(notes, { property: 'done', value: 'true', missing: false }), /Tasks\/One\.md/);
	assert.match(formatPropertyNotes(notes, { property: 'count', value: '1', missing: false }), /Tasks\/One\.md/);
	assert.doesNotMatch(formatPropertyNotes(notes, { property: 'count', value: '10', missing: false }), /Tasks\/One\.md/);
	assert.match(formatPropertyNotes(notes, { property: 'aliases', value: 'ada lovelace', missing: false }), /Tasks\/One\.md/);
	assert.doesNotMatch(formatPropertyNotes(notes, { property: 'aliases', value: 'Ada', missing: false }), /Tasks\/One\.md/);
	const missing = formatPropertyNotes(notes, { property: 'status', value: null, missing: true });
	assert.match(missing, /Inbox\/Loose\.md/);
	assert.match(missing, /Tasks\/One\.md/);
	assert.doesNotMatch(missing, /Ada\.md|Bea\.md|Cara\.md/);
	assert.equal(formatPropertyNotes(notes, { property: 'status', value: 'gone', missing: false }), 'No notes match. Notes where status is gone.');
	assert.equal(formatPropertyNotes(notes, { property: ' ', value: 'open', missing: false }), 'Name a property.');
	assert.equal(formatPropertyNotes(notes, { property: 'status', value: ' ', missing: false }), 'Pass a value, or set missing to true.');
	assert.equal(formatPropertyNotes(notes, { property: 'status', value: 'open', missing: true }), 'Pass a value, or set missing to true.');
	assert.equal(formatPropertyNotes(notes, { property: 'due: date', value: 'today', missing: false }), 'A property name has no colon or line break.');
});

test('unresolved links list the source and the missing name', () => {
	const text = formatUnresolved([
		{ source: 'People/Bea.md', name: 'Missing' },
		{ source: 'People/Ada.md', name: 'Gone' },
	]);
	assert.match(text, /People\/Ada\.md: Gone/);
	assert.ok(text.indexOf('Ada') < text.indexOf('Bea'));
	assert.equal(formatUnresolved([]), 'No unresolved links.');
});

test('a heading link matches the heading and ignores a block id', () => {
	assert.equal(linkHeading('People/Ada#Plan', 'plan'), 'Plan');
	assert.equal(linkHeading('Ada#Plan%20B', 'Plan B'), 'Plan B');
	assert.equal(linkHeading('Ada#^block', 'block'), null);
	assert.equal(linkHeading('Ada', 'Plan'), null);
	const text = formatHeadingLinks([{ source: 'Notes/Log.md', heading: 'Plan' }], 'Plan');
	assert.match(text, /Notes\/Log\.md: Plan/);
	assert.equal(formatHeadingLinks([], 'Plan'), 'No notes link to Plan.');
});

test('recent notes list opened, changed, and created paths', () => {
	const text = formatRecent(
		['People/Ada.md', '.obsidian/workspace.json', 'People/Ada.md'],
		[{ path: 'Old.md', time: 1 }, { path: 'New.md', time: 3 }, { path: 'Mid.md', time: 2 }],
		[{ path: 'Old.md', time: 3 }, { path: 'New.md', time: 1 }],
		configDir,
	);
	assert.match(text, /Opened recently:\n- People\/Ada\.md/);
	assert.doesNotMatch(text, /workspace/);
	assert.ok(text.indexOf('Changed recently:') < text.indexOf('- New.md'));
	assert.ok(text.indexOf('- New.md') < text.indexOf('- Mid.md'));
	assert.match(text, /Created recently:\n- Old\.md/);
	assert.equal(formatRecent(null, [], [], configDir), 'Opened recently:\nNot available.\n\nChanged recently:\nNone.\n\nCreated recently:\nNone.');
});
