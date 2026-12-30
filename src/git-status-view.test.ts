import assert from 'node:assert/strict';
import { test } from 'node:test';
import { capDiffText, checkedSetActions, fileRowActions, formatGitHeaderLines, gitDiffLineKind, gitDiffView, gitPathCheckState, gitPullRebase, gitSectionAllChecked, gitSectionTargets, gitUntrackedTree, hunkActions, hunkPatch, parseDescribeContains, parseDescribeLong, parseGitStatus, parseUnifiedDiff, sectionToolbarActions, shortUpstreamName, type GitHeaderFacts } from './git-status-view';

test('porcelain status splits head, untracked, unstaged, and staged files', () => {
	const view = parseGitStatus([
		'## master...origin/master [ahead 1, behind 2]',
		'?? notes/draft.md',
		' M src/git-run.ts',
		'M  src/git-args.ts',
		'MM src/both.ts',
		'UU src/conflict.ts',
	].join('\n'), false);
	assert.equal(view.head.branch, 'master');
	assert.equal(view.head.upstream, 'origin/master');
	assert.equal(view.head.ahead, 1);
	assert.equal(view.head.behind, 2);
	assert.deepEqual(view.untracked.map((file) => file.path), ['notes/draft.md']);
	assert.deepEqual(view.unstaged.map((file) => file.path), ['src/git-run.ts', 'src/both.ts']);
	assert.deepEqual(view.staged.map((file) => file.path), ['src/git-args.ts', 'src/both.ts']);
	assert.deepEqual(view.conflicts.map((file) => file.path), ['src/conflict.ts']);
});

test('status names a detached head, a repository with no commits, and a bare repository', () => {
	assert.equal(parseGitStatus('## HEAD (no branch)\n', false).head.detached, true);
	const empty = parseGitStatus('## No commits yet on master\n?? note.txt\n', false);
	assert.equal(empty.head.noCommits, true);
	assert.equal(empty.head.branch, 'master');
	assert.equal(empty.untracked[0]?.path, 'note.txt');
	const bare = parseGitStatus('', false, true);
	assert.equal(bare.head.bare, true);
	assert.equal(bare.untracked.length, 0);
});

test('a unified diff splits files and hunks and builds one hunk patch', () => {
	const diff = [
		'diff --git a/note.txt b/note.txt',
		'index 111..222 100644',
		'--- a/note.txt',
		'+++ b/note.txt',
		'@@ -1,2 +1,3 @@',
		' keep',
		'-old',
		'+new',
		'+added',
		'@@ -10,1 +11,1 @@',
		'-later',
		'+later2',
		'',
	].join('\n');
	const files = parseUnifiedDiff(diff);
	assert.equal(files.length, 1);
	assert.equal(files[0]?.newPath, 'note.txt');
	assert.equal(files[0]?.hunks.length, 2);
	const patch = hunkPatch(files[0]!, files[0]!.hunks[0]!);
	assert.equal(patch.includes('@@ -1,2 +1,3 @@'), true);
	assert.equal(patch.includes('+added'), true);
	assert.equal(patch.includes('+later2'), false);
	assert.equal(patch.startsWith('diff --git a/note.txt b/note.txt\n'), true);
});

test('a diff view keeps the lead and splits each hunk from its file', () => {
	const text = [
		'commit abc',
		'    subject',
		'',
		'diff --git a/note.txt b/note.txt',
		'index 111..222 100644',
		'--- a/note.txt',
		'+++ b/note.txt',
		'@@ -1,2 +1,3 @@',
		' keep',
		'+added',
		'',
	].join('\n');
	const view = gitDiffView(text);
	assert.equal(view.lead, 'commit abc\n    subject\n');
	assert.equal(view.files.length, 1);
	assert.equal(view.files[0]?.hunks[0]?.header, '@@ -1,2 +1,3 @@');
	assert.deepEqual(view.files[0]?.hunks[0]?.lines, [' keep', '+added', '']);
	assert.equal(gitDiffView('no patch').files.length, 0);
	assert.equal(gitDiffView('no patch').lead, 'no patch');
});

