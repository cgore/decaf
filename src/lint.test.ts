import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';

test('source stays clear of the community review findings and unsafe any', () => {
	const script = path.join(process.cwd(), 'scripts', 'check-type-warnings.mjs');
	const result = spawnSync(process.execPath, [script], { encoding: 'utf8' });
	assert.equal(result.status, 0, `${result.stdout ?? ''}${result.stderr ?? ''}`);
});
