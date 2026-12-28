import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountUsageLines, parseAccountUsage, usageRequestError, XAI_USAGE_SIGN_IN } from './account-usage';

const credits = {
	config: {
		currentPeriod: {
			type: 'USAGE_PERIOD_TYPE_WEEKLY',
			start: '2026-12-22T06:48:14.323330+00:00',
			end: '2026-12-29T06:48:14.323330+00:00',
		},
		creditUsagePercent: 11,
		onDemandCap: { val: 0 },
		onDemandUsed: { val: 0 },
		prepaidBalance: { val: 0 },
		billingPeriodEnd: '2026-12-29T06:48:14.323330+00:00',
	},
};

test('a credits reply reports used and left for the weekly plan', () => {
	const usage = parseAccountUsage(credits, { subscription_tier_display: 'SuperGrok Plus' });
	assert.equal(usage.plan, 'SuperGrok Plus');
	assert.equal(usage.period, 'weekly');
	assert.equal(usage.usedPercent, 11);
	assert.equal(usage.resetsAt, Date.parse('2026-12-29T06:48:14.323330+00:00'));
	assert.equal(usage.prepaidCents, 0);
	assert.deepEqual(accountUsageLines(usage, () => 'December 29, 2026, 12:48 AM'), [
		'SuperGrok Plus',
		'Weekly: 11% used, 89% left',
		'Resets December 29, 2026, 12:48 AM',
		'Prepaid credit: $0.00',
		'On-demand usage is off.',
	]);
});

test('an omitted weekly percent means none used', () => {
	const usage = parseAccountUsage({
		config: {
			currentPeriod: {
				type: 'USAGE_PERIOD_TYPE_WEEKLY',
				start: '2026-12-22T06:48:14Z',
				end: '2026-12-29T06:48:14Z',
			},
		},
	}, null);
	assert.equal(usage.usedPercent, 0);
	assert.equal(usage.plan, null);
	assert.match(accountUsageLines(usage, () => 'soon')[0] ?? '', /0% used, 100% left/);
});

test('a legacy monthly pair becomes a percent', () => {
	const usage = parseAccountUsage({
		config: {
			monthlyLimit: { val: 200 },
			used: { val: 50 },
			billingPeriodEnd: '2027-01-01T00:00:00Z',
		},
	}, { subscription_tier: 'Pro+' });
	assert.equal(usage.usedPercent, 25);
	assert.equal(usage.period, null);
	assert.equal(usage.plan, 'Pro+');
	assert.equal(usage.resetsAt, Date.parse('2027-01-01T00:00:00Z'));
});

test('a reply with no usage figure is refused', () => {
	assert.throws(() => parseAccountUsage({ config: { prepaidBalance: { val: 400 } } }, null), /usage figure/);
	assert.throws(() => parseAccountUsage({ config: { creditUsagePercent: '11' } }, null), /usage figure/);
});

test('a fractional percent keeps one decimal', () => {
	const usage = parseAccountUsage({
		config: {
			creditUsagePercent: 15.54,
			currentPeriod: {
				type: 'USAGE_PERIOD_TYPE_MONTHLY',
				start: '2026-12-01T00:00:00Z',
				end: '2027-01-01T00:00:00Z',
			},
			onDemandCap: { val: 2500 },
			onDemandUsed: { val: 125 },
			prepaidBalance: {},
		},
	}, null);
	assert.deepEqual(accountUsageLines(usage, () => 'January 1, 2027, 12:00 AM'), [
		'Monthly: 15.5% used, 84.5% left',
		'Resets January 1, 2027, 12:00 AM',
		'Prepaid credit: $0.00',
		'On-demand: $1.25 of $25.00',
	]);
});

test('an expired sign-in asks to sign in again', () => {
	assert.equal(usageRequestError(401, { error: 'Invalid or expired credentials' }), 'Sign in again for this account in Decaf settings.');
	assert.equal(usageRequestError(500, { error: 'Billing service error' }), 'Billing service error');
	assert.match(XAI_USAGE_SIGN_IN, /Sign in with Grok/);
});
