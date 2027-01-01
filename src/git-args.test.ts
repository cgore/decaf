import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatGitGrep, formatGitList, formatGitStatus, gitAddArgs, gitBlameArgs, gitBranchArgs, gitBranchCreateArgs, gitBranchDeleteArgs, gitBranchRenameArgs, gitCommandDenied, gitCommitArgs, gitDiffArgs, gitGrepArgs, gitFetchArgs, gitGrepUnknownOption, gitMvArgs, gitPullArgs, gitPullArgv, gitPushArgs, gitPushArgv, gitRmArgs, gitStashApplyArgs, gitStashDropArgs, gitStashListArgs, gitStashPopArgs, gitStashPushArgs, gitMergeAbortArgs, gitMergeArgs, gitCherryPickAbortArgs, gitCherryPickArgs, gitCleanArgs, gitCleanWrite, parseCleanDryRun, gitRebaseAbortArgs, gitResetArgs, gitRevertAbortArgs, gitRevertArgs, gitRebaseArgs, gitRebaseContinueArgs, gitRebaseSkipArgs, gitTagCheckoutArgs, gitTagCreateArgs, gitTagDeleteArgs, gitTagListArgs, gitTagPushArgs, stashListLine, gitLogArgs, gitLsFilesArgs, gitPublishedUpstream, gitReflogArgs, gitRemoteAddArgs, gitRemoteArgs, gitRemotePruneArgs, gitRemoteRemoveArgs, gitRemoteRenameArgs, gitRemoteSetUrlArgs, gitRestoreArgs, gitSearchTextMode, gitShowArgs, gitSwitchArgs, gitSwitchTrackArgs, gitUnstageArgs, formatGitRemotes, listedOrigin, redactGitRemoteText, upstreamRemote } from './git-args';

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

test('git grep searches a fixed string and caps the lines', () => {
	const built = gitGrepArgs({ query: 'hello world', paths: ['src'], max: 40 });
	assert.equal('error' in built, false);
	if (!('error' in built)) {
		assert.deepEqual(built.argv, ['grep', '-n', '-I', '-F', '-i', '--full-name', '--untracked', '-e', 'hello world', '--', 'src']);
		assert.deepEqual(built.retryArgv, ['grep', '-n', '-I', '-F', '-i', '--full-name', '-e', 'hello world', '--', 'src']);
		assert.equal(built.canonical, 'git grep -n -I -F -i --full-name --untracked -e');
		assert.equal(built.retryCanonical, 'git grep -n -I -F -i --full-name -e');
		assert.equal(built.canonical.includes('hello world'), false);
		assert.deepEqual(built.operands, ['hello world', 'src']);
	}
	assert.equal(grepError({}), 'Pass a query.');
	assert.equal(grepError({ query: '-n' }), 'That name cannot start with a dash.');
	assert.equal(grepError({ query: 'a', max: 101 }), 'Pass a max from 1 to 100.');
	const long = 'x'.repeat(201);
	const hits = Array.from({ length: 41 }, (_, index) => `src/f${index}.ts:${index + 1}:${index === 0 ? long : 'hit'}`);
	const formatted = formatGitGrep(hits.join('\n'), 40);
	assert.equal(formatted.includes(`${'x'.repeat(180)}…`), true);
	assert.equal(formatted.includes('x'.repeat(181)), false);
	assert.equal(formatted.includes('src/f40.ts'), false);
	assert.equal(formatted.endsWith('There are more.'), true);
	assert.equal(gitGrepUnknownOption('error: unknown option `untracked\''), true);
	assert.equal(gitGrepUnknownOption('fatal: not a git repository'), false);
	assert.equal(gitSearchTextMode({ legacy: true, versionControl: 'git' }), 'legacy');
	assert.equal(gitSearchTextMode({ legacy: true, versionControl: 'none' }), 'legacy');
	assert.equal(gitSearchTextMode({ legacy: false, versionControl: 'git' }), 'git');
	assert.equal(gitSearchTextMode({ legacy: false, versionControl: 'none' }), 'walk');
	assert.equal(gitSearchTextMode({ legacy: false, versionControl: 'git', type: 'vault' }), 'walk');
	assert.equal(gitSearchTextMode({ legacy: true, versionControl: 'git', type: 'vault' }), 'legacy');
	assert.equal(gitSearchTextMode({ legacy: false, versionControl: 'git', type: 'code' }), 'git');
	assert.equal(gitSearchTextMode({ legacy: false, versionControl: 'none', type: 'folder' }), 'walk');
	assert.equal(gitCommandDenied('git grep -n -I -F -i --full-name --untracked -e', ['secret'], [{ kind: 'command', effect: 'deny', pattern: 'git grep' }]), 'Decaf denied that command.');
});

test('git add stages paths or every change', () => {
	const paths = gitAddArgs({ paths: ['src/git-run.ts'] });
	assert.equal('error' in paths, false);
	if (!('error' in paths)) {
		assert.deepEqual(paths.argv, ['add', '--', 'src/git-run.ts']);
		assert.equal(paths.canonical, 'git add');
		assert.equal(paths.title, 'Stage 1 paths');
		assert.deepEqual(paths.preview, ['diff', '--stat', '--', 'src/git-run.ts']);
	}
	const all = gitAddArgs({ all: true });
	assert.equal('error' in all, false);
	if (!('error' in all)) {
		assert.deepEqual(all.argv, ['add', '-A']);
		assert.equal(all.canonical, 'git add -A');
		assert.equal(all.title, 'Stage every change');
	}
	assert.equal(addError({}), 'Pass paths or all.');
	assert.equal(addError({ all: true, paths: ['src'] }), 'Pass paths or all, not both.');
	assert.equal(addError({ all: 'yes' }), 'Pass all as true or false.');
});

