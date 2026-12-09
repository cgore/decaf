import assert from 'node:assert/strict';
import { execFile } from 'child_process';
import { test } from 'node:test';
import { tmpdir } from 'os';
import { runGit } from './git-run';

test('a live stop promise lets git finish', async (t) => {
	if (!await gitReady()) {
		t.skip('git is not installed');
		return;
	}
	let release = (): void => undefined;
	const stopped = new Promise<void>((resolve) => {
		release = resolve;
	});
	const result = await runGit(['--version'], tmpdir(), stopped);
	release();
	assert.equal(result.stopped, false);
	assert.equal(result.code, 0);
	assert.match(result.stdout, /git version/);
});

function gitReady(): Promise<boolean> {
	return new Promise((resolve) => {
		execFile('git', ['--version'], { windowsHide: true }, (error) => resolve(!error));
	});
}
