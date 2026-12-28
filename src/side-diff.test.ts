import assert from 'node:assert/strict';
import { test } from 'node:test';
import { sideBySideDiff } from './side-diff';

test('a side-by-side diff lines a changed line up with its replacement', () => {
	const rows = sideBySideDiff('keep\nold line\ntail', 'keep\nnew line\ntail');
	assert.equal(rows.length, 3);
	assert.equal(rows[0]?.left.kind, 'same');
	assert.equal(rows[1]?.left.text, 'old line');
	assert.equal(rows[1]?.right.text, 'new line');
	assert.equal(rows[1]?.left.kind, 'change');
	assert.equal(rows[1]?.right.kind, 'change');
	assert.equal(rows[1]?.left.line, 2);
	assert.equal(rows[1]?.right.line, 2);
	assert.equal(rows[2]?.right.text, 'tail');
});

test('an added line leaves the other side blank so the later lines stay paired', () => {
	const rows = sideBySideDiff('one\nthree', 'one\ntwo\nthree');
	assert.equal(rows[1]?.left.kind, 'empty');
	assert.equal(rows[1]?.right.text, 'two');
	assert.equal(rows[1]?.right.kind, 'add');
	assert.equal(rows[2]?.left.text, 'three');
	assert.equal(rows[2]?.right.text, 'three');
});

test('a removed line leaves the new side blank', () => {
	const rows = sideBySideDiff('one\ntwo\nthree', 'one\nthree');
	assert.equal(rows[1]?.left.text, 'two');
	assert.equal(rows[1]?.left.kind, 'remove');
	assert.equal(rows[1]?.right.kind, 'empty');
	assert.equal(rows[2]?.left.text, 'three');
});

test('a changed line marks only the words that differ', () => {
	const rows = sideBySideDiff('the old value', 'the new value');
	const left = rows[0]?.left.spans.map((span) => `${span.kind}:${span.text}`) ?? [];
	const right = rows[0]?.right.spans.map((span) => `${span.kind}:${span.text}`) ?? [];
	assert.deepEqual(left, ['same:the ', 'remove:old', 'same: value']);
	assert.deepEqual(right, ['same:the ', 'add:new', 'same: value']);
});

test('a long unchanged stretch collapses around the change', () => {
	const before = Array.from({ length: 60 }, (_, index) => `line ${index}`).join('\n');
	const after = before.replace('line 30', 'changed 30');
	const rows = sideBySideDiff(before, after);
	assert.equal(rows.some((row) => row.left.kind === 'gap'), true);
	assert.equal(rows.some((row) => row.left.text === 'changed 30' || row.right.text === 'changed 30'), true);
	assert.equal(rows.length < 20, true);
});
