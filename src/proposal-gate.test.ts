import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ProposalGate, queuedPreviewLead } from './proposal-gate';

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

test('a later preview says how many are already waiting', () => {
	assert.equal(queuedPreviewLead(0), '');
	assert.equal(queuedPreviewLead(1), 'This preview is queued behind 1 other. ');
	assert.equal(queuedPreviewLead(3), 'This preview is queued behind 3 others. ');
});
