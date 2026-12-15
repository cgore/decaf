import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { SystemPieces } from './context';
import { addUsage, parseTokenUsage, usageCount, usageReport, type ChatUsage } from './usage';

test('a server usage object needs whole prompt and completion counts', () => {
	assert.equal(parseTokenUsage(null), null);
	assert.equal(parseTokenUsage({ prompt_tokens: 1.5, completion_tokens: 2 }), null);
	assert.equal(parseTokenUsage({ prompt_tokens: -1, completion_tokens: 2 }), null);
	assert.equal(usageCount('256k'), null);
	assert.deepEqual(parseTokenUsage({ prompt_tokens: 10, completion_tokens: 2 }), {
		prompt: 10,
		completion: 2,
		cached: null,
		reasoning: null,
	});
	assert.deepEqual(parseTokenUsage({
		prompt_tokens: 10,
		completion_tokens: 2,
		total_tokens: 12,
		prompt_tokens_details: { cached_tokens: 4 },
		completion_tokens_details: { reasoning_tokens: 1 },
	}), {
		prompt: 10,
		completion: 2,
		cached: 4,
		reasoning: 1,
	});
});

test('cached and reasoning stay unknown when one call omitted them', () => {
	const full: ChatUsage = { prompt: 10, completion: 2, cached: 4, reasoning: 1 };
	const bare: ChatUsage = { prompt: 3, completion: 1, cached: null, reasoning: null };
	assert.equal(addUsage(null, full), full);
	assert.equal(addUsage(full, null), full);
	assert.deepEqual(addUsage(full, bare), { prompt: 13, completion: 3, cached: null, reasoning: null });
	assert.deepEqual(addUsage(full, { prompt: 1, completion: 1, cached: 2, reasoning: 3 }), {
		prompt: 11,
		completion: 3,
		cached: 6,
		reasoning: 4,
	});
});

test('included lines stay out of the estimate and an empty draft adds nothing', () => {
	const pieces: SystemPieces = {
		text: 'abcd',
		intro: 'ab',
		instructions: 'cd',
		tools: 'tool',
		skills: '',
		tabs: 'tabs',
	};
	const report = usageReport({
		pieces,
		messages: [
			{ role: 'user', content: 'abcd' },
			{ role: 'assistant', content: 'abcd' },
		],
		draft: '   ',
		toolPayload: 'abcd',
		toolReminder: 'abcd',
		limit: 100,
		server: { prompt: 10, completion: 2, cached: 4, reasoning: 1 },
		serverTurns: 1,
	});
	const tokens = Object.fromEntries(report.rows.map((row) => [row.key, row.tokens]));
	assert.equal(tokens.system, 5);
	assert.equal(tokens.instructions, 1);
	assert.equal(tokens.tools, 1);
	assert.equal(tokens.tabs, 1);
	assert.equal(tokens.skills, undefined);
	assert.equal(tokens.you, 5);
	assert.equal(tokens.decaf, 5);
	assert.equal(tokens.reminder, 5);
	assert.equal(tokens.definitions, 5);
	assert.equal(tokens.draft, 0);
	assert.equal(report.used, 25);
	assert.equal(tokens.used, 25);
	assert.equal(tokens.free, 75);
	assert.equal(report.rows.find((row) => row.key === 'used')?.value, '25 tokens · 25%');
	assert.equal(report.rows.find((row) => row.key === 'instructions')?.included, true);
	assert.equal(report.rows.find((row) => row.key === 'instructions')?.title, 'Already inside the system prompt.');
	assert.equal(report.server?.prompt, 10);
	assert.equal(report.serverTurns, 1);
	const open = usageReport({ ...reportInput(pieces), limit: null });
	assert.equal(open.rows.some((row) => row.key === 'free'), false);
	assert.equal(open.rows.find((row) => row.key === 'used')?.value, '5 tokens');
});

function reportInput(pieces: SystemPieces) {
	return {
		pieces,
		messages: [] as { role: 'user' | 'assistant'; content: string }[],
		draft: '',
		toolPayload: '',
		toolReminder: '',
		limit: null as number | null,
		server: null,
		serverTurns: 0,
	};
}