test('git unstage restores the index and leaves the work tree', () => {
	const paths = gitUnstageArgs({ paths: ['src/git-run.ts'] });
	assert.equal('error' in paths, false);
	if (!('error' in paths)) {
		assert.deepEqual(paths.argv, ['restore', '--staged', '--', 'src/git-run.ts']);
		assert.equal(paths.canonical, 'git restore --staged');
		assert.equal(paths.title, 'Unstage 1 paths');
		assert.deepEqual(paths.preview, ['diff', '--cached', '--stat', '--', 'src/git-run.ts']);
	}
	const all = gitUnstageArgs({ all: true });
	assert.equal('error' in all, false);
	if (!('error' in all)) {
		assert.deepEqual(all.argv, ['restore', '--staged', ':/']);
		assert.equal(all.canonical, 'git restore --staged :/');
		assert.equal(all.title, 'Unstage everything');
	}
	assert.equal(unstageError({}), 'Pass paths or all.');
	assert.equal(unstageError({ all: true, paths: ['src'] }), 'Pass paths or all, not both.');
});

test('git commit passes the message and can amend', () => {
	const built = gitCommitArgs({ message: 'Ship the meter\n\nMore.', paths: ['src/a.ts'] });
	assert.equal('error' in built, false);
	if (!('error' in built)) {
		assert.deepEqual(built.argv, ['-c', 'commit.gpgsign=false', 'commit', '-m', 'Ship the meter\n\nMore.', '--', 'src/a.ts']);
		assert.equal(built.canonical, 'git commit');
		assert.equal(built.canonical.includes('Ship'), false);
		assert.deepEqual(built.operands, ['Ship the meter\n\nMore.', 'src/a.ts']);
		assert.equal(built.amend, false);
		assert.equal(built.title, 'Commit');
	}
	const amend = gitCommitArgs({ message: 'Fix the message', amend: true });
	assert.equal('error' in amend, false);
	if (!('error' in amend)) {
		assert.deepEqual(amend.argv, ['-c', 'commit.gpgsign=false', 'commit', '-m', 'Fix the message', '--amend']);
		assert.equal(amend.canonical, 'git commit --amend');
		assert.equal(amend.title, 'Amend the last commit');
	}
	assert.equal(commitError({ message: '   ' }), 'Pass a message.');
	assert.equal(commitError({ message: '-oops' }), 'That message cannot start with a dash.');
	assert.equal(commitError({ message: 'a'.repeat(10001) }), 'That message is too long.');
	assert.equal(gitPublishedUpstream('## master...origin/master\n'), 'origin/master');
	assert.equal(gitPublishedUpstream('## master...origin/master [behind 2]\n'), 'origin/master');
	assert.equal(gitPublishedUpstream('## master...origin/master [ahead 1]\n'), null);
	assert.equal(gitPublishedUpstream('## master...origin/master [ahead 1, behind 2]\n'), null);
	assert.equal(gitPublishedUpstream('## master\n'), null);
	assert.equal(gitCommandDenied('git commit', ['git push origin'], [{ kind: 'command', effect: 'deny', pattern: 'git push' }]), null);
});

test('git restore discards named work tree files', () => {
	const built = gitRestoreArgs({ paths: ['src/a.ts', 'src/b.ts'] });
	assert.equal('error' in built, false);
	if (!('error' in built)) {
		assert.deepEqual(built.argv, ['restore', '--worktree', '--', 'src/a.ts', 'src/b.ts']);
		assert.equal(built.canonical, 'git restore --worktree');
		assert.equal(built.title, 'Discard changes in 2 files');
		assert.deepEqual(built.preview, ['diff', '--', 'src/a.ts', 'src/b.ts']);
	}
	const sourced = gitRestoreArgs({ paths: ['src/a.ts'], source: 'HEAD' });
	assert.equal('error' in sourced, false);
	if (!('error' in sourced)) {
		assert.deepEqual(sourced.argv, ['restore', '--worktree', '--source', 'HEAD', '--', 'src/a.ts']);
		assert.equal(sourced.canonical, 'git restore --worktree --source HEAD');
	}
	assert.equal(restoreError({}), 'Pass paths.');
	assert.equal(restoreError({ paths: ['../secret'] }), 'That path cannot leave the repository.');
});

test('git branch lists local branches and can add remote-tracking branches', () => {
	const local = gitBranchArgs({});
	assert.equal('error' in local, false);
	if (!('error' in local)) {
		assert.deepEqual(local.argv, ['branch', '--list', '-vv']);
		assert.equal(local.canonical, 'git branch --list -vv');
		assert.equal(local.remote, false);
	}
	const remote = gitBranchArgs({ remote: true });
	assert.equal('error' in remote, false);
	if (!('error' in remote)) {
		assert.equal(remote.remote, true);
		assert.deepEqual(remote.remoteArgv, ['branch', '-r', '--list']);
		assert.equal(remote.remoteCanonical, 'git branch -r --list');
	}
	assert.equal(branchError({ remote: 'yes' }), 'Pass remote as true or false.');
});

test('git branch create names one branch and a start', () => {
	const built = gitBranchCreateArgs({ name: 'feature' });
	assert.equal('error' in built, false);
	if (!('error' in built)) {
		assert.deepEqual(built.argv, ['branch', 'feature', 'HEAD']);
		assert.equal(built.canonical, 'git branch feature HEAD');
		assert.equal(built.title, 'Create branch feature');
		assert.deepEqual(built.preview, ['log', '-1', '--oneline', 'HEAD']);
	}
	const start = gitBranchCreateArgs({ name: 'feature', start: 'HEAD~1' });
	assert.equal('error' in start, false);
	if (!('error' in start)) assert.deepEqual(start.argv, ['branch', 'feature', 'HEAD~1']);
	assert.equal(createError({}), 'Pass a branch name.');
	assert.equal(createError({ name: 'my feature' }), 'That name cannot contain a space.');
	assert.equal(createError({ name: '-topic' }), 'That name cannot start with a dash.');
	assert.equal(createError({ name: 'HEAD' }), 'That name cannot be HEAD.');
});

