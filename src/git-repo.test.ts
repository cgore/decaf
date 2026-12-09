import assert from 'node:assert/strict';
import { execFile } from 'child_process';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { test } from 'node:test';
import { formatGitStatus } from './git-args';
import { classifyWorkTree, configFolderProblem, gitFolderProblem, probeRepo } from './git-repo';

test('a normal checkout is not a linked work tree', () => {
	const toplevel = process.platform === 'win32' ? 'C:\\repo' : '/repo';
	const gitDir = process.platform === 'win32' ? 'C:/repo/.git' : '/repo/.git';
	assert.equal(classifyWorkTree(toplevel, gitDir), false);
});

test('a linked work tree git dir is not the checkout .git', () => {
	const toplevel = process.platform === 'win32' ? 'D:\\wt' : '/wt';
	const gitDir = process.platform === 'win32' ? 'C:/repo/.git/worktrees/wt' : '/repo/.git/worktrees/wt';
	assert.equal(classifyWorkTree(toplevel, gitDir), true);
});

test('a git folder must be absolute and must not be a drive root', () => {
	assert.equal(gitFolderProblem('notes'), 'The path must be absolute.');
	assert.equal(gitFolderProblem('C:\\'), 'The path is a drive root.');
	assert.equal(gitFolderProblem('/'), 'The path is a drive root.');
	const folder = process.platform === 'win32' ? 'C:\\Users\\decaf' : '/tmp/decaf';
	assert.equal(gitFolderProblem(folder), null);
});

test('the configuration folder is refused and the vault root is not', () => {
	const vault = mkdtempSync(path.join(tmpdir(), 'decaf-git-'));
	const config = path.join(vault, '.obsidian');
	const note = path.join(vault, 'notes');
	mkdirSync(config);
	mkdirSync(note);
	try {
		assert.equal(configFolderProblem(config, vault, '.obsidian'), 'That path is inside the configuration folder.');
		assert.equal(configFolderProblem(path.join(config, 'plugins'), vault, '.obsidian'), 'That path is inside the configuration folder.');
		assert.equal(configFolderProblem(vault, vault, '.obsidian'), null);
		assert.equal(configFolderProblem(note, vault, '.obsidian'), null);
		assert.equal(gitFolderProblem('C:\\'), 'The path is a drive root.');
	} finally {
		rmSync(vault, { recursive: true, force: true });
	}
});

test('probe classifies a checkout, a subfolder, a worktree, and a bare repo', async (t) => {
	if (!await gitReady()) {
		t.skip('git is not installed');
		return;
	}
	const root = mkdtempSync(path.join(tmpdir(), 'decaf-git-repo-'));
	try {
		await git(root, ['init']);
		writeFileSync(path.join(root, 'readme.txt'), 'hello');
		await git(root, ['add', 'readme.txt']);
		await git(root, ['-c', 'user.email=decaf@example.com', '-c', 'user.name=Decaf', 'commit', '-m', 'start']);
		const sub = path.join(root, 'sub');
		mkdirSync(sub);
		const linked = path.join(root, '..', `decaf-wt-${path.basename(root)}`);
		await git(root, ['worktree', 'add', linked, 'HEAD']);
		const bare = path.join(root, '..', `decaf-bare-${path.basename(root)}`);
		await git(root, ['clone', '--bare', root, bare]);
		const checkout = await probeRepo(root);
		const child = await probeRepo(sub);
		const work = await probeRepo(linked);
		const empty = await probeRepo(bare);
		assert.equal(checkout.kind, 'repo');
		assert.equal(child.kind, 'repo');
		assert.equal(work.kind, 'repo');
		assert.equal(empty.kind, 'repo');
		if (checkout.kind === 'repo' && !checkout.repo.bare) assert.equal(checkout.repo.linked, false);
		if (child.kind === 'repo' && !child.repo.bare) assert.equal(child.repo.linked, false);
		if (work.kind === 'repo' && !work.repo.bare) assert.equal(work.repo.linked, true);
		if (empty.kind === 'repo') assert.equal(empty.repo.bare, true);
		rmSync(linked, { recursive: true, force: true });
		rmSync(bare, { recursive: true, force: true });
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test('a checkout status names the branch and an untracked file', async (t) => {
	if (!await gitReady()) {
		t.skip('git is not installed');
		return;
	}
	const root = mkdtempSync(path.join(tmpdir(), 'decaf-git-status-'));
	try {
		await git(root, ['init']);
		writeFileSync(path.join(root, 'note.txt'), 'hello');
		const status = await gitText(root, ['status', '--porcelain=v1', '-b', '-unormal']);
		const text = formatGitStatus(status, false);
		assert.equal(text.includes('##'), false);
		assert.equal(text.startsWith('No commits yet on ') || text.startsWith('Branch '), true);
		assert.equal(text.includes('?? note.txt'), true);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

function git(cwd: string, args: string[]): Promise<void> {
	return new Promise((resolve, reject) => {
		execFile('git', args, { cwd, windowsHide: true }, (error) => {
			if (error) reject(error);
			else resolve();
		});
	});
}

function gitText(cwd: string, args: string[]): Promise<string> {
	return new Promise((resolve, reject) => {
		execFile('git', args, { cwd, windowsHide: true, encoding: 'utf8' }, (error, stdout) => {
			if (error) reject(error);
			else resolve(stdout);
		});
	});
}

function gitReady(): Promise<boolean> {
	return new Promise((resolve) => {
		execFile('git', ['--version'], { windowsHide: true }, (error) => resolve(!error));
	});
}
