import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatGitList, formatGitStatus, gitBlameArgs, gitCommandDenied, gitDiffArgs, gitLogArgs, gitLsFilesArgs, gitReflogArgs, gitShowArgs } from './git-args';

test('a deny rule matches the canonical git line and not a message', () => {
	const rules = [{ kind: 'command' as const, effect: 'deny' as const, pattern: 'git commit' }];
	assert.equal(gitCommandDenied('git commit', ['hello'], rules), 'Decaf denied that command.');
	assert.equal(gitCommandDenied('git commit', ['git push origin'], rules), 'Decaf denied that command.');
	assert.equal(gitCommandDenied('git status', ['git push origin'], [{ kind: 'command', effect: 'deny', pattern: 'git push' }]), null);
	assert.equal(gitCommandDenied('git add', ['git'], [{ kind: 'command', effect: 'deny', pattern: 'git push' }]), null);
	assert.equal(gitCommandDenied('git status --porcelain=v1 -b -unormal', [], [{ kind: 'command', effect: 'deny', pattern: 'git status' }]), 'Decaf denied that command.');
});

test('git status rewrites the porcelain branch line and keeps file lines', () => {
	assert.equal(formatGitStatus('## master\n', false), 'Branch master\nNo upstream');
	assert.equal(formatGitStatus('## master...origin/master [ahead 1]\n M src/git-run.ts\n?? notes/draft.md\n', false), 'Branch master\nUpstream origin/master\nAhead 1\n M src/git-run.ts\n?? notes/draft.md');
	assert.equal(formatGitStatus('## master...origin/master [ahead 1, behind 2]\n', false), 'Branch master\nUpstream origin/master\nAhead 1\nBehind 2');
	assert.equal(formatGitStatus('## master...origin/master [behind 2]\n', false), 'Branch master\nUpstream origin/master\nBehind 2');
	assert.equal(formatGitStatus('## master [ahead 1]\n', false), 'Branch master\nNo upstream\nAhead 1');
	assert.equal(formatGitStatus('## HEAD (no branch)\n', false), 'Detached');
	assert.equal(formatGitStatus('## No commits yet on master\n', false), 'No commits yet on master');
	assert.equal(formatGitStatus('## master\n', true), 'Linked work tree.\nBranch master\nNo upstream');
	const files = Array.from({ length: 41 }, (_, index) => `?? f${index}`);
	const listed = formatGitStatus(['## master', ...files].join('\n'), false);
	assert.equal(listed.includes('?? f39'), true);
	assert.equal(listed.includes('?? f40'), false);
	assert.equal(listed.endsWith('There are more.'), true);
});

test('git diff builds one argv and refuses a path that leaves the repository', () => {
	const staged = gitDiffArgs({ staged: true, stat: true });
	assert.equal('error' in staged, false);
	if (!('error' in staged)) {
		assert.deepEqual(staged.argv, ['diff', '--cached', '--stat']);
		assert.equal(staged.canonical, 'git diff --cached --stat');
	}
	const commit = gitDiffArgs({ commit: 'HEAD~1', paths: ['src/git-run.ts'] });
	assert.equal('error' in commit, false);
	if (!('error' in commit)) {
		assert.deepEqual(commit.argv, ['diff', 'HEAD~1', '--', 'src/git-run.ts']);
		assert.equal(commit.canonical, 'git diff HEAD~1');
		assert.equal(gitCommandDenied(commit.canonical, commit.operands, [{ kind: 'command', effect: 'deny', pattern: 'git push' }]), null);
	}
	assert.equal(diffError({ staged: true, commit: 'HEAD' }), 'Pass staged or a commit, not both.');
	assert.equal(diffError({ commit: '--cached' }), 'That name cannot start with a dash.');
	assert.equal(diffError({ paths: ['../secret'] }), 'That path cannot leave the repository.');
	assert.equal(diffError({ paths: ['/.git/config'] }), 'That path must stay inside the repository.');
	assert.equal(diffError({ paths: ['src/.git/config'] }), 'That path cannot leave the repository.');
	assert.equal(diffError({ paths: Array.from({ length: 41 }, () => 'a.txt') }), 'Pass at most 40 paths.');
	const denied = gitDiffArgs({});
	assert.equal('error' in denied, false);
	if (!('error' in denied)) assert.equal(gitCommandDenied(denied.canonical, denied.operands, [{ kind: 'command', effect: 'deny', pattern: 'git diff' }]), 'Decaf denied that command.');
});