test('git switch names a branch or creates one', () => {
	const built = gitSwitchArgs({ branch: 'feature' });
	assert.equal('error' in built, false);
	if (!('error' in built)) {
		assert.deepEqual(built.argv, ['switch', '--', 'feature']);
		assert.equal(built.canonical, 'git switch');
		assert.deepEqual(built.operands, ['feature']);
		assert.equal(built.title, 'Switch to feature');
		assert.deepEqual(built.preview, ['status', '--porcelain=v1', '-b']);
	}
	const created = gitSwitchArgs({ branch: 'feature', create: true });
	assert.equal('error' in created, false);
	if (!('error' in created)) {
		assert.deepEqual(created.argv, ['switch', '-c', 'feature']);
		assert.equal(created.canonical, 'git switch -c feature');
		assert.equal(created.title, 'Create and switch to feature');
	}
	const start = gitSwitchArgs({ branch: 'feature', create: true, start: 'HEAD~1' });
	assert.equal('error' in start, false);
	if (!('error' in start)) {
		assert.deepEqual(start.argv, ['switch', '-c', 'feature', 'HEAD~1']);
		assert.equal(start.canonical, 'git switch -c feature HEAD~1');
		assert.deepEqual(start.operands, ['feature', 'HEAD~1']);
	}
	assert.equal(switchError({}), 'Pass a branch name.');
	assert.equal(switchError({ branch: 'my feature' }), 'That name cannot contain a space.');
	assert.equal(switchError({ branch: '-topic' }), 'That name cannot start with a dash.');
	assert.equal(switchError({ branch: 'HEAD' }), 'That name cannot be HEAD.');
	assert.equal(switchError({ branch: 'feature', start: 'HEAD~1' }), 'Pass start only with create.');
	assert.equal(switchError({ branch: 'feature', create: 'yes' }), 'Pass create as true or false.');
});

test('git branch rename and a remote switch name the branches', () => {
	const renamed = gitBranchRenameArgs({ from: 'topic', to: 'feature' });
	assert.equal('error' in renamed, false);
	if (!('error' in renamed)) {
		assert.deepEqual(renamed.argv, ['branch', '-m', '--', 'topic', 'feature']);
		assert.equal(renamed.canonical, 'git branch -m topic feature');
	}
	const tracked = gitSwitchTrackArgs({ branch: 'origin/topic' });
	assert.equal('error' in tracked, false);
	if (!('error' in tracked)) {
		assert.deepEqual(tracked.argv, ['switch', '--track', '--', 'origin/topic']);
		assert.equal(tracked.canonical, 'git switch --track');
	}
});

test('git branch delete uses -d unless force asks for -D', () => {
	const built = gitBranchDeleteArgs({ name: 'feature' });
	assert.equal('error' in built, false);
	if (!('error' in built)) {
		assert.deepEqual(built.argv, ['branch', '-d', 'feature']);
		assert.equal(built.canonical, 'git branch -d feature');
		assert.equal(built.force, false);
		assert.equal(built.title, 'Delete branch feature');
		assert.deepEqual(built.preview, ['merge-base', '--is-ancestor', 'feature', 'HEAD']);
	}
	const forced = gitBranchDeleteArgs({ name: 'feature', force: true });
	assert.equal('error' in forced, false);
	if (!('error' in forced)) {
		assert.deepEqual(forced.argv, ['branch', '-D', 'feature']);
		assert.equal(forced.canonical, 'git branch -D feature');
		assert.equal(forced.force, true);
	}
	assert.equal(deleteError({}), 'Pass a branch name.');
	assert.equal(deleteError({ name: 'my feature' }), 'That name cannot contain a space.');
	assert.equal(deleteError({ name: 'HEAD' }), 'That name cannot be HEAD.');
	assert.equal(deleteError({ name: 'feature', force: 'yes' }), 'Pass force as true or false.');
});

test('git remote lists remotes and hides a password', () => {
	const built = gitRemoteArgs();
	assert.deepEqual(built.argv, ['remote', '-v']);
	assert.equal(built.canonical, 'git remote -v');
	assert.deepEqual(built.operands, []);
	const secret = 'https://user:token@host/repo.git';
	const shown = redactGitRemoteText(formatGitRemotes(`origin\t${secret} (fetch)\norigin\tssh://git@host/repo.git (push)\n`));
	assert.equal(shown.includes('token'), false);
	assert.equal(shown.includes('https://<redacted>@host/repo.git'), true);
	assert.equal(shown.includes('ssh://git@host/repo.git'), true);
	const lines = Array.from({ length: 41 }, (_item, index) => `r${index}\thttps://example.com/r${index}.git (fetch)`);
	const capped = formatGitRemotes(lines.join('\n'));
	assert.equal(capped.includes('r39\t'), true);
	assert.equal(capped.includes('r40\t'), false);
	assert.equal(capped.endsWith('There are more.'), true);
});

test('git remote add accepts ssh and scp urls and refuses a password', () => {
	const withUser = gitRemoteAddArgs({ name: 'origin', url: 'ssh://git@github.com/org/repo.git' });
	assert.equal('error' in withUser, false);
	if (!('error' in withUser)) {
		assert.deepEqual(withUser.argv, ['remote', 'add', 'origin', 'ssh://git@github.com/org/repo.git']);
		assert.equal(withUser.canonical, 'git remote add origin ssh://git@github.com/org/repo.git');
		assert.equal(withUser.title, 'Add remote origin');
	}
	assert.equal('error' in gitRemoteAddArgs({ name: 'origin', url: 'ssh://github.com/org/repo.git' }), false);
	assert.equal('error' in gitRemoteAddArgs({ name: 'origin', url: 'git@github.com:org/repo.git' }), false);
	const password = 'https://user:token@host/repo.git';
	const refused = remoteAddError({ name: 'origin', url: password });
	assert.equal(refused, 'That URL cannot contain a password.');
	assert.equal(refused.includes('token'), false);
	assert.equal(remoteAddError({ name: 'origin', url: 'file:///tmp/repo.git' }), 'That URL cannot use the file scheme.');
	assert.equal(remoteAddError({}), 'Pass a remote name.');
	assert.equal(remoteAddError({ name: 'origin' }), 'Pass a URL.');
});

