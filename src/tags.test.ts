import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canonicalTag, changeNoteTags, formatNoteTags, formatTagList, formatTaggedNotes, mergeTagCounts, renameNoteTags, tagChangePreview, type TaggedNote, type TagQuery } from './tags';

test('a tag keeps its name and rejects a bare number', () => {
	assert.deepEqual(canonicalTag(' #Contact/Work '), { tag: 'Contact/Work' });
	assert.equal('error' in canonicalTag('123'), true);
	assert.equal('error' in canonicalTag('contact/'), true);
	assert.equal('error' in canonicalTag(''), true);
});

test('the same tag on one note counts once, and case shares a row', () => {
	const counts = mergeTagCounts([['#Person', 'person', '#contact'], ['#person']]);
	assert.deepEqual(formatTagList(counts, null), ['Tags:', '- contact (1 note)', '- Person (2 notes)'].join('\n'));
});

test('a prefix keeps that tag and its children', () => {
	const counts = mergeTagCounts([['contact'], ['contact/work'], ['person']]);
	assert.match(formatTagList(counts, 'contact'), /contact \(1 note\)/);
	assert.match(formatTagList(counts, 'contact'), /contact\/work \(1 note\)/);
	assert.doesNotMatch(formatTagList(counts, 'contact'), /person/);
	assert.equal(formatTagList(counts, 'missing'), 'No tags under missing.');
});

function query(partial: Partial<TagQuery>): TagQuery {
	return { tags: [], untagged: false, nested: true, exclude: null, match: 'any', ...partial };
}

const notes: TaggedNote[] = [
	{ path: 'People/Ada.md', tags: ['person', 'contact'], frontmatter: { tags: ['person', 'contact'], telephone: '555' } },
	{ path: 'People/Bea.md', tags: ['contact/work'], frontmatter: { tags: ['contact/work'] } },
	{ path: 'Inbox/Loose.md', tags: [], frontmatter: null },
];

test('a tag search returns the path and frontmatter, and a parent includes children', () => {
	const text = formatTaggedNotes(notes, query({ tags: ['contact'] }));
	assert.match(text, /People\/Ada\.md/);
	assert.match(text, /telephone: 555/);
	assert.match(text, /People\/Bea\.md/);
	assert.doesNotMatch(text, /Loose/);
});

test('an exact tag skips children, all requires every tag, and exclude drops a note', () => {
	assert.doesNotMatch(formatTaggedNotes(notes, query({ tags: ['contact'], nested: false })), /Bea/);
	assert.match(formatTaggedNotes(notes, query({ tags: ['person', 'contact'], match: 'all' })), /Ada/);
	assert.doesNotMatch(formatTaggedNotes(notes, query({ tags: ['person', 'contact'], match: 'all' })), /Bea/);
	assert.doesNotMatch(formatTaggedNotes(notes, query({ tags: ['contact'], exclude: 'person' })), /Ada/);
});

test('tags on one note name frontmatter and the body', () => {
	const text = formatNoteTags('People/Ada.md', [
		{ tag: '#contact', where: 'frontmatter' },
		{ tag: 'contact', where: 'frontmatter' },
		{ tag: 'person', where: 'body' },
	]);
	assert.match(text, /- contact \(frontmatter\)/);
	assert.match(text, /- person \(body\)/);
	assert.equal(text.match(/contact/g)?.length, 1);
	assert.equal(formatNoteTags('People/Ada.md', []), 'No tags on People/Ada.md.');
});

test('untagged notes are listed on their own', () => {
	assert.match(formatTaggedNotes(notes, query({ untagged: true })), /Inbox\/Loose\.md/);
	assert.doesNotMatch(formatTaggedNotes(notes, query({ untagged: true })), /Ada/);
});

test('adding a tag extends the frontmatter list and leaves the body', () => {
	const note = '---\ntags:\n  - person\ncreated: 2026-11-30\n---\n\n# Ada\n';
	const changed = changeNoteTags(note, { add: ['contact'], remove: [], nested: false });
	assert.ok(!('error' in changed));
	if ('error' in changed) return;
	assert.equal(changed.summary, 'Add contact.');
	assert.match(changed.text, / {2}- person\n {2}- contact/);
	assert.match(changed.text, /created: 2026-11-30/);
	assert.match(changed.text, /# Ada/);
});

test('a note without frontmatter gains a tags list', () => {
	const changed = changeNoteTags('# Ada\n', { add: ['#contact'], remove: [], nested: false });
	assert.ok(!('error' in changed));
	if ('error' in changed) return;
	assert.match(changed.text, /^---\ntags:\n {2}- contact\n---\n\n# Ada\n/);
});

test('removing a tag clears frontmatter and the body, and a child tag stays', () => {
	const note = '---\ntags: [contact, contact/work]\n---\n\nSee #contact and #contact/work.\n```\n#contact\n```\n';
	const changed = changeNoteTags(note, { add: [], remove: ['contact'], nested: false });
	assert.ok(!('error' in changed));
	if ('error' in changed) return;
	assert.equal(changed.summary, 'Remove contact.');
	assert.match(changed.text, /tags: \[contact\/work\]/);
	assert.match(changed.text, /See {2}and #contact\/work/);
	assert.match(changed.text, /```\n#contact\n```/);
});

test('a nested remove also clears child tags', () => {
	const changed = changeNoteTags('---\ntags:\n  - contact/work\n---\n\n#contact\n', { add: [], remove: ['contact'], nested: true });
	assert.ok(!('error' in changed));
	if ('error' in changed) return;
	assert.match(changed.summary, /contact\/work/);
	assert.match(changed.summary, /contact\./);
	assert.doesNotMatch(changed.text, /contact/);
});

test('an existing tag is not added twice', () => {
	const changed = changeNoteTags('---\ntags:\n  - Contact\n---\n', { add: ['contact'], remove: [], nested: false });
	assert.deepEqual(changed, { error: 'That note already has those tags.' });
});

test('renaming a tag updates frontmatter and the body, and children follow', () => {
	const note = '---\ntags:\n  - contact\n  - contact/work\n---\n\nSee #contact and `#contact` in code.\n';
	const changed = renameNoteTags(note, 'contact', 'people', true);
	assert.ok(!('error' in changed));
	if ('error' in changed) return;
	assert.equal(changed.summary, 'Rename contact, contact/work to people, people/work.');
	assert.match(changed.text, / {2}- people\n {2}- people\/work/);
	assert.match(changed.text, /See #people and `#contact` in code/);
	const exact = renameNoteTags(note, '#contact', 'people', false);
	assert.ok(!('error' in exact));
	if ('error' in exact) return;
	assert.match(exact.text, /contact\/work/);
	assert.doesNotMatch(exact.text, / {2}- contact\n/);
});

test('the preview shows the inserted lines', () => {
	const before = '---\ntags:\n  - person\n---\n';
	const after = '---\ntags:\n  - person\n  - contact\n---\n';
	assert.match(tagChangePreview(before, after), /\+ {3}- contact/);
	assert.doesNotMatch(tagChangePreview(before, after), /person/);
});

test('a long tag list says how many were left out', () => {
	const counts = mergeTagCounts([['b', 'a', 'c']]);
	assert.match(formatTagList(counts, null, 2), /1 more tags are not listed/);
});
