import assert from 'node:assert/strict';
import { test } from 'node:test';
import { choiceQuestion, joinStatuses } from './tools';

test('a choice question keeps the list and can allow a typed answer', () => {
	assert.deepEqual(choiceQuestion('  Which note? ', [' the open note ', '', 'today'], true), {
		question: 'Which note?',
		choices: ['the open note', 'today'],
		allowCustom: true,
	});
	assert.deepEqual(choiceQuestion('Which?', ['a'], false), {
		question: 'Which?',
		choices: ['a'],
		allowCustom: false,
	});
	assert.equal('error' in choiceQuestion('Which note?', [], false), true);
	assert.equal('error' in choiceQuestion('Which note?', Array.from({ length: 13 }, (_, index) => `n${index}`), true), true);
	assert.equal('error' in choiceQuestion('Which note?', ['x'.repeat(201)], true), true);
	assert.equal('error' in choiceQuestion('', ['one'], true), true);
});

test('several running tools share one status line', () => {
	assert.equal(joinStatuses([]), '');
	assert.equal(joinStatuses(['Reading A.md…']), 'Reading A.md…');
	assert.equal(joinStatuses(['Reading A.md…', 'Searching the vault…']), 'Reading A.md and searching the vault…');
	assert.equal(
		joinStatuses(['Reading A.md…', 'Searching the vault…', 'Fetching https://example.com…']),
		'Reading A.md, searching the vault, and fetching https://example.com…',
	);
});