test('git remote remove names the remote', () => {
	const built = gitRemoteRemoveArgs({ name: 'origin' });
	assert.equal('error' in built, false);
	if (!('error' in built)) {
		assert.deepEqual(built.argv, ['remote', 'remove', 'origin']);
		assert.equal(built.canonical, 'git remote remove origin');
		assert.equal(built.title, 'Remove remote origin');
		assert.deepEqual(built.preview, ['remote', 'get-url', 'origin']);
	}
	assert.equal(remoteRemoveError({}), 'Pass a remote name.');
});

test('git remote rename, prune, and set-url name the remote', () => {
	const renamed = gitRemoteRenameArgs({ from: 'origin', to: 'upstream' });
	assert.equal('error' in renamed, false);
	if (!('error' in renamed)) {
		assert.deepEqual(renamed.argv, ['remote', 'rename', 'origin', 'upstream']);
		assert.equal(renamed.canonical, 'git remote rename origin upstream');
	}
	const pruned = gitRemotePruneArgs({ name: 'origin' });
	assert.equal('error' in pruned, false);
	if (!('error' in pruned)) {
		assert.deepEqual(pruned.argv, ['remote', 'prune', 'origin']);
		assert.equal(pruned.canonical, 'git remote prune origin');
	}
	const fetchUrl = gitRemoteSetUrlArgs({ name: 'origin', url: 'https://example.com/repo.git' });
	assert.equal('error' in fetchUrl, false);
	if (!('error' in fetchUrl)) {
		assert.deepEqual(fetchUrl.argv, ['remote', 'set-url', 'origin', 'https://example.com/repo.git']);
		assert.equal(fetchUrl.push, false);
	}
	const pushUrl = gitRemoteSetUrlArgs({ name: 'origin', url: 'ssh://git@example.com/repo.git', push: true });
	assert.equal('error' in pushUrl, false);
	if (!('error' in pushUrl)) {
		assert.deepEqual(pushUrl.argv, ['remote', 'set-url', '--push', 'origin', 'ssh://git@example.com/repo.git']);
		assert.equal(pushUrl.canonical, 'git remote set-url --push origin ssh://git@example.com/repo.git');
	}
	assert.equal('error' in gitRemoteSetUrlArgs({ name: 'origin', url: 'https://user:token@host/repo.git' }), true);
});

test('git fetch names a remote and refuses a publish refspec', () => {
	const built = gitFetchArgs({ remote: 'origin', refspec: 'main' });
	assert.equal('error' in built, false);
	if (!('error' in built)) {
		assert.deepEqual(built.argv, ['fetch', 'origin', 'main']);
		assert.equal(built.canonical, 'git fetch origin main');
		assert.equal(built.title, 'Fetch origin');
		assert.equal(built.refspec, 'main');
	}
	const omitted = gitFetchArgs({});
	assert.equal('error' in omitted, false);
	if (!('error' in omitted)) assert.equal(omitted.remote, null);
	assert.equal(fetchError({ refspec: '+main' }), 'That refspec cannot start with +.');
	assert.equal(fetchError({ refspec: 'main:main' }), 'That refspec cannot contain a colon.');
	assert.equal(fetchError({ remote: 'origin:main' }), 'That name cannot contain a colon.');
	assert.equal(upstreamRemote('origin/main'), 'origin');
	assert.equal(upstreamRemote('HEAD'), null);
	assert.equal(listedOrigin('upstream\norigin\n'), true);
	assert.equal(listedOrigin('upstream\n'), false);
});

test('git pull fast-forwards unless rebase or a merge is asked for', () => {
	const built = gitPullArgs({ remote: 'origin', branch: 'main' });
	assert.equal('error' in built, false);
	if (!('error' in built)) {
		const planned = gitPullArgv(built.remote ?? 'origin', built.branch, built.rebase, built.ffOnly);
		assert.deepEqual(planned.argv, ['pull', '--ff-only', 'origin', 'main']);
		assert.equal(planned.canonical, 'git pull --ff-only origin main');
		assert.equal(planned.title, 'Pull origin');
	}
	const merge = gitPullArgs({ remote: 'origin', ff_only: false });
	assert.equal('error' in merge, false);
	if (!('error' in merge)) {
		const planned = gitPullArgv('origin', merge.branch, merge.rebase, merge.ffOnly);
		assert.deepEqual(planned.argv, ['pull', '--no-ff', '--no-edit', 'origin']);
		assert.equal(planned.title, 'Pull origin');
	}
	const rebase = gitPullArgs({ remote: 'origin', rebase: true });
	assert.equal('error' in rebase, false);
	if (!('error' in rebase)) {
		const planned = gitPullArgv('origin', null, rebase.rebase, rebase.ffOnly);
		assert.deepEqual(planned.argv, ['pull', '--rebase', 'origin']);
		assert.equal(planned.title, 'Pull origin with rebase');
	}
	assert.equal(pullError({ rebase: true, ff_only: false }), 'Pass ff_only as true when rebase is true.');
	assert.equal(pullError({ branch: 'main:topic' }), 'That name cannot contain a colon.');
});

test('git push publishes a branch and force uses the lease', () => {
	const built = gitPushArgs({ remote: 'origin', branch: 'main' });
	assert.equal('error' in built, false);
	if (!('error' in built)) {
		const planned = gitPushArgv('origin', built.branch ?? 'main', built.force);
		assert.deepEqual(planned.argv, ['push', 'origin', 'main']);
		assert.equal(planned.canonical, 'git push origin main');
		assert.equal(planned.title, 'Push main to origin');
		assert.equal(planned.danger, 'publish');
		assert.equal(planned.argv.includes('--force'), false);
	}
	const forced = gitPushArgs({ remote: 'origin', branch: 'main', force: true });
	assert.equal('error' in forced, false);
	if (!('error' in forced)) {
		const planned = gitPushArgv('origin', 'main', forced.force);
		assert.deepEqual(planned.argv, ['push', '--force-with-lease', 'origin', 'main']);
		assert.equal(planned.title, 'Force-push main to origin');
		assert.equal(planned.danger, 'force-push');
		assert.equal(planned.argv.includes('--force'), false);
	}
	assert.equal(pushError({ remote: 'origin:main', branch: 'main' }), 'That name cannot contain a colon.');
	assert.equal(pushError({ branch: 'main:topic' }), 'That name cannot contain a colon.');
});

