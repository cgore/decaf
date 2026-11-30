import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dailyNotePath } from './daily';

test('a daily note uses the folder and the formatted date', () => {
	assert.deepEqual(dailyNotePath('Daily', '2026-11-30'), { path: 'Daily/2026-11-30.md' });
	assert.deepEqual(dailyNotePath('', '2026-11-30'), { path: '2026-11-30.md' });
	assert.deepEqual(dailyNotePath('Journal/', '2026/11/30'), { path: 'Journal/2026/11/30.md' });
	assert.equal('error' in dailyNotePath('Daily', ''), true);
	assert.equal('error' in dailyNotePath('.obsidian', '2026-11-30'), true);
	assert.equal('error' in dailyNotePath('Daily', '../2026-11-30'), true);
});
