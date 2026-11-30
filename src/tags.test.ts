import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canonicalTag, formatNoteTags, formatTagList, formatTaggedNotes, mergeTagCounts, type TaggedNote, type TagQuery } from './tags';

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

test('a long tag list says how many were left out', () => {
	const counts = mergeTagCounts([['b', 'a', 'c']]);
	assert.match(formatTagList(counts, null, 2), /1 more tags are not listed/);
});
