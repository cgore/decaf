import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatPlugins, pluginLabel } from './plugins';

test('enabled plugins list the id and the name', () => {
	const text = formatPlugins(
		[pluginLabel('dataview', 'Dataview'), pluginLabel('decaf', 'Decaf'), pluginLabel('decaf', 'Decaf again')],
		[pluginLabel('daily-notes', ''), pluginLabel('bookmarks', 'Bookmarks')],
	);
	assert.match(text, /Community plugins:\n- dataview: Dataview\n- decaf: Decaf/);
	assert.match(text, /Core plugins:\n- bookmarks: Bookmarks\n- daily-notes: Daily notes/);
	assert.equal(formatPlugins([], []), 'Community plugins:\nNone.\n\nCore plugins:\nNone.');
});
