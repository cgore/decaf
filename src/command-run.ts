// Runs one command as one program and its arguments. There is no shell.
// The environment keeps the path and a few system variables.
// A program can still open a file by its path. Stop kills the process.
// A hook command uses the shell.

import { execFile, spawn } from 'child_process';
import { CONTEXT_LIMIT } from './context';

export const COMMAND_TIMEOUT_MS = 120_000;
const OUTPUT_LIMIT = CONTEXT_LIMIT;
const SHELL_NEEDED = 'That command needs a shell. The sandbox runs one program and its arguments.';
const ENV_KEYS = new Set(['path', 'pathext', 'systemroot', 'windir', 'comspec', 'temp', 'tmp', 'home', 'userprofile']);

export function splitCommand(command: string): { program: string; args: string[] } | { error: string } {
	const tokens: string[] = [];
	let current = '';
	let quote = false;
	let quoted = false;
	for (let i = 0; i < command.length; i += 1) {
		const char = command[i] ?? '';
		if (quote) {
			if (char === '"') {
				quote = false;
				quoted = true;
			} else {
				current += char;
			}
			continue;
		}
		if (char === '"') {
			quote = true;
			continue;
		}
		if (/[|&;<>`\n]/.test(char)) return { error: SHELL_NEEDED };
		if (/\s/.test(char)) {
			if (current || quoted) tokens.push(current);
			current = '';
			quoted = false;
			continue;
		}
		current += char;
	}
	if (quote) return { error: 'That command has an unclosed quote.' };
	if (current || quoted) tokens.push(current);
	const program = tokens[0];
	if (!program) return { error: 'Pass a command.' };
	return { program, args: tokens.slice(1) };
}

export function sandboxEnv(source: NodeJS.ProcessEnv = process.env): Record<string, string> {
	const env: Record<string, string> = {};
	for (const [key, value] of Object.entries(source)) {
		if (value !== undefined && ENV_KEYS.has(key.toLowerCase())) env[key] = value;
	}
	return env;
}

export function runProcess(command: string, cwd: string, timeoutMs = COMMAND_TIMEOUT_MS, whenStopped?: Promise<void>): Promise<string> {
	const parsed = splitCommand(command);
	if ('error' in parsed) return Promise.resolve(parsed.error);
	return new Promise((resolve) => {
		let settled = false;
		let stopped = false;
		const finish = (text: string) => {
			if (settled) return;
			settled = true;
			resolve(text);
		};
		const child = execFile(parsed.program, parsed.args, {
			cwd,
			env: sandboxEnv(),
			windowsHide: true,
			timeout: timeoutMs,
			maxBuffer: OUTPUT_LIMIT,
			encoding: 'utf8',
			shell: false,
		}, (error, stdout, stderr) => {
			const output = capOutput(joinOutput(stdout, stderr));
			if (stopped) {
				finish('The command was stopped.');
				return;
			}
			if (!error) {
				finish(output ? `exit 0\n${output}` : 'exit 0\n(no output)');
				return;
			}
			const killed = Boolean((error as { killed?: boolean }).killed);
			if (killed) {
				finish(output ? `The command timed out.\n${output}` : 'The command timed out.');
				return;
			}
			const code = (error as { code?: unknown }).code;
			if (code === 'ENOENT') {
				finish('That program could not start.');
				return;
			}
			const status = typeof code === 'number' || typeof code === 'string' ? String(code) : 'unknown';
			finish(output ? `exit ${status}\n${output}` : `exit ${status}\n(no output)`);
		});
		void whenStopped?.then(() => {
			stopped = true;
			child.kill();
		});
	});
}

export interface ArgvResult {
	status: number | null;
	output: string;
	stdout: string;
	stderr: string;
	truncated: boolean;
	error: 'start' | 'timeout' | 'stopped' | null;
}

const ARG_TOKEN = /^[A-Za-z0-9_./:+@=\\-]+$/;

export function windowsArgvLine(program: string, args: readonly string[]): string | null {
	const tokens = [program, ...args];
	if (tokens.some((token) => token.length === 0 || !ARG_TOKEN.test(token))) return null;
	return tokens.join(' ');
}

export function runArgv(program: string, args: readonly string[], cwd: string, options?: { stdin?: string; timeoutMs?: number; maxOutput?: number; whenStopped?: Promise<void> }): Promise<ArgvResult> {
	const viaCmd = useWindowsCmd(program, args);
	const line = viaCmd ? windowsArgvLine(program, args) : null;
	if (viaCmd && !line) return Promise.resolve(emptyArgv('start'));
	const shell = process.env.ComSpec || 'cmd.exe';
	const command = viaCmd ? shell : program;
	const commandArgs = viaCmd ? ['/d', '/s', '/c', line ?? ''] : [...args];
	return new Promise((resolve) => {
		let settled = false;
		let stopped = false;
		let timedOut = false;
		const finish = (result: ArgvResult) => {
			if (settled) return;
			settled = true;
			resolve(result);
		};
		const child = spawn(command, commandArgs, {
			cwd,
			env: sandboxEnv(),
			windowsHide: true,
			shell: false,
		});
		const outChunks: Buffer[] = [];
		const errChunks: Buffer[] = [];
		let size = 0;
		let truncated = false;
		const limit = options?.maxOutput ?? OUTPUT_LIMIT;
		const take = (bucket: Buffer[], chunk: Buffer) => {
			size += chunk.length;
			if (size > limit) {
				truncated = true;
				child.kill();
				return;
			}
			bucket.push(chunk);
		};
		child.stdout?.on('data', (chunk: Buffer) => take(outChunks, chunk));
		child.stderr?.on('data', (chunk: Buffer) => take(errChunks, chunk));
		const timer = window.setTimeout(() => {
			timedOut = true;
			child.kill();
		}, options?.timeoutMs ?? COMMAND_TIMEOUT_MS);
		child.on('error', () => {
			window.clearTimeout(timer);
			finish(emptyArgv('start'));
		});
		child.on('close', (code) => {
			window.clearTimeout(timer);
			const stdout = Buffer.concat(outChunks).toString('utf8');
			const stderr = Buffer.concat(errChunks).toString('utf8').trim();
			const output = capOutput([stdout.trim(), stderr].filter((part) => part.length > 0).join('\n'));
			const status = typeof code === 'number' ? code : null;
			const error = stopped ? 'stopped' : timedOut ? 'timeout' : null;
			finish({ status, output, stdout, stderr, truncated, error });
		});
		void options?.whenStopped?.then(() => {
			stopped = true;
			child.kill();
		});
		if (options?.stdin !== undefined) child.stdin?.end(options.stdin);
		else child.stdin?.end();
	});
}

function emptyArgv(error: ArgvResult['error']): ArgvResult {
	return { status: null, output: '', stdout: '', stderr: '', truncated: false, error };
}

function useWindowsCmd(program: string, args: readonly string[]): boolean {
	if (process.platform !== 'win32' || !windowsArgvLine(program, args)) return false;
	const base = program.replace(/\\/g, '/').split('/').pop()?.toLowerCase() ?? '';
	return base === 'npm' || base === 'npx' || base.endsWith('.cmd') || base.endsWith('.bat');
}

export function runHook(command: string, input: string, cwd: string, timeoutMs = 10_000, whenStopped?: Promise<void>): Promise<{ ok: boolean; output: string }> {
	const windows = process.platform === 'win32';
	const shell = windows ? process.env.ComSpec || 'cmd.exe' : 'sh';
	const args = windows ? ['/d', '/s', '/c', command] : ['-c', command];
	return new Promise((resolve) => {
		let settled = false;
		let timedOut = false;
		let stopped = false;
		const finish = (ok: boolean, output: string) => {
			if (settled) return;
			settled = true;
			resolve({ ok, output });
		};
		const child = spawn(shell, args, { cwd, windowsHide: true });
		const chunks: Buffer[] = [];
		child.stdout?.on('data', (chunk: Buffer) => chunks.push(chunk));
		child.stderr?.on('data', (chunk: Buffer) => chunks.push(chunk));
		const timer = window.setTimeout(() => {
			timedOut = true;
			child.kill();
		}, timeoutMs);
		child.on('error', () => {
			window.clearTimeout(timer);
			finish(false, 'The hook could not start.');
		});
		child.on('close', () => {
			window.clearTimeout(timer);
			const output = capOutput(Buffer.concat(chunks).toString('utf8').trim());
			if (stopped) finish(false, 'Stopped.');
			else if (timedOut) finish(false, 'The hook timed out.');
			else finish(child.exitCode === 0, output);
		});
		void whenStopped?.then(() => {
			stopped = true;
			child.kill();
		});
		child.stdin?.end(input);
	});
}

function joinOutput(stdout: unknown, stderr: unknown): string {
	const out = typeof stdout === 'string' ? stdout.trim() : '';
	const err = typeof stderr === 'string' ? stderr.trim() : '';
	if (out && err) return `${out}\n${err}`;
	return out || err;
}

function capOutput(text: string): string {
	if (text.length <= OUTPUT_LIMIT) return text;
	return `${text.slice(0, OUTPUT_LIMIT)}\n[truncated]`;
}
