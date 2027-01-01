import assert from 'node:assert/strict';
import { execFile } from 'child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { test } from 'node:test';
import { gitApplyArgs, gitBisectArgs, gitCommitVariantArgs, gitSubmoduleArgs, gitWorktreeArgs } from './git-args';
import { addGitRemote, applyGitHunk, checkoutGitTag, createGitBranch, createGitTag, deleteGitFile, deleteGitTag, discardGitFile, loadGitBranches, loadGitClient, loadGitFiles, loadGitLog, loadGitRemotes, loadGitTags, pruneGitRemote, pushGitTag, readGitClientDiff, readGitFilesBlame, readGitFilesContent, readGitFilesDiff, readGitFilesHistory, readGitLogDetail, removeGitRemote, renameGitBranch, renameGitFile, renameGitRemote, rootFolderIsRepo, setGitRemoteUrl, stageGitPaths, switchGitRemoteBranch, unstageGitPaths } from './git-client';
import { emptyGitLogQuery } from './git-log';
import { hunkPatch } from './git-status-view';

test('argv builders cover hunk apply, commit variants, bisect, submodules, and worktrees', () => {
	assert.deepEqual(gitApplyArgs(true, false).argv, ['apply', '--cached']);
	assert.deepEqual(gitApplyArgs(true, true).argv, ['apply', '--cached', '--reverse']);
	const reword = gitCommitVariantArgs('reword', 'New message', '');
	assert.equal('error' in reword, false);
	if (!('error' in reword)) assert.equal(reword.canonical, 'git commit --amend');
	const extend = gitCommitVariantArgs('extend', '', '');
	assert.equal('error' in extend, false);
	if (!('error' in extend)) assert.deepEqual(extend.argv, ['-c', 'commit.gpgsign=false', 'commit', '--amend', '--no-edit']);
	const fixup = gitCommitVariantArgs('fixup', '', 'abc123');
	assert.equal('error' in fixup, false);
	if (!('error' in fixup)) assert.equal(fixup.canonical, 'git commit --fixup=abc123');
	assert.deepEqual(gitBisectArgs('start', ''), { argv: ['bisect', 'start'], canonical: 'git bisect start', operands: [] });
	const submodule = gitSubmoduleArgs('update', '');
	assert.equal('error' in submodule, false);
	if (!('error' in submodule)) assert.deepEqual(submodule.argv, ['submodule', 'update']);
	const worktree = gitWorktreeArgs('list', '', '');
	assert.equal('error' in worktree, false);
	if (!('error' in worktree)) assert.deepEqual(worktree.argv, ['worktree', 'list']);
});

