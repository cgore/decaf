import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';

function runCheck(scriptName: string) {
	const script = path.join(process.cwd(), 'scripts', scriptName);
	const result = spawnSync(process.execPath, [script], { encoding: 'utf8' });
	assert.equal(result.status, 0, `${result.stdout ?? ''}${result.stderr ?? ''}`);
}

test('source stays clear of the community review findings and unsafe any', () => {
	runCheck('check-type-warnings.mjs');
});

test('community scanner stays clear', () => {
	runCheck('check-community-scan.mjs');
});
