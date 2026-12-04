import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dailyNotePath } from './daily';

const configDir = '.obsidian';

test('a daily note uses the folder and the formatted date', () => {
	assert.deepEqual(dailyNotePath('Daily', '2026-11-30', configDir), { path: 'Daily/2026-11-30.md' });
	assert.deepEqual(dailyNotePath('', '2026-11-30', configDir), { path: '2026-11-30.md' });
	assert.deepEqual(dailyNotePath('Journal/', '2026/11/30', configDir), { path: 'Journal/2026/11/30.md' });
	assert.equal('error' in dailyNotePath('Daily', '', configDir), true);
	assert.equal('error' in dailyNotePath('.obsidian', '2026-11-30', configDir), true);
	assert.equal('error' in dailyNotePath('vault-config', '2026-11-30', 'vault-config'), true);
	assert.deepEqual(dailyNotePath('.obsidian', '2026-11-30', 'vault-config'), { path: '.obsidian/2026-11-30.md' });
	assert.equal('error' in dailyNotePath('Daily', '../2026-11-30', configDir), true);
});