test('a root folder is a repository only after git init', async (t) => {
	if (!await gitReady()) {
		t.skip('git is not installed');
		return;
	}
	const root = mkdtempSync(path.join(tmpdir(), 'decaf-git-client-'));
	try {
		assert.equal(await rootFolderIsRepo(root), false);
		await git(root, ['init']);
		assert.equal(await rootFolderIsRepo(root), true);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test('the client stages a file, reads its hunk, and unstages it', async (t) => {
	if (!await gitReady()) {
		t.skip('git is not installed');
		return;
	}
	const root = mkdtempSync(path.join(tmpdir(), 'decaf-git-client-'));
	try {
		await git(root, ['init']);
		writeFileSync(path.join(root, 'note.txt'), 'one\n');
		await git(root, ['add', 'note.txt']);
		await git(root, ['-c', 'user.email=decaf@example.com', '-c', 'user.name=Decaf', 'commit', '-m', 'start']);
		writeFileSync(path.join(root, 'note.txt'), 'two\n');
		const nested = path.join(root, 'source', 'gui');
		mkdirSync(nested, { recursive: true });
		writeFileSync(path.join(nested, 'catalog.lisp'), 'one\n');
		const loaded = await loadGitClient(root, []);
		assert.equal('error' in loaded, false);
		if ('error' in loaded) return;
		assert.equal(loaded.status.unstaged.some((file) => file.path === 'note.txt'), true);
		assert.deepEqual(loaded.status.untracked.map((file) => file.path), ['source/gui/catalog.lisp']);
		const diff = await readGitClientDiff(root, 'note.txt', 'unstaged', []);
		assert.equal('error' in diff, false);
		if ('error' in diff) return;
		assert.equal(diff.files[0]?.hunks.length, 1);
		const patch = hunkPatch(diff.files[0]!, diff.files[0]!.hunks[0]!);
		const staged = await applyGitHunk(root, patch, 'stage', 'unstaged', []);
		assert.equal('error' in staged, false);
		const after = await loadGitClient(root, []);
		assert.equal('error' in after, false);
		if ('error' in after) return;
		assert.equal(after.status.staged.some((file) => file.path === 'note.txt'), true);
		const unstaged = await unstageGitPaths(root, ['note.txt'], []);
		assert.equal('error' in unstaged, false);
		const again = await stageGitPaths(root, ['note.txt'], []);
		assert.equal('error' in again, false);
		assert.equal(readFileSync(path.join(root, 'note.txt'), 'utf8').includes('two'), true);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test('the client header names Head, Merge, Push, and Tag', async (t) => {
	if (!await gitReady()) {
		t.skip('git is not installed');
		return;
	}
	const root = mkdtempSync(path.join(tmpdir(), 'decaf-git-client-'));
	try {
		await git(root, ['init', '-b', 'master']);
		writeFileSync(path.join(root, 'note.txt'), 'one\n');
		await git(root, ['add', 'note.txt']);
		await git(root, ['-c', 'user.email=decaf@example.com', '-c', 'user.name=Decaf', 'commit', '-m', 'start']);
		await git(root, ['tag', 'v1.0.0']);
		writeFileSync(path.join(root, 'note.txt'), 'two\n');
		await git(root, ['add', 'note.txt']);
		await git(root, ['-c', 'user.email=decaf@example.com', '-c', 'user.name=Decaf', 'commit', '-m', 'next']);
		await git(root, ['remote', 'add', 'origin', root]);
		await git(root, ['update-ref', 'refs/remotes/origin/master', 'HEAD']);
		await git(root, ['config', 'branch.master.remote', 'origin']);
		await git(root, ['config', 'branch.master.merge', 'refs/heads/master']);
		await git(root, ['config', 'remote.pushDefault', 'origin']);
		const loaded = await loadGitClient(root, []);
		assert.equal('error' in loaded, false);
		if ('error' in loaded) return;
		assert.equal(loaded.headers[0]?.label, 'Head');
		assert.equal(loaded.headers[0]?.name, 'master');
		assert.equal(loaded.headers[0]?.detail, 'next');
		assert.equal(loaded.headers[1]?.label, 'Merge');
		assert.equal(loaded.headers[1]?.name, 'origin/master');
		assert.equal(loaded.headers[1]?.detail, 'next');
		assert.equal(loaded.headers[2]?.label, 'Push');
		assert.equal(loaded.headers[2]?.name, 'origin/master');
		assert.equal(loaded.headers[2]?.detail, 'next');
		assert.equal(loaded.headers[3]?.label, 'Tag');
		assert.equal(loaded.headers[3]?.name, 'v1.0.0 (1)');
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test('the branch list names local and remote tips and can switch a remote branch', async (t) => {
	if (!await gitReady()) {
		t.skip('git is not installed');
		return;
	}
	const root = mkdtempSync(path.join(tmpdir(), 'decaf-git-branches-'));
	try {
		await git(root, ['init', '-b', 'master']);
		writeFileSync(path.join(root, 'note.txt'), 'one\n');
		await git(root, ['add', 'note.txt']);
		await git(root, ['-c', 'user.email=decaf@example.com', '-c', 'user.name=Decaf', 'commit', '-m', 'start']);
		await git(root, ['checkout', '-b', 'topic']);
		writeFileSync(path.join(root, 'note.txt'), 'two\n');
		await git(root, ['add', 'note.txt']);
		await git(root, ['-c', 'user.email=decaf@example.com', '-c', 'user.name=Decaf', 'commit', '-m', 'side']);
		await git(root, ['checkout', 'master']);
		await git(root, ['remote', 'add', 'origin', root]);
		await git(root, ['update-ref', 'refs/remotes/origin/master', 'master']);
		await git(root, ['update-ref', 'refs/remotes/origin/topic', 'topic']);
		await git(root, ['symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/master']);
		const listed = await loadGitBranches(root, []);
		assert.equal('error' in listed, false);
		if ('error' in listed) return;
		assert.deepEqual(listed.local.map((branch) => branch.name), ['master', 'topic']);
		assert.equal(listed.local[0]?.current, true);
		assert.equal(listed.local[0]?.subject, 'start');
		assert.equal(listed.local[1]?.ahead, 1);
		assert.equal(listed.local[1]?.behind, 0);
		assert.deepEqual(listed.remotes[0]?.branches.map((branch) => branch.name), ['origin/master', 'origin/topic']);
		const created = await createGitBranch(root, 'fresh', [], 'topic');
		assert.equal('error' in created, false);
		const renamed = await renameGitBranch(root, 'fresh', 'ready', []);
		assert.equal('error' in renamed, false);
		const switched = await switchGitRemoteBranch(root, 'origin/topic', []);
		assert.equal('error' in switched, false);
		const after = await loadGitClient(root, []);
		assert.equal('error' in after, false);
		if ('error' in after) return;
		assert.equal(after.currentBranch, 'topic');
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test('the remote list names fetch and push urls and can rename or remove a remote', async (t) => {
	if (!await gitReady()) {
		t.skip('git is not installed');
		return;
	}
	const root = mkdtempSync(path.join(tmpdir(), 'decaf-git-remotes-'));
	try {
		await git(root, ['init', '-b', 'master']);
		writeFileSync(path.join(root, 'note.txt'), 'one\n');
		await git(root, ['add', 'note.txt']);
		await git(root, ['-c', 'user.email=decaf@example.com', '-c', 'user.name=Decaf', 'commit', '-m', 'start']);
		await git(root, ['remote', 'add', 'origin', root]);
		const listed = await loadGitRemotes(root, []);
		assert.equal('error' in listed, false);
		if ('error' in listed) return;
		assert.equal(listed[0]?.name, 'origin');
		assert.equal((listed[0]?.fetchUrl.length ?? 0) > 0, true);
		assert.equal(listed[0]?.pushUrl, listed[0]?.fetchUrl);
		const added = await addGitRemote(root, 'upstream', 'https://example.com/upstream.git', []);
		assert.equal('error' in added, false);
		const renamed = await renameGitRemote(root, 'upstream', 'mirror', []);
		assert.equal('error' in renamed, false);
		const fetchUrl = await setGitRemoteUrl(root, 'mirror', 'https://example.com/mirror.git', false, []);
		assert.equal('error' in fetchUrl, false);
		const pushUrl = await setGitRemoteUrl(root, 'mirror', 'https://example.com/mirror-push.git', true, []);
		assert.equal('error' in pushUrl, false);
		const pruned = await pruneGitRemote(root, 'origin', []);
		assert.equal('error' in pruned, false);
		const after = await loadGitRemotes(root, []);
		assert.equal('error' in after, false);
		if ('error' in after) return;
		assert.deepEqual(after.map((remote) => remote.name).sort(), ['mirror', 'origin']);
		const mirror = after.find((remote) => remote.name === 'mirror');
		assert.equal(mirror?.fetchUrl, 'https://example.com/mirror.git');
		assert.equal(mirror?.pushUrl, 'https://example.com/mirror-push.git');
		const removed = await removeGitRemote(root, 'mirror', []);
		assert.equal('error' in removed, false);
		const left = await loadGitRemotes(root, []);
		assert.equal('error' in left, false);
		if ('error' in left) return;
		assert.deepEqual(left.map((remote) => remote.name), ['origin']);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test('the tag list names each subject and can create, checkout, push, or delete a tag', async (t) => {
	if (!await gitReady()) {
		t.skip('git is not installed');
		return;
	}
	const root = mkdtempSync(path.join(tmpdir(), 'decaf-git-tags-'));
	const remote = mkdtempSync(path.join(tmpdir(), 'decaf-git-tags-remote-'));
	try {
		await git(root, ['init', '-b', 'master']);
		writeFileSync(path.join(root, 'note.txt'), 'one\n');
		await git(root, ['add', 'note.txt']);
		await git(root, ['-c', 'user.email=decaf@example.com', '-c', 'user.name=Decaf', 'commit', '-m', 'start']);
		await git(remote, ['init', '--bare', '-b', 'master']);
		const light = await createGitTag(root, 'light', 'HEAD', '', []);
		assert.equal('error' in light, false);
		const noted = await createGitTag(root, 'noted', 'HEAD', 'Release note', []);
		assert.equal('error' in noted, false);
		const listed = await loadGitTags(root, []);
		assert.equal('error' in listed, false);
		if ('error' in listed) return;
		assert.deepEqual(listed.map((tag) => tag.name).sort(), ['light', 'noted']);
		assert.equal(listed.find((tag) => tag.name === 'light')?.subject, 'start');
		assert.equal(listed.find((tag) => tag.name === 'light')?.annotated, false);
		assert.equal(listed.find((tag) => tag.name === 'noted')?.subject, 'Release note');
		assert.equal(listed.find((tag) => tag.name === 'noted')?.annotated, true);
		await git(root, ['remote', 'add', 'origin', remote]);
		const pushed = await pushGitTag(root, 'noted', 'origin', []);
		assert.equal('error' in pushed, false);
		const checked = await checkoutGitTag(root, 'noted', []);
		assert.equal('error' in checked, false);
		const removed = await deleteGitTag(root, 'light', []);
		assert.equal('error' in removed, false);
		const left = await loadGitTags(root, []);
		assert.equal('error' in left, false);
		if ('error' in left) return;
		assert.deepEqual(left.map((tag) => tag.name), ['noted']);
	} finally {
		rmSync(root, { recursive: true, force: true });
		rmSync(remote, { recursive: true, force: true });
	}
});

test('the files tab lists the work tree and can read, blame, diff, and rename a file', async (t) => {
	if (!await gitReady()) {
		t.skip('git is not installed');
		return;
	}
	const root = mkdtempSync(path.join(tmpdir(), 'decaf-git-files-'));
	try {
		await git(root, ['init', '-b', 'master']);
		mkdirSync(path.join(root, 'src'));
		writeFileSync(path.join(root, 'src', 'note.txt'), 'one\n');
		writeFileSync(path.join(root, '.gitignore'), 'skip.log\n');
		await git(root, ['add', 'src/note.txt', '.gitignore']);
		await git(root, ['-c', 'user.email=decaf@example.com', '-c', 'user.name=Decaf', 'commit', '-m', 'start']);
		writeFileSync(path.join(root, 'src', 'note.txt'), 'two\n');
		writeFileSync(path.join(root, 'extra.txt'), 'loose\n');
		writeFileSync(path.join(root, 'skip.log'), 'ignored\n');
		const listed = await loadGitFiles(root, '', false, []);
		assert.equal('error' in listed, false);
		if ('error' in listed) return;
		assert.equal(listed.workTree, true);
		assert.equal(listed.paths.includes('src/note.txt'), true);
		assert.equal(listed.paths.includes('extra.txt'), true);
		assert.equal(listed.paths.includes('skip.log'), false);
		assert.deepEqual(listed.marks['src/note.txt'], ['unstaged']);
		assert.deepEqual(listed.marks['extra.txt'], ['untracked']);
		assert.equal(listed.sizes['src/note.txt'], 4);
		assert.equal(listed.sizes['extra.txt'], 6);
		const withIgnored = await loadGitFiles(root, '', true, []);
		assert.equal('error' in withIgnored, false);
		if ('error' in withIgnored) return;
		assert.equal(withIgnored.paths.includes('skip.log'), true);
		assert.deepEqual(withIgnored.marks['skip.log'], ['ignored']);
		assert.equal(withIgnored.sizes['skip.log'], 8);
		const contents = await readGitFilesContent(root, '', 'src/note.txt', []);
		assert.equal('error' in contents, false);
		if ('error' in contents) return;
		assert.equal(contents.kind, 'text');
		assert.equal(contents.text, 'two\n');
		const blame = await readGitFilesBlame(root, '', 'src/note.txt', []);
		assert.equal('error' in blame, false);
		if ('error' in blame) return;
		assert.equal(blame[0]?.text, 'two');
		const diff = await readGitFilesDiff(root, '', 'HEAD', 'src/note.txt', []);
		assert.equal('error' in diff, false);
		if ('error' in diff) return;
		assert.match(diff.text, /two/);
		const history = await readGitFilesHistory(root, '', 'src/note.txt', []);
		assert.equal('error' in history, false);
		if ('error' in history) return;
		assert.equal(history[0]?.subject, 'start');
		const old = await loadGitFiles(root, 'HEAD', false, []);
		assert.equal('error' in old, false);
		if ('error' in old) return;
		assert.equal(old.workTree, false);
		assert.equal(old.sizes['src/note.txt'], 4);
		const oldText = await readGitFilesContent(root, 'HEAD', 'src/note.txt', []);
		assert.equal('error' in oldText, false);
		if ('error' in oldText) return;
		assert.equal(oldText.text, 'one\n');
		const renamed = await renameGitFile(root, 'extra.txt', 'moved.txt', []);
		assert.equal('error' in renamed, false);
		assert.equal(readFileSync(path.join(root, 'moved.txt'), 'utf8'), 'loose\n');
		const discarded = await discardGitFile(root, 'src/note.txt', false, []);
		assert.equal('error' in discarded, false);
		assert.equal(readFileSync(path.join(root, 'src', 'note.txt'), 'utf8'), 'one\n');
		const removed = await deleteGitFile(root, 'moved.txt', []);
		assert.equal('error' in removed, false);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
});

test('the log lists commits and a selected commit names its files', async (t) => {
	if (!await gitReady()) {
		t.skip('git is not installed');
		return;
	}
	const root = mkdtempSync(path.join(tmpdir(), 'decaf-git-log-'));
	try {
		await git(root, ['init', '-b', 'master']);
		writeFileSync(path.join(root, 'note.txt'), 'one\n');
		await git(root, ['add', 'note.txt']);
		await git(root, ['-c', 'user.email=decaf@example.com', '-c', 'user.name=Decaf', 'commit', '-m', 'start']);
		writeFileSync(path.join(root, 'note.txt'), 'two\n');
		await git(root, ['add', 'note.txt']);
		await git(root, ['-c', 'user.email=decaf@example.com', '-c', 'user.name=Decaf', 'commit', '-m', 'next']);
		const log = await loadGitLog(root, emptyGitLogQuery(), []);
		assert.equal('error' in log, false);
		if ('error' in log) return;
		const commits = log.rows.flatMap((row) => row.commit ? [row.commit] : []);
		assert.equal(commits[0]?.subject, 'next');
		assert.equal(commits[1]?.subject, 'start');
		assert.equal(commits[0]?.head, true);
		const detail = await readGitLogDetail(root, commits[0]?.id ?? '', emptyGitLogQuery(), []);
		assert.equal('error' in detail, false);
		if ('error' in detail) return;
		assert.equal(detail.files.some((file) => file.newPath === 'note.txt' || file.oldPath === 'note.txt'), true);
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

function gitReady(): Promise<boolean> {
	return new Promise((resolve) => {
		execFile('git', ['--version'], { windowsHide: true }, (error) => resolve(!error));
	});
}
