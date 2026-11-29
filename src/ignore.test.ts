import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gitignoreMatcher } from './ignore';

test('gitignore names, globs, anchors, and exceptions', () => {
	const ignore = gitignoreMatcher([
		'# comment',
		'',
		'node_modules',
		'*.png',
		'/dist',
		'doc/*.html',
		'*.md',
		'!keep.md',
	].join('\n'));
	assert.equal(ignore('node_modules', true), true);
	assert.equal(ignore('pkg/node_modules', true), true);
	assert.equal(ignore('src/a.ts', false), false);
	assert.equal(ignore('a.png', false), true);
	assert.equal(ignore('img/a.png', false), true);
	assert.equal(ignore('a.png.txt', false), false);
	assert.equal(ignore('dist', true), true);
	assert.equal(ignore('src/dist', true), false);
	assert.equal(ignore('doc/a.html', false), true);
	assert.equal(ignore('doc/sub/a.html', false), false);
	assert.equal(ignore('notes/a.md', false), true);
	assert.equal(ignore('keep.md', false), false);
	assert.equal(ignore('dir/keep.md', false), false);
});