test('git stash list reads the stash list', () => {
	const built = gitStashListArgs();
	assert.deepEqual(built.argv, ['stash', 'list']);
	assert.equal(built.canonical, 'git stash list');
	assert.deepEqual(built.operands, []);
	const lines = Array.from({ length: 41 }, (_item, index) => `stash@{${index}}: WIP`);
	const shown = formatGitList(lines.join('\n'), 40);
	assert.equal(shown.includes('stash@{39}'), true);
	assert.equal(shown.includes('stash@{40}'), false);
	assert.equal(shown.endsWith('There are more.'), true);
});

test('git stash push keeps the message off the canonical line', () => {
	const built = gitStashPushArgs({ message: 'wip\nmore', paths: ['src/a.ts'], include_untracked: true });
	assert.equal('error' in built, false);
	if (!('error' in built)) {
		assert.deepEqual(built.argv, ['stash', 'push', '-m', 'wip\nmore', '--include-untracked', '--', 'src/a.ts']);
		assert.equal(built.canonical, 'git stash push --include-untracked');
		assert.deepEqual(built.operands, ['wip\nmore', 'src/a.ts']);
		assert.equal(built.title, 'Stash changes');
		assert.equal(built.includeUntracked, true);
	}
	const plain = gitStashPushArgs({});
	assert.equal('error' in plain, false);
	if (!('error' in plain)) {
		assert.deepEqual(plain.argv, ['stash', 'push']);
		assert.equal(plain.canonical, 'git stash push');
	}
	assert.equal(stashPushError({ message: '-hidden' }), 'That message cannot start with a dash.');
	assert.equal(stashPushError({ include_untracked: 'yes' }), 'Pass include_untracked as true or false.');
});

test('git stash apply names one stash token', () => {
	const built = gitStashApplyArgs({});
	assert.equal('error' in built, false);
	if (!('error' in built)) {
		assert.deepEqual(built.argv, ['stash', 'apply', 'stash@{0}']);
		assert.equal(built.canonical, 'git stash apply stash@{0}');
		assert.equal(built.title, 'Apply stash@{0}');
		assert.deepEqual(built.preview, ['stash', 'show', '--stat', 'stash@{0}']);
	}
	const named = gitStashApplyArgs({ stash: 'stash@{2}' });
	assert.equal('error' in named, false);
	if (!('error' in named)) assert.deepEqual(named.argv, ['stash', 'apply', 'stash@{2}']);
	assert.equal(stashApplyError({ stash: 'stash@{0}^' }), 'Pass a stash as stash@{n}.');
	assert.equal(stashApplyError({ stash: 'stash@{-1}' }), 'Pass a stash as stash@{n}.');
});

test('git stash pop names one stash token', () => {
	const built = gitStashPopArgs({});
	assert.equal('error' in built, false);
	if (!('error' in built)) {
		assert.deepEqual(built.argv, ['stash', 'pop', 'stash@{0}']);
		assert.equal(built.canonical, 'git stash pop stash@{0}');
		assert.equal(built.title, 'Pop stash@{0}');
		assert.deepEqual(built.preview, ['stash', 'show', '--stat', 'stash@{0}']);
	}
	const named = gitStashPopArgs({ stash: 'stash@{2}' });
	assert.equal('error' in named, false);
	if (!('error' in named)) assert.deepEqual(named.argv, ['stash', 'pop', 'stash@{2}']);
	assert.equal(stashPopError({ stash: 'stash@{0}^' }), 'Pass a stash as stash@{n}.');
});

test('git stash drop names one stash and finds its list line', () => {
	const built = gitStashDropArgs({});
	assert.equal('error' in built, false);
	if (!('error' in built)) {
		assert.deepEqual(built.argv, ['stash', 'drop', 'stash@{0}']);
		assert.equal(built.canonical, 'git stash drop stash@{0}');
		assert.equal(built.title, 'Drop stash@{0}');
		assert.deepEqual(built.preview, ['stash', 'list']);
	}
	assert.equal(stashListLine('stash@{0}: WIP on master\nstash@{1}: other\n', 'stash@{0}'), 'stash@{0}: WIP on master');
	assert.equal(stashListLine('stash@{10}: WIP\n', 'stash@{1}'), null);
	assert.equal(stashDropError({ stash: 'drop' }), 'Pass a stash as stash@{n}.');
});

test('git tag list adds the star and refuses a wildcard prefix', () => {
	const built = gitTagListArgs({});
	assert.equal('error' in built, false);
	if (!('error' in built)) {
		assert.deepEqual(built.argv, ['tag', '--list']);
		assert.equal(built.canonical, 'git tag --list');
		assert.deepEqual(built.operands, []);
	}
	const prefixed = gitTagListArgs({ prefix: 'v1.' });
	assert.equal('error' in prefixed, false);
	if (!('error' in prefixed)) {
		assert.deepEqual(prefixed.argv, ['tag', '--list', 'v1.*']);
		assert.equal(prefixed.canonical, 'git tag --list v1.*');
	}
	assert.equal(tagListError({ prefix: 'v*' }), 'That prefix cannot contain *, ?, or [.');
	assert.equal(tagListError({ prefix: 'rel?' }), 'That prefix cannot contain *, ?, or [.');
	assert.equal(tagListError({ prefix: 'a[b' }), 'That prefix cannot contain *, ?, or [.');
	const lines = Array.from({ length: 41 }, (_item, index) => `v${index}`);
	const shown = formatGitList(lines.join('\n'), 40);
	assert.equal(shown.includes('v39'), true);
	assert.equal(shown.includes('v40'), false);
	assert.equal(shown.endsWith('There are more.'), true);
});

