import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatBookmarks, hasBookmark, removeBookmark, type BookmarkRecord } from './bookmarks';

const items: BookmarkRecord[] = [
	{ type: 'file', path: 'People/Ada.md' },
	{ type: 'group', title: 'Work', items: [{ type: 'file', path: 'People/Ada.md', subpath: '#Plan' }, { type: 'search', title: 'open' }] },
	{ type: 'folder', path: 'People' },
];

test('bookmarks list file and folder paths and skip a search', () => {
	const text = formatBookmarks(items);
	assert.match(text, /People\/Ada\.md\n/);
	assert.match(text, /People\/Ada\.md#Plan/);
	assert.match(text, /- People$/m);
	assert.doesNotMatch(text, /open/);
	assert.equal(hasBookmark(items, 'People/Ada.md#Plan'), true);
	assert.equal(hasBookmark(items, 'missing'), false);
});

test('removing a nested bookmark leaves the other items', () => {
	const copy = structuredClone(items);
	assert.equal(removeBookmark(copy, 'People/Ada.md#Plan'), true);
	assert.equal(hasBookmark(copy, 'People/Ada.md#Plan'), false);
	assert.equal(hasBookmark(copy, 'People'), true);
	assert.equal(removeBookmark(copy, 'missing'), false);
});
