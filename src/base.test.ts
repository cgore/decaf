import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatBase, formatBaseFile } from './base';

test('a base lists filters, formulas, properties, and views', () => {
	const text = formatBase({
		filters: {
			and: [
				'file.hasTag("book")',
				{ not: ['file.inFolder("Templates")'] },
			],
		},
		formulas: { days_left: 'if(due, due)' },
		properties: {
			'note.status': { displayName: 'Status' },
			'formula.days_left': { displayName: 'Days left' },
		},
		summaries: { ratedAverage: 'values.mean()' },
		views: [
			{ type: 'table', name: 'Reading' },
			{ type: 'cards', name: 'Shelf' },
		],
	});
	assert.match(text, /Filters:\n- and\n  - file\.hasTag\("book"\)\n  - not\n    - file\.inFolder\("Templates"\)/);
	assert.match(text, /Formulas:\n- days_left/);
	assert.match(text, /Properties:\n- note\.status\n- formula\.days_left/);
	assert.match(text, /Summaries:\n- ratedAverage/);
	assert.match(text, /Views:\n- Reading \(table\)\n- Shelf \(cards\)/);
	assert.equal(formatBase({ filters: 'file.hasTag("project")' }), 'Filters:\n- file.hasTag("project")');
	assert.equal(formatBase({}), 'This base has no filters or properties.');
	assert.equal(formatBase(null), 'That base could not be read.');
	assert.equal(formatBase('not a base'), 'That base could not be read.');
});

test('a long property list is capped', () => {
	const properties: Record<string, unknown> = {};
	for (let index = 0; index < 41; index += 1) properties[`p${index}`] = {};
	const text = formatBase({ properties });
	assert.match(text, /- p39\n/);
	assert.doesNotMatch(text, /- p40/);
	assert.match(text, /1 more properties are not listed\./);
});

test('a base read keeps the file text and caps a long file', () => {
	const text = formatBaseFile({ filters: 'file.hasTag("person")' }, 'filters: file.hasTag("person")\n', 16);
	assert.match(text, /Filters:\n- file\.hasTag\("person"\)/);
	assert.match(text, /\n\nfilters: file\.ha\n\[truncated\]/);
	assert.match(text, /The file was truncated\./);
	assert.equal(formatBaseFile(null, ''), 'That base could not be read.\n\n(empty file)');
});
