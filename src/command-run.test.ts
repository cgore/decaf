import assert from 'node:assert/strict';
import { tmpdir } from 'os';
import { test } from 'node:test';
import { runHook, runProcess } from './command-run';

test('a command prints its output and its exit status', async () => {
	const text = await runProcess(process.platform === 'win32' ? 'echo decaf-ok' : 'echo decaf-ok', tmpdir());
	assert.match(text, /^exit 0\n/);
	assert.match(text, /decaf-ok/);
});

test('a hook blocks on a non-zero exit and allows exit 0', async () => {
	const cwd = tmpdir();
	const input = JSON.stringify({ tool: 'read_note', arguments: '{}' });
	const allow = process.platform === 'win32' ? 'exit /b 0' : 'exit 0';
	const deny = process.platform === 'win32' ? 'exit /b 1' : 'exit 1';
	assert.equal((await runHook(allow, input, cwd)).ok, true);
	const blocked = await runHook(deny, input, cwd);
	assert.equal(blocked.ok, false);
});

test('stop ends a command', async () => {
	const hanging = process.platform === 'win32' ? 'ping -n 30 127.0.0.1' : 'sleep 30';
	const text = await runProcess(hanging, tmpdir(), 30_000, Promise.resolve());
	assert.equal(text, 'The command was stopped.');
});
