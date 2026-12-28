import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	gabCreditLines,
	gabCreditsUrl,
	gabUsageError,
	isGabBaseUrl,
	isGabConnection,
	parseGabCredits,
} from './gab-credits';

test('a Gab base URL is recognized and other servers are not', () => {
	assert.equal(isGabBaseUrl('https://gab.ai/v1'), true);
	assert.equal(isGabBaseUrl('https://gab.ai/v1/'), true);
	assert.equal(isGabBaseUrl('https://api.gab.ai/v1'), true);
	assert.equal(isGabBaseUrl('http://localhost:1234/v1'), false);
	assert.equal(isGabBaseUrl('https://api.x.ai/v1'), false);
	assert.equal(isGabConnection({ provider: 'compatible', baseUrl: 'https://gab.ai/v1' }), true);
	assert.equal(isGabConnection({ provider: 'xai', baseUrl: 'https://gab.ai/v1' }), false);
	assert.equal(gabCreditsUrl('https://gab.ai/v1'), 'https://gab.ai/v1/credits');
	assert.equal(gabCreditsUrl('https://gab.ai'), 'https://gab.ai/v1/credits');
});

test('a nested credits reply reports monthly and purchased balances', () => {
	const credits = parseGabCredits({
		object: 'credit_balance',
		monthly_allotment: {
			total: 2000,
			used: 450,
			remaining: 1550,
			reset_date: '2026-02-01T00:00:00Z',
		},
		purchased: { available: 500, paid_available: 400, earned_available: 100 },
		total_available: 2050,
		is_plus: true,
		is_plus_premium: false,
	});
	assert.equal(credits.plan, 'Plus');
	assert.equal(credits.monthlyRemaining, 1550);
	assert.equal(credits.purchased, 500);
	assert.equal(credits.totalAvailable, 2050);
	assert.deepEqual(gabCreditLines(credits, () => 'February 1, 2026, 12:00 AM'), [
		'Plus',
		'Monthly: 450 used, 1550 left of 2000',
		'Resets February 1, 2026, 12:00 AM',
		'Purchased credits: 500',
		'Total available: 2050',
	]);
});

test('a flat credits reply still reports the balance', () => {
	const credits = parseGabCredits({
		object: 'credit_balance',
		monthly_credits: 2000,
		monthly_used: 450,
		monthly_remaining: 1550,
		purchased_credits: 500,
		total_available: 2050,
		resets_at: '2026-02-01T00:00:00Z',
	});
	assert.equal(credits.plan, null);
	assert.deepEqual(gabCreditLines(credits, () => 'February 1, 2026, 12:00 AM'), [
		'Monthly: 450 used, 1550 left of 2000',
		'Resets February 1, 2026, 12:00 AM',
		'Purchased credits: 500',
		'Total available: 2050',
	]);
});

test('Plus Premium is named and a fractional credit keeps its decimals', () => {
	const credits = parseGabCredits({
		monthly_allotment: { remaining: 12.5 },
		total_available: 12.5,
		is_plus: true,
		is_plus_premium: true,
	});
	assert.deepEqual(gabCreditLines(credits, () => 'soon'), [
		'Plus Premium',
		'Monthly: 12.5 left',
		'Total available: 12.5',
	]);
});

test('a reply with no credit figure is refused', () => {
	assert.throws(() => parseGabCredits({ object: 'credit_balance' }), /credit balance/);
	assert.throws(() => parseGabCredits(null), /credit balance/);
});

test('a refused Gab key asks to check the key', () => {
	assert.equal(gabUsageError(401, { error: { message: 'Invalid API key', code: 'invalid_api_key' } }), 'The Gab API key was refused. Check the key on this account.');
	assert.equal(gabUsageError(403, { error: { message: 'Plus required', code: 'plus_required' } }), 'Gab API use needs Plus or Plus Premium.');
	assert.equal(gabUsageError(500, { error: { message: 'Billing service error' } }), 'Billing service error');
});
