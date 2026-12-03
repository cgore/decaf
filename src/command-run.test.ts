import assert from 'node:assert/strict';
import { tmpdir } from 'os';
import { test } from 'node:test';
import { runHook, runProcess, sandboxEnv, splitCommand } from './command-run';

const SHELL_NEEDED = 'That command needs a shell. The sandbox runs one program and its arguments.';

test('a command prints its output and its exit status', async () => {
	const text = await runProcess('node -e "process.stdout.write(\'decaf-ok\')"', tmpdir());
	assert.match(text, /^exit 0\n/);
	assert.match(text, /decaf-ok/);
});

test('a command is one program and its arguments', () => {
	assert.deepEqual(splitCommand('git status'), { program: 'git', args: ['status'] });
	assert.deepEqual(splitCommand('node -e "a b"'), { program: 'node', args: ['-e', 'a b'] });
	assert.deepEqual(splitCommand('echo $HOME'), { program: 'echo', args: ['$HOME'] });
	assert.deepEqual(splitCommand('node -e "a|b"'), { program: 'node', args: ['-e', 'a|b'] });
	assert.deepEqual(splitCommand('git status && git diff'), { error: SHELL_NEEDED });
	assert.deepEqual(splitCommand('git status | more'), { error: SHELL_NEEDED });
	assert.deepEqual(splitCommand('dir > out.txt'), { error: SHELL_NEEDED });
	assert.deepEqual(splitCommand('node -e "unterminated'), { error: 'That command has an unclosed quote.' });
	assert.deepEqual(splitCommand('   '), { error: 'Pass a command.' });
});

test('a shell command is refused before it starts', async () => {
	assert.equal(await runProcess('git status && git diff', tmpdir()), SHELL_NEEDED);
});

test('a quoted pipe is an argument', async () => {
	const text = await runProcess('node -e "process.stdout.write(\'a|b\')"', tmpdir());
	assert.match(text, /^exit 0\n/);
	assert.match(text, /a\|b/);
});

test('the sandbox keeps the path and leaves other variables out', async () => {
	const env = sandboxEnv({ Path: 'C:\\Windows', SECRET: 'no', HOME: 'C:\\Users\\me', windir: 'C:\\Windows' });
	assert.deepEqual(env, { Path: 'C:\\Windows', HOME: 'C:\\Users\\me', windir: 'C:\\Windows' });
	const previous = process.env.DECAF_SECRET_TEST;
	process.env.DECAF_SECRET_TEST = 'nope';
	try {
		const text = await runProcess('node -e "process.stdout.write(process.env.DECAF_SECRET_TEST || \'missing\')"', tmpdir());
		assert.match(text, /^exit 0\n/);
		assert.match(text, /missing/);
		assert.doesNotMatch(text, /nope/);
	} finally {
		if (previous === undefined) delete process.env.DECAF_SECRET_TEST;
		else process.env.DECAF_SECRET_TEST = previous;
	}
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
