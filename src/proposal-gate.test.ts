import assert from 'node:assert/strict';
import { test } from 'node:test';
import { acceptQueued, ProposalGate, queuedPreviewLead } from './proposal-gate';

test('previews run one at a time', async () => {
	const gate = new ProposalGate();
	let current = 0;
	let peak = 0;
	const order: string[] = [];
	await Promise.all([
		gate.run(async () => {
			current += 1;
			peak = Math.max(peak, current);
			await new Promise((resolve) => setTimeout(resolve, 20));
			current -= 1;
			order.push('one');
			return 'one';
		}),
		gate.run(async () => {
			current += 1;
			peak = Math.max(peak, current);
			await new Promise((resolve) => setTimeout(resolve, 20));
			current -= 1;
			order.push('two');
			return 'two';
		}),
	]);
	assert.equal(peak, 1);
	assert.deepEqual(order, ['one', 'two']);
});

test('accept all applies the open previews in order', async () => {
	const live = ['a', 'b'];
	const applied: string[] = [];
	await acceptQueued(live.slice(), () => live[0], async (item) => {
		applied.push(item);
		if (item === 'a') live.push('c');
		return true;
	}, () => {
		live.shift();
	});
	assert.deepEqual(applied, ['a', 'b']);
	assert.deepEqual(live, ['c']);
});

test('accept all stops on the preview that fails', async () => {
	const live = ['a', 'b', 'c'];
	const applied: string[] = [];
	await acceptQueued(live.slice(), () => live[0], async (item) => {
		applied.push(item);
		return item !== 'b';
	}, () => {
		live.shift();
	});
	assert.deepEqual(applied, ['a', 'b']);
	assert.deepEqual(live, ['b', 'c']);
});

test('accept all stops when the front preview is no longer the one it expected', async () => {
	const applied: string[] = [];
	let front: string | undefined = 'a';
	await acceptQueued(['a', 'b'], () => front, async (item) => {
		applied.push(item);
		front = 'other';
		return true;
	}, () => undefined);
	assert.deepEqual(applied, ['a']);
});

test('a later preview says how many are already waiting', () => {
	assert.equal(queuedPreviewLead(0), '');
	assert.equal(queuedPreviewLead(1), 'This preview is queued behind 1 other. ');
	assert.equal(queuedPreviewLead(3), 'This preview is queued behind 3 others. ');
});
