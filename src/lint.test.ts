import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';

test('typed parameters are not passed an any value', () => {
	const script = path.join(process.cwd(), 'scripts', 'check-unsafe-argument.mjs');
	const result = spawnSync(process.execPath, [script], { encoding: 'utf8' });
	assert.equal(result.status, 0, `${result.stdout ?? ''}${result.stderr ?? ''}`);
});
