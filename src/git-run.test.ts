import assert from 'node:assert/strict';
import { execFile } from 'child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { test } from 'node:test';
import { tmpdir } from 'os';
import path from 'path';
import { gitPathEntries, gitTrueFile, noopGitEditor, runGit, runGitBytes } from './git-run';

test('a byte read keeps the raw git output', async (t) => {
	if (!await gitReady()) {
		t.skip('git is not installed');
		return;
	}
	const result = await runGitBytes(['--version'], tmpdir());
	assert.equal(result.code, 0);
	assert.match(result.stdout.toString('utf8'), /git version/);
});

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

test('a no-op git editor is true on PATH, or a quoted true above the exec path', () => {
	const root = mkdtempSync(path.join(tmpdir(), 'decaf-editor-lookup-'));
	try {
		const pathHit = path.join(root, 'path');
		mkdirSync(pathHit);
		writeFileSync(path.join(pathHit, process.platform === 'win32' ? 'true.exe' : 'true'), '');
		assert.equal(noopGitEditor(path.join(root, 'unused'), [pathHit]), 'true');
		const exec = path.join(root, 'Git', 'mingw64', 'libexec', 'git-core');
		mkdirSync(exec, { recursive: true });
		const trueFile = path.join(root, 'Git', 'usr', 'bin', 'true.exe');
		mkdirSync(path.dirname(trueFile), { recursive: true });
		writeFileSync(trueFile, '');
		const quoted = noopGitEditor(exec, []);
		assert.equal(quoted, `"${trueFile.replace(/\\/g, '/')}"`);
		assert.equal(quoted?.includes('git-core'), false);
		const sibling = path.join(root, 'beside');
		mkdirSync(sibling);
		writeFileSync(path.join(sibling, 'true.exe'), '');
		assert.equal(noopGitEditor(sibling, []), null);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test('a quoted editor path with a space does not fail to launch', async (t) => {
	if (!await gitReady()) {
		t.skip('git is not installed');
		return;
	}
	const exec = await runGit(['--exec-path'], tmpdir());
	const found = gitTrueFile(exec.code === 0 ? exec.stdout.trim() : '', gitPathEntries());
	if (!found) {
		t.skip('true is not installed');
		return;
	}
	const root = mkdtempSync(path.join(tmpdir(), 'decaf-editor-launch-'));
	try {
		const bin = path.join(root, 'editor dir', 'usr', 'bin');
		mkdirSync(bin, { recursive: true });
		const copy = path.join(bin, path.basename(found.file));
		copyFileSync(found.file, copy);
		const quoted = `"${copy.replace(/\\/g, '/')}"`;
		const repo = path.join(root, 'repo');
		mkdirSync(repo);
		const init = await runGit(['init'], repo);
		assert.equal(init.code, 0);
		writeFileSync(path.join(repo, 'note.txt'), 'hello\n');
		const added = await runGit(['add', '--', 'note.txt'], repo);
		assert.equal(added.code, 0);
		const result = await runGit(['commit'], repo, undefined, {
			GIT_EDITOR: quoted,
			GIT_SEQUENCE_EDITOR: quoted,
			GIT_AUTHOR_NAME: 'Decaf',
			GIT_AUTHOR_EMAIL: 'decaf@example.com',
			GIT_COMMITTER_NAME: 'Decaf',
			GIT_COMMITTER_EMAIL: 'decaf@example.com',
		});
		const output = `${result.stdout}\n${result.stderr}`;
		assert.equal(/problem with the editor/i.test(output), false);
		assert.match(output, /empty commit message/i);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

function gitReady(): Promise<boolean> {
	return new Promise((resolve) => {
		execFile('git', ['--version'], { windowsHide: true }, (error) => resolve(!error));
	});
}