test('a diff line is added, removed, a hunk, a header, or plain text', () => {
	assert.equal(gitDiffLineKind('+added'), 'add');
	assert.equal(gitDiffLineKind('-removed'), 'del');
	assert.equal(gitDiffLineKind('+++ b/note.txt'), 'meta');
	assert.equal(gitDiffLineKind('--- a/note.txt'), 'meta');
	assert.equal(gitDiffLineKind('----'), 'del');
	assert.equal(gitDiffLineKind('++++'), 'add');
	assert.equal(gitDiffLineKind('@@ -1,2 +1,3 @@'), 'hunk');
	assert.equal(gitDiffLineKind('diff --git a/note.txt b/note.txt'), 'meta');
	assert.equal(gitDiffLineKind(' context'), 'text');
	assert.equal(gitDiffLineKind('\\ No newline at end of file'), 'meta');
});

test('header lines name Head, Merge or Rebase, Push, and Tag', () => {
	const even = formatGitHeaderLines(headerFacts({
		branch: 'master',
		headSubject: 'Read a Llama model',
		upstreamRemote: 'origin',
		upstreamMerge: 'refs/heads/master',
		upstreamName: 'origin/master',
		upstreamSubject: 'Read a Llama model',
		upstreamExists: true,
	}));
	assert.deepEqual(even, [
		{ label: 'Head', name: 'master', detail: 'Read a Llama model', warning: false },
		{ label: 'Merge', name: 'origin/master', detail: 'Read a Llama model', warning: false },
	]);
	const rebase = formatGitHeaderLines(headerFacts({
		branch: 'topic',
		headSubject: 'Work',
		upstreamRemote: 'origin',
		upstreamMerge: 'refs/heads/master',
		upstreamName: 'origin/master',
		upstreamSubject: 'Main',
		upstreamExists: true,
		rebase: true,
		pushRemote: 'fork',
		pushName: 'fork/topic',
		pushSubject: 'Work',
		pushExists: true,
		pushRemoteExists: true,
		currentTag: 'v1.0.0',
		currentTagCount: 3,
		nextTag: 'v1.1.0',
		nextTagCount: 2,
	}));
	assert.deepEqual(rebase.map((line) => line.label), ['Head', 'Rebase', 'Push', 'Tags']);
	assert.equal(rebase[3]?.name, 'v1.0.0 (3), v1.1.0 (2)');
	const detached = formatGitHeaderLines(headerFacts({
		detached: true,
		headHash: '7b9dd69',
		headSubject: 'Read a Llama model',
	}));
	assert.deepEqual(detached, [{ label: 'Head', name: '7b9dd69', detail: 'Read a Llama model', warning: false }]);
	const missing = formatGitHeaderLines(headerFacts({
		branch: 'master',
		headSubject: 'Start',
		upstreamRemote: 'origin',
		upstreamMerge: 'refs/heads/master',
		upstreamName: 'origin/master',
		upstreamExists: false,
	}));
	assert.equal(missing[1]?.warning, true);
	assert.equal(missing[1]?.name, 'origin/master');
	assert.equal(missing[1]?.detail, 'does not exist on origin');
	assert.deepEqual(parseDescribeLong('v1.6.0-3-gabcdef1'), { tag: 'v1.6.0', count: 3 });
	assert.deepEqual(parseDescribeLong('release-1.0-0-gabcdef1'), { tag: 'release-1.0', count: 0 });
	assert.equal(parseDescribeContains('v1.7.0~2'), 'v1.7.0');
	assert.equal(gitPullRebase('true', false), true);
	assert.equal(gitPullRebase('false', true), false);
	assert.equal(gitPullRebase(null, true), true);
	assert.equal(shortUpstreamName('origin', 'refs/heads/master'), 'origin/master');
});