test('git log asks for one extra commit and caps the list', () => {
	const built = gitLogArgs({ max: 2, commit: 'main..feature', paths: ['src/git-run.ts'] });
	assert.equal('error' in built, false);
	if (!('error' in built)) {
		assert.deepEqual(built.argv, ['log', '--oneline', '--decorate', '-n', '3', 'main..feature', '--', 'src/git-run.ts']);
		assert.equal(built.canonical, 'git log --oneline --decorate -n 3 main..feature');
	}
	assert.equal(logError({ max: 0 }), 'Pass a max from 1 to 100.');
	assert.equal(logError({ max: 101 }), 'Pass a max from 1 to 100.');
	assert.equal(logError({ max: 1.5 }), 'Pass a max from 1 to 100.');
	const lines = ['a', 'b', 'c'];
	assert.equal(formatGitList(lines.join('\n'), 2), 'a\nb\nThere are more.');
	assert.equal(formatGitList('a\n', 2), 'a');
});

test('git show reads one commit and refuses a range', () => {
	const built = gitShowArgs({ paths: ['src/git-run.ts'] });
	assert.equal('error' in built, false);
	if (!('error' in built)) assert.deepEqual(built.argv, ['show', '--format=medium', '--stat', '--patch', 'HEAD', '--', 'src/git-run.ts']);
	assert.equal(showError({ commit: 'main..feature' }), 'Pass one commit, not a range.');
	assert.equal(showError({ commit: 'HEAD^' }), '');
});

test('git blame takes one file and an optional commit', () => {
	const built = gitBlameArgs({ file: 'src/git-run.ts', commit: 'HEAD' });
	assert.equal('error' in built, false);
	if (!('error' in built)) {
		assert.deepEqual(built.argv, ['blame', '-w', 'HEAD', '--', 'src/git-run.ts']);
		assert.equal(built.canonical, 'git blame -w HEAD');
	}
	assert.equal(blameError({}), 'Pass a file.');
	assert.equal(blameError({ file: '../secret' }), 'That path cannot leave the repository.');
});

test('git ls-files lists tracked paths and can add untracked files', () => {
	const tracked = gitLsFilesArgs({});
	assert.equal('error' in tracked, false);
	if (!('error' in tracked)) assert.deepEqual(tracked.argv, ['ls-files']);
	const others = gitLsFilesArgs({ others: true, paths: ['src'] });
	assert.equal('error' in others, false);
	if (!('error' in others)) {
		assert.deepEqual(others.argv, ['ls-files', '-o', '--exclude-standard', '--', 'src']);
		assert.equal(others.canonical, 'git ls-files -o --exclude-standard');
	}
	assert.equal(formatGitList(Array.from({ length: 41 }, (_, index) => `f${index}`).join('\n'), 40).endsWith('There are more.'), true);
});

test('git reflog reads a capped list', () => {
	const built = gitReflogArgs({});
	assert.equal('error' in built, false);
	if (!('error' in built)) {
		assert.deepEqual(built.argv, ['reflog', '-n', '41']);
		assert.equal(built.canonical, 'git reflog -n 41');
		assert.equal(built.max, 40);
	}
	const capped = gitReflogArgs({ max: 100 });
	assert.equal('error' in capped, false);
	if (!('error' in capped)) assert.deepEqual(capped.argv, ['reflog', '-n', '101']);
	assert.equal(reflogError({ max: 0 }), 'Pass a max from 1 to 100.');
	assert.equal(reflogError({ max: 101 }), 'Pass a max from 1 to 100.');
});

function reflogError(args: Record<string, unknown>): string {
	const built = gitReflogArgs(args);
	return 'error' in built ? built.error : '';
}

function blameError(args: Record<string, unknown>): string {
	const built = gitBlameArgs(args);
	return 'error' in built ? built.error : '';
}

function showError(args: Record<string, unknown>): string {
	const built = gitShowArgs(args);
	return 'error' in built ? built.error : '';
}

function logError(args: Record<string, unknown>): string {
	const built = gitLogArgs(args);
	return 'error' in built ? built.error : '';
}

function diffError(args: Record<string, unknown>): string {
	const built = gitDiffArgs(args);
	return 'error' in built ? built.error : '';
}
