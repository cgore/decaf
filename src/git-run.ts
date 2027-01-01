// Runs one git argv list. There is no shell. Accept passes a new stop promise.

import { execFile } from 'child_process';
import { existsSync } from 'fs';
import path from 'path';
import { COMMAND_TIMEOUT_MS, sandboxEnv } from './command-run';
import { CONTEXT_LIMIT } from './context';

const MAX_BUFFER = 1_000_000;
const BYTES_MAX_BUFFER = 11_000_000;

export interface GitRunResult {
	code: number | null;
	stdout: string;
	stderr: string;
	timedOut: boolean;
	cut: boolean;
	enoent: boolean;
	stopped: boolean;
}

export function formatGitOutput(result: GitRunResult): string {
	if (result.stopped) return 'The command was stopped.';
	if (result.timedOut) return resultText(result) ? `The command timed out.\n${resultText(result)}` : 'The command timed out.';
	if (result.enoent) return 'Git is not installed. Decaf does not install it.';
	const text = capJoined(joinGitOutput(result.stdout, result.stderr), result.cut);
	if (result.code !== 0) return text && text !== '(no output)' ? `exit ${result.code ?? 'unknown'}\n${text}` : `exit ${result.code ?? 'unknown'}\n(no output)`;
	return text;
}

export function presentGitRead(result: GitRunResult, render: (stdout: string) => string): string {
	if (result.stopped || result.timedOut || result.enoent) return formatGitOutput(result);
	if (result.code !== 0 && !(result.cut && result.code === null)) return formatGitOutput(result);
	const err = result.stderr.trim();
	const body = render(result.stdout);
	const text = body && err ? `${body}\n${err}` : body || err;
	if (result.cut || text.length > CONTEXT_LIMIT) return `${text.slice(0, CONTEXT_LIMIT)}The output was cut at 100000 characters.`;
	return text || '(no output)';
}

export function joinGitOutput(stdout: string, stderr: string): string {
	const out = stdout.trim();
	const err = stderr.trim();
	if (out && err) return `${out}\n${err}`;
	return out || err;
}

export function gitPathEntries(env: Record<string, string> = sandboxEnv()): string[] {
	for (const [key, value] of Object.entries(env)) {
		if (key.toLowerCase() === 'path') return value.split(path.delimiter).filter((entry) => entry.length > 0);
	}
	return [];
}

export function gitTrueFile(execPath: string, pathEntries: readonly string[]): { env: string; file: string } | null {
	const pathNames = process.platform === 'win32' ? ['true.exe', 'true'] : ['true'];
	for (const entry of pathEntries) {
		for (const name of pathNames) {
			const file = path.join(entry, name);
			if (existsSync(file)) return { env: 'true', file };
		}
	}
	let current = execPath ? path.resolve(execPath) : '';
	for (let step = 0; step < 4 && current; step += 1) {
		for (const name of ['true.exe', 'true']) {
			const file = path.join(current, 'usr', 'bin', name);
			if (existsSync(file)) return { env: `"${file.replace(/\\/g, '/')}"`, file };
		}
		const parent = path.dirname(current);
		if (parent === current) break;
		current = parent;
	}
	return null;
}

export function noopGitEditor(execPath: string, pathEntries: readonly string[]): string | null {
	return gitTrueFile(execPath, pathEntries)?.env ?? null;
}

export function gitEditorEnv(execPath: string, pathEntries: readonly string[]): Record<string, string> {
	const editor = noopGitEditor(execPath, pathEntries);
	if (!editor) return {};
	return { GIT_EDITOR: editor, GIT_SEQUENCE_EDITOR: editor };
}

export interface GitBytesResult {
	code: number | null;
	stdout: Buffer;
	stderr: string;
	timedOut: boolean;
	cut: boolean;
	enoent: boolean;
	stopped: boolean;
}

export function runGit(args: readonly string[], cwd: string, whenStopped?: Promise<void>, extraEnv?: Record<string, string>, stdin?: string): Promise<GitRunResult> {
	return new Promise((resolve) => {
		let settled = false;
		let stopped = false;
		let timedOut = false;
		const finish = (result: GitRunResult) => {
			if (settled) return;
			settled = true;
			window.clearTimeout(timer);
			resolve(result);
		};
		const child = execFile('git', [...args], {
			cwd,
			env: { ...sandboxEnv(), GIT_TERMINAL_PROMPT: '0', ...extraEnv },
			windowsHide: true,
			maxBuffer: MAX_BUFFER,
			encoding: 'utf8',
			shell: false,
		}, (error, stdout, stderr) => {
			const out = typeof stdout === 'string' ? stdout : '';
			const err = typeof stderr === 'string' ? stderr : '';
			const code = error ? errorCode(error) : 0;
			const enoent = code === 'ENOENT';
			const cut = code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER';
			finish({
				code: typeof code === 'number' ? code : enoent || cut ? null : 1,
				stdout: out,
				stderr: err,
				timedOut,
				cut,
				enoent,
				stopped,
			});
		});
		const timer = window.setTimeout(() => {
			timedOut = true;
			child.kill();
		}, COMMAND_TIMEOUT_MS);
		if (stdin !== undefined) child.stdin?.end(stdin);
		void whenStopped?.then(() => {
			stopped = true;
			child.kill();
		});
	});
}

export function runGitBytes(args: readonly string[], cwd: string, whenStopped?: Promise<void>): Promise<GitBytesResult> {
	return new Promise((resolve) => {
		let settled = false;
		let stopped = false;
		let timedOut = false;
		const finish = (result: GitBytesResult) => {
			if (settled) return;
			settled = true;
			window.clearTimeout(timer);
			resolve(result);
		};
		const child = execFile('git', [...args], {
			cwd,
			env: { ...sandboxEnv(), GIT_TERMINAL_PROMPT: '0' },
			windowsHide: true,
			maxBuffer: BYTES_MAX_BUFFER,
			encoding: 'buffer',
			shell: false,
		}, (error, stdout, stderr) => {
			const out = Buffer.isBuffer(stdout) ? stdout : Buffer.from(typeof stdout === 'string' ? stdout : '');
			const err = Buffer.isBuffer(stderr) ? stderr.toString('utf8') : typeof stderr === 'string' ? stderr : '';
			const code = error ? errorCode(error) : 0;
			const enoent = code === 'ENOENT';
			const cut = code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER';
			finish({
				code: typeof code === 'number' ? code : enoent || cut ? null : 1,
				stdout: out,
				stderr: err,
				timedOut,
				cut,
				enoent,
				stopped,
			});
		});
		const timer = window.setTimeout(() => {
			timedOut = true;
			child.kill();
		}, COMMAND_TIMEOUT_MS);
		void whenStopped?.then(() => {
			stopped = true;
			child.kill();
		});
	});
}

function errorCode(error: Error): number | string | null {
	const code = (error as { code?: unknown }).code;
	if (typeof code === 'number' || typeof code === 'string') return code;
	return null;
}

function resultText(result: GitRunResult): string {
	return capJoined(joinGitOutput(result.stdout, result.stderr), result.cut);
}

function capJoined(text: string, cut: boolean): string {
	if (!text && !cut) return '(no output)';
	if (text.length > CONTEXT_LIMIT || cut) {
		const kept = text.slice(0, CONTEXT_LIMIT);
		return `${kept}The output was cut at 100000 characters.`;
	}
	return text || '(no output)';
}