function headerFacts(patch: Partial<GitHeaderFacts>): GitHeaderFacts {
	return {
		noCommits: false,
		detached: false,
		branch: null,
		headHash: '7b9dd69',
		headSubject: null,
		upstreamRemote: null,
		upstreamMerge: null,
		upstreamName: null,
		upstreamSubject: null,
		upstreamExists: false,
		rebase: false,
		pushRemote: null,
		pushName: null,
		pushSubject: null,
		pushExists: false,
		pushRemoteExists: false,
		currentTag: null,
		currentTagCount: 0,
		nextTag: null,
		nextTagCount: 0,
		...patch,
	};
}

test('a file row, a hunk, and a checked set list the actions that section allows', () => {
	assert.deepEqual(fileRowActions('untracked'), ['stage', 'discard', 'ignore']);
	assert.deepEqual(fileRowActions('unstaged'), ['stage', 'discard', 'ignore', 'blame']);
	assert.deepEqual(fileRowActions('staged'), ['unstage', 'blame']);
	assert.deepEqual(fileRowActions('conflict'), ['blame']);
	assert.deepEqual(hunkActions('unstaged'), ['stage', 'discard']);
	assert.deepEqual(hunkActions('staged'), ['unstage', 'discard']);
	assert.deepEqual(hunkActions('untracked'), ['stage', 'discard']);
	assert.deepEqual(hunkActions('conflict'), []);
	assert.deepEqual(checkedSetActions('unstaged'), ['stage', 'discard']);
	assert.deepEqual(checkedSetActions('staged'), ['unstage', 'discard']);
	assert.deepEqual(checkedSetActions('untracked'), ['stage', 'discard']);
	assert.deepEqual(sectionToolbarActions('unstaged'), ['stage', 'discard', 'ignore', 'blame']);
	assert.deepEqual(sectionToolbarActions('untracked'), ['stage', 'discard', 'ignore']);
	assert.deepEqual(sectionToolbarActions('staged'), ['unstage', 'discard', 'blame']);
	assert.deepEqual(sectionToolbarActions('conflict'), ['blame']);
	assert.equal(capDiffText('abcd', 3).includes('cut at 100000'), true);
});

test('untracked files nest under each directory', () => {
	const tree = gitUntrackedTree(['source/gui/frame.lisp', 'note.txt', 'source/gui/catalog.lisp', 'source/gui/inspect.lisp']);
	assert.deepEqual(tree.map((entry) => entry.path), ['source', 'note.txt']);
	assert.equal(tree[0]?.kind, 'dir');
	assert.deepEqual(tree[0]?.files, ['source/gui/frame.lisp', 'source/gui/catalog.lisp', 'source/gui/inspect.lisp']);
	assert.deepEqual(tree[0]?.children.map((entry) => entry.path), ['source/gui']);
	assert.deepEqual(tree[0]?.children[0]?.children.map((entry) => entry.name), ['catalog.lisp', 'frame.lisp', 'inspect.lisp']);
	assert.equal(tree[1]?.kind, 'file');
	assert.equal(gitPathCheckState(['a', 'b'], new Set(['untracked:a']), 'untracked'), 'some');
	assert.equal(gitPathCheckState(['a', 'b'], new Set(['untracked:a', 'untracked:b']), 'untracked'), 'all');
	assert.equal(gitPathCheckState(['a', 'b'], new Set(), 'untracked'), 'none');
});

test('a section action uses the checked files, or every file when none are checked', () => {
	const paths = ['AGENTS.md', 'README.md'];
	assert.deepEqual(gitSectionTargets(paths, new Set(), 'unstaged'), paths);
	assert.deepEqual(gitSectionTargets(paths, new Set(['unstaged:README.md']), 'unstaged'), ['README.md']);
	assert.equal(gitSectionAllChecked(paths, new Set(['unstaged:AGENTS.md', 'unstaged:README.md']), 'unstaged'), true);
	assert.equal(gitSectionAllChecked(paths, new Set(['unstaged:AGENTS.md']), 'unstaged'), false);
});