test('git tag create stays unsigned and keeps the message off the canonical line', () => {
	const light = gitTagCreateArgs({ name: 'v1' });
	assert.equal('error' in light, false);
	if (!('error' in light)) {
		assert.deepEqual(light.argv, ['-c', 'tag.gpgsign=false', 'tag', 'v1', 'HEAD']);
		assert.equal(light.canonical, 'git tag v1 HEAD');
		assert.deepEqual(light.operands, ['v1', 'HEAD']);
		assert.equal(light.annotated, false);
		assert.deepEqual(light.verify, ['rev-parse', '--verify', 'refs/tags/v1']);
		assert.deepEqual(light.preview, ['log', '-1', '--oneline', 'HEAD']);
	}
	const annotated = gitTagCreateArgs({ name: 'v1', message: 'ship\nit', commit: 'abc' });
	assert.equal('error' in annotated, false);
	if (!('error' in annotated)) {
		assert.deepEqual(annotated.argv, ['-c', 'tag.gpgsign=false', 'tag', '-a', '-m', 'ship\nit', 'v1', 'abc']);
		assert.equal(annotated.canonical, 'git tag -a v1 abc');
		assert.deepEqual(annotated.operands, ['v1', 'ship\nit', 'abc']);
		assert.equal(annotated.title, 'Tag v1');
	}
	assert.equal(tagCreateError({}), 'Pass a tag name.');
	assert.equal(tagCreateError({ name: '-v1' }), 'That name cannot start with a dash.');
	assert.equal(tagCreateError({ name: 'my tag' }), 'That name cannot contain a space.');
});

test('git tag delete removes one local tag', () => {
	const built = gitTagDeleteArgs({ name: 'v1' });
	assert.equal('error' in built, false);
	if (!('error' in built)) {
		assert.deepEqual(built.argv, ['tag', '-d', 'v1']);
		assert.equal(built.canonical, 'git tag -d v1');
		assert.equal(built.title, 'Delete tag v1');
	}
	assert.equal(tagDeleteError({}), 'Pass a tag name.');
});

test('git tag checkout detaches at that tag, and push names the remote', () => {
	const checkout = gitTagCheckoutArgs({ name: 'v1' });
	assert.equal('error' in checkout, false);
	if (!('error' in checkout)) {
		assert.deepEqual(checkout.argv, ['switch', '--detach', '--', 'refs/tags/v1']);
		assert.equal(checkout.canonical, 'git switch --detach refs/tags/v1');
	}
	const pushed = gitTagPushArgs({ name: 'v1', remote: 'origin' });
	assert.equal('error' in pushed, false);
	if (!('error' in pushed)) {
		assert.deepEqual(pushed.argv, ['push', 'origin', 'refs/tags/v1']);
		assert.equal(pushed.canonical, 'git push origin refs/tags/v1');
	}
	const missing = gitTagPushArgs({ name: 'v1' });
	assert.equal('error' in missing, true);
	if ('error' in missing) assert.equal(missing.error, 'Pass a remote.');
});

test('git merge fast-forwards or squashes and refuses both', () => {
	const built = gitMergeArgs({ branch: 'topic' });
	assert.equal('error' in built, false);
	if (!('error' in built)) {
		assert.deepEqual(built.argv, ['-c', 'commit.gpgsign=false', 'merge', '--no-edit', 'topic']);
		assert.equal(built.canonical, 'git merge --no-edit topic');
		assert.deepEqual(built.log, ['log', '--oneline', '-n', '41', 'HEAD..topic']);
		assert.deepEqual(built.diff, ['diff', '--stat', 'HEAD...topic']);
		assert.equal(built.squash, false);
	}
	const ff = gitMergeArgs({ branch: 'topic', ff_only: true });
	assert.equal('error' in ff, false);
	if (!('error' in ff)) assert.equal(ff.canonical, 'git merge --no-edit --ff-only topic');
	const squash = gitMergeArgs({ branch: 'topic', squash: true });
	assert.equal('error' in squash, false);
	if (!('error' in squash)) {
		assert.equal(squash.canonical, 'git merge --no-edit --squash topic');
		assert.equal(squash.argv.includes('-c'), true);
		assert.equal(squash.canonical.includes('-c'), false);
	}
	assert.equal(mergeError({ branch: 'topic', ff_only: true, squash: true }), 'Pass ff_only or squash, not both.');
	assert.equal(mergeError({}), 'Pass a branch name.');
});

test('git rebase names an upstream and can add onto and a branch', () => {
	const built = gitRebaseArgs({ upstream: 'origin/main' });
	assert.equal('error' in built, false);
	if (!('error' in built)) {
		assert.deepEqual(built.argv, ['rebase', 'origin/main']);
		assert.equal(built.canonical, 'git rebase origin/main');
		assert.equal(built.title, 'Rebase onto origin/main');
		assert.deepEqual(built.preview, ['log', '--oneline', '-n', '41', 'origin/main..HEAD']);
	}
	const onto = gitRebaseArgs({ upstream: 'main', onto: 'topic', branch: 'feature' });
	assert.equal('error' in onto, false);
	if (!('error' in onto)) {
		assert.deepEqual(onto.argv, ['rebase', '--onto', 'topic', 'main', 'feature']);
		assert.equal(onto.canonical, 'git rebase --onto topic main feature');
		assert.deepEqual(onto.preview, ['log', '--oneline', '-n', '41', 'main..feature']);
	}
	assert.equal(rebaseError({}), 'Pass an upstream.');
	assert.equal(rebaseError({ upstream: '-main' }), 'That name cannot start with a dash.');
});

test('git merge abort verifies MERGE_HEAD', () => {
	const built = gitMergeAbortArgs();
	assert.deepEqual(built.argv, ['merge', '--abort']);
	assert.equal(built.canonical, 'git merge --abort');
	assert.equal(built.title, 'Abort the merge');
	assert.deepEqual(built.verify, ['rev-parse', '-q', '--verify', 'MERGE_HEAD']);
});

