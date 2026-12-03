// Runs one command. The working directory is chosen by the caller.
// A later sandbox tightens this. Stop kills the process.

import { execFile, spawn } from 'child_process';
import { CONTEXT_LIMIT } from './context';

export const COMMAND_TIMEOUT_MS = 120_000;
const OUTPUT_LIMIT = CONTEXT_LIMIT;

export function runProcess(command: string, cwd: string, timeoutMs = COMMAND_TIMEOUT_MS, whenStopped?: Promise<void>): Promise<string> {
	const windows = process.platform === 'win32';
	const shell = windows ? process.env.ComSpec || 'cmd.exe' : 'sh';
	const args = windows ? ['/d', '/s', '/c', command] : ['-c', command];
	return new Promise((resolve) => {
		let settled = false;
		let stopped = false;
		const finish = (text: string) => {
			if (settled) return;
			settled = true;
			resolve(text);
		};
		const child = execFile(shell, args, {
			cwd,
			windowsHide: true,
			timeout: timeoutMs,
			maxBuffer: OUTPUT_LIMIT,
			encoding: 'utf8',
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
			const status = typeof code === 'number' || typeof code === 'string' ? String(code) : 'unknown';
			finish(output ? `exit ${status}\n${output}` : `exit ${status}\n(no output)`);
		});
		void whenStopped?.then(() => {
			stopped = true;
			child.kill();
		});
	});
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
		const timer = setTimeout(() => {
			timedOut = true;
			child.kill();
		}, timeoutMs);
		child.on('error', () => {
			clearTimeout(timer);
			finish(false, 'The hook could not start.');
		});
		child.on('close', () => {
			clearTimeout(timer);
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
