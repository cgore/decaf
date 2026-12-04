import assert from 'node:assert/strict';
import { test } from 'node:test';
import moment from 'moment';
import { formatDate, formatStamp } from './date-format';

const PATTERNS = [
	'YYYY-MM-DD HH:mm',
	'YYYY-MM-DD HHmmss',
	'YYYY/MM/DD',
	'MMMM D, YYYY',
	'MMM D',
	'[Week] ww',
	'gggg-[W]ww',
	'GGGG-[W]WW',
	'h:mm A',
	'Do MMMM',
	'ddd, MMM D, YYYY h:mm:ss a',
	'Q [Q] YY dd dddd GG gg W w',
	'HH hh mm ss',
	'YYYY-MM-DD [at] HH:mm',
	'[[]',
	'[',
];

const SAMPLES = [
	new Date(2026, 10, 30, 15, 4, 7),
	new Date(2026, 0, 1, 0, 0, 0),
	new Date(2026, 11, 31, 23, 59, 59),
	new Date(2024, 0, 1, 12, 0, 0),
	new Date(2023, 0, 1, 0, 0, 0),
	new Date(2015, 0, 1, 0, 0, 0),
	new Date(2020, 11, 31, 0, 0, 0),
	new Date(2021, 0, 1, 0, 0, 0),
	new Date(1999, 11, 31, 0, 0, 0),
	new Date(2000, 1, 29, 0, 0, 0),
	new Date(2016, 0, 1, 0, 0, 0),
	new Date(0),
];

test('the fallback matches moment for the English tokens Decaf formats', () => {
	for (const when of SAMPLES) {
		for (const pattern of PATTERNS) {
			assert.equal(formatDate(when, pattern), moment(when).format(pattern), `${when.toISOString()} ${pattern}`);
		}
	}
});

const host = window as unknown as { moment?: (value?: number) => { format: () => string } };

test('formatStamp uses the host clock when Obsidian provides one', () => {
	const previous = host.moment;
	host.moment = (value?: number) => ({ format: () => (value === undefined ? 'now' : String(value)) });
	try {
		assert.equal(formatStamp('YYYY'), 'now');
		assert.equal(formatStamp('YYYY', 0), '0');
		assert.equal(formatStamp('YYYY-MM-DD HH:mm', new Date(2026, 10, 30, 15, 4, 7).getTime()), String(new Date(2026, 10, 30, 15, 4, 7).getTime()));
	} finally {
		if (previous) host.moment = previous;
		else delete host.moment;
	}
});

test('formatStamp matches the fallback when the host has no clock', () => {
	const previous = host.moment;
	delete host.moment;
	try {
		const when = new Date(2026, 10, 30, 15, 4, 7);
		assert.equal(formatStamp('YYYY-MM-DD HH:mm', when.getTime()), formatDate(when, 'YYYY-MM-DD HH:mm'));
		assert.equal(formatStamp('YYYY-MM-DD HH:mm', 0), formatDate(new Date(0), 'YYYY-MM-DD HH:mm'));
	} finally {
		if (previous) host.moment = previous;
	}
});