test('git rebase continue uses the no-op editor', () => {
	const built = gitRebaseContinueArgs();
	assert.deepEqual(built.argv, ['rebase', '--continue']);
	assert.equal(built.canonical, 'git rebase --continue');
	assert.equal(built.title, 'Continue the rebase');
});

test('git rebase abort stops the rebase', () => {
	const built = gitRebaseAbortArgs();
	assert.deepEqual(built.argv, ['rebase', '--abort']);
	assert.equal(built.canonical, 'git rebase --abort');
	assert.equal(built.title, 'Abort the rebase');
});

test('git rebase skip drops the current commit', () => {
	const built = gitRebaseSkipArgs();
	assert.deepEqual(built.argv, ['rebase', '--skip']);
	assert.equal(built.canonical, 'git rebase --skip');
	assert.equal(built.title, 'Skip this rebase commit');
});

test('git cherry-pick takes one commit and refuses a range', () => {
	const built = gitCherryPickArgs({ commit: 'abc123' });
	assert.equal('error' in built, false);
	if (!('error' in built)) {
		assert.deepEqual(built.argv, ['-c', 'commit.gpgsign=false', 'cherry-pick', '--no-edit', 'abc123']);
		assert.equal(built.canonical, 'git cherry-pick --no-edit abc123');
		assert.equal(built.title, 'Cherry-pick abc123');
		assert.deepEqual(built.preview, ['show', '-s', '--format=medium', 'abc123']);
		assert.equal(built.canonical.includes('-c'), false);
	}
	assert.equal(cherryPickError({ commit: 'a..b' }), 'Pass one commit, not a range.');
	assert.equal(cherryPickError({}), 'Pass a commit.');
});

test('git revert takes one commit and refuses a range', () => {
	const built = gitRevertArgs({ commit: 'abc123' });
	assert.equal('error' in built, false);
	if (!('error' in built)) {
		assert.deepEqual(built.argv, ['-c', 'commit.gpgsign=false', 'revert', '--no-edit', 'abc123']);
		assert.equal(built.canonical, 'git revert --no-edit abc123');
		assert.equal(built.title, 'Revert abc123');
		assert.deepEqual(built.preview, ['show', '-s', '--format=medium', 'abc123']);
		assert.equal(built.canonical.includes('-c'), false);
	}
	assert.equal(revertError({ commit: 'a..b' }), 'Pass one commit, not a range.');
	assert.equal(revertError({}), 'Pass a commit.');
});

test('git reset names a mode and a commit and refuses paths', () => {
	const soft = gitResetArgs({ mode: 'soft', to: 'HEAD~1' });
	assert.equal('error' in soft, false);
	if (!('error' in soft)) {
		assert.deepEqual(soft.argv, ['reset', '--soft', 'HEAD~1']);
		assert.equal(soft.canonical, 'git reset --soft HEAD~1');
		assert.equal(soft.title, 'Reset soft to HEAD~1');
		assert.deepEqual(soft.log, ['log', '--oneline', '-n', '41', 'HEAD~1..HEAD']);
		assert.equal(soft.diff, null);
		assert.equal(soft.sentence, 'This moves the branch to HEAD~1 and keeps the index and the work tree. Those commits leave the branch. They can remain in the reflog until Git prunes them.');
	}
	const mixed = gitResetArgs({ mode: 'mixed', to: 'main' });
	assert.equal('error' in mixed, false);
	if (!('error' in mixed)) {
		assert.deepEqual(mixed.argv, ['reset', '--mixed', 'main']);
		assert.equal(mixed.sentence, 'This moves the branch to main and unstages. The work tree files stay. Those commits leave the branch.');
	}
	const hard = gitResetArgs({ mode: 'hard', to: 'abc123' });
	assert.equal('error' in hard, false);
	if (!('error' in hard)) {
		assert.deepEqual(hard.argv, ['reset', '--hard', 'abc123']);
		assert.equal(hard.canonical, 'git reset --hard abc123');
		assert.deepEqual(hard.diff, ['diff', '--stat']);
		assert.equal(hard.sentence, 'This moves the branch to abc123 and discards staged and unstaged changes. Undo does not bring them back.');
	}
	assert.equal(resetError({ mode: 'soft' }), 'Pass a commit.');
	assert.equal(resetError({ to: 'main' }), 'Pass a mode.');
	assert.equal(resetError({ mode: 'merge', to: 'main' }), 'Pass soft, mixed, or hard.');
	assert.equal(resetError({ mode: 'hard', to: 'main', paths: ['src/git-args.ts'] }), 'Paths belong on git_unstage or git_restore.');
});

test('git clean parses the dry run and deletes those paths', () => {
	assert.deepEqual(cleanPaths('Would remove my file.txt\n'), ['my file.txt']);
	assert.deepEqual(cleanPaths('Would remove "quoted name.txt"\n'), ['quoted name.txt']);
	assert.deepEqual(cleanPaths('Would remove empty dir/\n'), ['empty dir/']);
	assert.deepEqual(cleanPaths('Would remove "a\\"b.txt"\n'), ['a"b.txt']);
	assert.deepEqual(cleanPaths('Would remove "a\\040b"\n'), ['a b']);
	assert.equal(cleanError('Removing notes/draft.md\n'), 'Decaf could not read the clean list.');
	assert.equal(cleanError(''), 'There is nothing to clean.');
	assert.equal(cleanError(`${Array.from({ length: 41 }, (_, index) => `Would remove f${index}`).join('\n')}\n`), 'That clean would delete more than 40 paths. Pass paths.');
	const built = gitCleanArgs({ directories: true, ignored: true, paths: ['notes'] });
	assert.equal('error' in built, false);
	if (!('error' in built)) {
		assert.deepEqual(built.dry, ['-c', 'core.quotepath=false', 'clean', '-n', '-d', '-x', '--', 'notes']);
		assert.equal(built.write.canonical, 'git clean -f -d -x -- notes');
		assert.equal(built.write.canonical.includes('-c'), false);
	}
	const accept = gitCleanWrite(true, false, ['my file.txt', 'empty dir/']);
	assert.deepEqual(accept.argv, ['-c', 'core.quotepath=false', 'clean', '-f', '-d', '--', 'my file.txt', 'empty dir/']);
	assert.equal(accept.canonical, 'git clean -f -d -- my file.txt empty dir/');
});

