import assert from 'node:assert/strict';
import { tmpdir } from 'os';
import { test } from 'node:test';
import { runProcess } from './command-run';

test('a command prints its output and its exit status', async () => {
	const text = await runProcess(process.platform === 'win32' ? 'echo decaf-ok' : 'echo decaf-ok', tmpdir());
	assert.match(text, /^exit 0\n/);
	assert.match(text, /decaf-ok/);
});

test('stop ends a command', async () => {
	const hanging = process.platform === 'win32' ? 'ping -n 30 127.0.0.1' : 'sleep 30';
	const text = await runProcess(hanging, tmpdir(), 30_000, Promise.resolve());
	assert.equal(text, 'The command was stopped.');
});
