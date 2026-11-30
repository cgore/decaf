import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isSteamBox } from './tab-icon';

test('the coffee steam marks are the short strokes above the cup', () => {
	assert.equal(isSteamBox({ y: 2, width: 0, height: 2 }), true);
	assert.equal(isSteamBox({ y: 8, width: 18, height: 13 }), false);
	assert.equal(isSteamBox({ y: 0, width: 0, height: 0 }), false);
	assert.equal(isSteamBox({ y: 1, width: 8, height: 2 }), false);
});
