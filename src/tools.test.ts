import assert from 'node:assert/strict';
import { test } from 'node:test';
import { joinStatuses } from './tools';

test('several running tools share one status line', () => {
	assert.equal(joinStatuses([]), '');
	assert.equal(joinStatuses(['Reading A.md…']), 'Reading A.md…');
	assert.equal(joinStatuses(['Reading A.md…', 'Searching the vault…']), 'Reading A.md and searching the vault…');
	assert.equal(
		joinStatuses(['Reading A.md…', 'Searching the vault…', 'Fetching https://example.com…']),
		'Reading A.md, searching the vault, and fetching https://example.com…',
	);
});
