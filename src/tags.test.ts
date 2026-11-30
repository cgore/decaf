import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canonicalTag, formatTagList, mergeTagCounts } from './tags';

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

test('a long tag list says how many were left out', () => {
	const counts = mergeTagCounts([['b', 'a', 'c']]);
	assert.match(formatTagList(counts, null, 2), /1 more tags are not listed/);
});
