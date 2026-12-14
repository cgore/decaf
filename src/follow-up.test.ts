import assert from 'node:assert/strict';
import { test } from 'node:test';
import { followUpAction, joinFollowUps, queuePreview } from './follow-up';

test('a note typed while Decaf is writing queues, and an empty send reads the first one now', () => {
	assert.equal(followUpAction(false, 'hello', 0), 'send');
	assert.equal(followUpAction(false, '  ', 0), 'ignore');
	assert.equal(followUpAction(false, '', 2), 'send');
	assert.equal(followUpAction(false, 'hello', 2), 'send');
	assert.equal(followUpAction(true, 'hello', 0), 'queue');
	assert.equal(followUpAction(true, 'hello', 2), 'queue');
	assert.equal(followUpAction(true, '  ', 2), 'read-now');
	assert.equal(followUpAction(true, '', 0), 'ignore');
});

test('queued notes join into one turn', () => {
	assert.equal(joinFollowUps(['  one  ', '', 'two']), 'one\n\ntwo');
	assert.equal(joinFollowUps([]), '');
	assert.equal(joinFollowUps(['   ']), '');
});

test('a queued note previews as one line', () => {
	assert.equal(queuePreview('one\n\ntwo'), 'one two');
	assert.equal(queuePreview('short', 10), 'short');
	assert.equal(queuePreview('x'.repeat(20), 10), `${'x'.repeat(9)}…`);
});
