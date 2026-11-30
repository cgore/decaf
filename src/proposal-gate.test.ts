import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ProposalGate } from './proposal-gate';

test('previews run one at a time and a later one sees the first', async () => {
	const gate = new ProposalGate();
	let current = 0;
	let peak = 0;
	const seen: boolean[] = [];
	await Promise.all([
		gate.run(async (already) => {
			seen.push(already);
			current += 1;
			peak = Math.max(peak, current);
			await new Promise((resolve) => setTimeout(resolve, 20));
			current -= 1;
			return { proposed: true, text: 'one' };
		}),
		gate.run(async (already) => {
			seen.push(already);
			current += 1;
			peak = Math.max(peak, current);
			await new Promise((resolve) => setTimeout(resolve, 20));
			current -= 1;
			return { proposed: false, text: 'two' };
		}),
	]);
	assert.equal(peak, 1);
	assert.deepEqual(seen, [false, true]);
});