test('git revert abort verifies REVERT_HEAD', () => {
	const built = gitRevertAbortArgs();
	assert.deepEqual(built.argv, ['revert', '--abort']);
	assert.equal(built.canonical, 'git revert --abort');
	assert.equal(built.title, 'Abort the revert');
	assert.deepEqual(built.verify, ['rev-parse', '-q', '--verify', 'REVERT_HEAD']);
});

test('git cherry-pick abort verifies CHERRY_PICK_HEAD', () => {
	const built = gitCherryPickAbortArgs();
	assert.deepEqual(built.argv, ['cherry-pick', '--abort']);
	assert.equal(built.canonical, 'git cherry-pick --abort');
	assert.equal(built.title, 'Abort the cherry-pick');
	assert.deepEqual(built.verify, ['rev-parse', '-q', '--verify', 'CHERRY_PICK_HEAD']);
});

function cleanPaths(stdout: string): string[] {
	const parsed = parseCleanDryRun(stdout);
	return 'paths' in parsed ? parsed.paths : [];
}

function cleanError(stdout: string): string {
	const parsed = parseCleanDryRun(stdout);
	return 'error' in parsed ? parsed.error : '';
}

function resetError(args: Record<string, unknown>): string {
	const built = gitResetArgs(args);
	return 'error' in built ? built.error : '';
}

function revertError(args: Record<string, unknown>): string {
	const built = gitRevertArgs(args);
	return 'error' in built ? built.error : '';
}

function cherryPickError(args: Record<string, unknown>): string {
	const built = gitCherryPickArgs(args);
	return 'error' in built ? built.error : '';
}

function rebaseError(args: Record<string, unknown>): string {
	const built = gitRebaseArgs(args);
	return 'error' in built ? built.error : '';
}

function mergeError(args: Record<string, unknown>): string {
	const built = gitMergeArgs(args);
	return 'error' in built ? built.error : '';
}

function tagDeleteError(args: Record<string, unknown>): string {
	const built = gitTagDeleteArgs(args);
	return 'error' in built ? built.error : '';
}

function tagCreateError(args: Record<string, unknown>): string {
	const built = gitTagCreateArgs(args);
	return 'error' in built ? built.error : '';
}

function tagListError(args: Record<string, unknown>): string {
	const built = gitTagListArgs(args);
	return 'error' in built ? built.error : '';
}

function stashDropError(args: Record<string, unknown>): string {
	const built = gitStashDropArgs(args);
	return 'error' in built ? built.error : '';
}

function stashPopError(args: Record<string, unknown>): string {
	const built = gitStashPopArgs(args);
	return 'error' in built ? built.error : '';
}

function stashApplyError(args: Record<string, unknown>): string {
	const built = gitStashApplyArgs(args);
	return 'error' in built ? built.error : '';
}

function stashPushError(args: Record<string, unknown>): string {
	const built = gitStashPushArgs(args);
	return 'error' in built ? built.error : '';
}

function pushError(args: Record<string, unknown>): string {
	const built = gitPushArgs(args);
	return 'error' in built ? built.error : '';
}

function pullError(args: Record<string, unknown>): string {
	const built = gitPullArgs(args);
	return 'error' in built ? built.error : '';
}

function fetchError(args: Record<string, unknown>): string {
	const built = gitFetchArgs(args);
	return 'error' in built ? built.error : '';
}

function remoteRemoveError(args: Record<string, unknown>): string {
	const built = gitRemoteRemoveArgs(args);
	return 'error' in built ? built.error : '';
}

function remoteAddError(args: Record<string, unknown>): string {
	const built = gitRemoteAddArgs(args);
	return 'error' in built ? built.error : '';
}

function deleteError(args: Record<string, unknown>): string {
	const built = gitBranchDeleteArgs(args);
	return 'error' in built ? built.error : '';
}

function switchError(args: Record<string, unknown>): string {
	const built = gitSwitchArgs(args);
	return 'error' in built ? built.error : '';
}

function createError(args: Record<string, unknown>): string {
	const built = gitBranchCreateArgs(args);
	return 'error' in built ? built.error : '';
}

function branchError(args: Record<string, unknown>): string {
	const built = gitBranchArgs(args);
	return 'error' in built ? built.error : '';
}

function restoreError(args: Record<string, unknown>): string {
	const built = gitRestoreArgs(args);
	return 'error' in built ? built.error : '';
}

function commitError(args: Record<string, unknown>): string {
	const built = gitCommitArgs(args);
	return 'error' in built ? built.error : '';
}

function unstageError(args: Record<string, unknown>): string {
	const built = gitUnstageArgs(args);
	return 'error' in built ? built.error : '';
}

function addError(args: Record<string, unknown>): string {
	const built = gitAddArgs(args);
	return 'error' in built ? built.error : '';
}

function grepError(args: Record<string, unknown>): string {
	const built = gitGrepArgs(args);
	return 'error' in built ? built.error : '';
}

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

test('git mv and git rm keep both paths inside the repository', () => {
	const moved = gitMvArgs('note.txt', 'docs/note.txt');
	assert.equal('error' in moved, false);
	if (!('error' in moved)) assert.deepEqual(moved.argv, ['mv', '--', 'note.txt', 'docs/note.txt']);
	assert.equal('error' in gitMvArgs('../secret', 'note.txt'), true);
	const removed = gitRmArgs('note.txt');
	assert.equal('error' in removed, false);
	if (!('error' in removed)) assert.deepEqual(removed.argv, ['rm', '--', 'note.txt']);
	assert.equal('error' in gitRmArgs('../secret'), true);
});
