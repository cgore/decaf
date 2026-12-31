import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatGitTagDate, gitTagDefaultSelection, gitTagDir, gitTagNameWidth, gitTagNamed, gitTagSort, gitTagVersionCompare, parseGitTags, sortGitTags } from './git-tags';

test('for-each-ref keeps the tag subject and the create date', () => {
	const tags = parseGitTags([
		['1.6.0', 'tag', 'Version 1.6.0. Desktop only.', '200'].join('\0'),
		['1.5.0', 'commit', 'Set the public version to 1.5.0.', '100'].join('\0'),
	].join('\n'));
	assert.deepEqual(tags.map((tag) => tag.name), ['1.6.0', '1.5.0']);
	assert.equal(tags[0]?.subject, 'Version 1.6.0. Desktop only.');
	assert.equal(tags[0]?.annotated, true);
	assert.equal(tags[1]?.subject, 'Set the public version to 1.5.0.');
	assert.equal(tags[1]?.annotated, false);
	assert.equal(gitTagDefaultSelection(tags), '1.6.0');
	assert.equal(gitTagNamed(tags, '1.5.0')?.name, '1.5.0');
});

test('the newest tag starts selected, and an empty list selects none', () => {
	assert.equal(gitTagDefaultSelection([]), null);
	assert.equal(gitTagNamed([], '1.6.0'), null);
});

test('tags sort by date, version, or name, and each order can reverse', () => {
	const tags = parseGitTags([
		['1.5.1', 'tag', 'scanner', '30'].join('\0'),
		['1.10.0', 'tag', 'later', '20'].join('\0'),
		['1.6.0', 'tag', 'release', '40'].join('\0'),
		['notes', 'commit', 'note', '10'].join('\0'),
	].join('\n'));
	assert.deepEqual(sortGitTags(tags, 'date', 'desc').map((tag) => tag.name), ['1.6.0', '1.5.1', '1.10.0', 'notes']);
	assert.deepEqual(sortGitTags(tags, 'date', 'asc').map((tag) => tag.name), ['notes', '1.10.0', '1.5.1', '1.6.0']);
	assert.deepEqual(sortGitTags(tags, 'version', 'desc').map((tag) => tag.name), ['notes', '1.10.0', '1.6.0', '1.5.1']);
	assert.deepEqual(sortGitTags(tags, 'version', 'asc').map((tag) => tag.name), ['1.5.1', '1.6.0', '1.10.0', 'notes']);
	assert.deepEqual(sortGitTags(tags, 'name', 'asc').map((tag) => tag.name), ['1.10.0', '1.5.1', '1.6.0', 'notes']);
	assert.equal(gitTagVersionCompare('1.10.0', '1.6.0') > 0, true);
	assert.equal(gitTagSort('version'), 'version');
	assert.equal(gitTagSort('other'), 'date');
	assert.equal(gitTagDir(null, 'date'), 'desc');
	assert.equal(gitTagDir(null, 'name'), 'asc');
	assert.equal(gitTagDir('asc', 'date'), 'asc');
	const written = new Date(2026, 11, 28, 16, 27, 0);
	assert.equal(formatGitTagDate(written.getTime() / 1000), '2026-12-28 16:27');
	assert.equal(formatGitTagDate(0), '');
	assert.equal(gitTagNameWidth(tags), '1.10.0'.length);
	assert.equal(gitTagNameWidth([]), 4);
});
