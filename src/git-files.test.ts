import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	filterGitFilesTree,
	gitFilesDiffOther,
	gitFilesEscapeHtml,
	gitFilesFilterOpens,
	gitFilesHasPath,
	gitFilesHistoryStep,
	gitFilesHtmlLines,
	gitFilesImageMime,
	gitFilesIsBinary,
	gitFilesIsWorkTree,
	gitFilesKind,
	gitFilesLanguage,
	gitFilesMarkLabel,
	gitFilesMarkText,
	gitFilesMarks,
	gitFilesNextMatch,
	gitFilesRevLabel,
	gitFilesRevMatches,
	gitFilesSizeLabel,
	gitFilesSourceLines,
	gitFilesText,
	gitFilesTree,
	gitFilesView,
	gitFilesBlameAuthorChars,
	gitFilesFileIcon,
	gitFilesFolderIcon,
	parseGitFilesBlame,
	parseGitFilesHistory,
	parseGitFilesRefs,
	parseGitFilesTreeList,
} from './git-files';

test('an empty revision is the work tree', () => {
	assert.equal(gitFilesIsWorkTree(''), true);
	assert.equal(gitFilesIsWorkTree('  '), true);
	assert.equal(gitFilesIsWorkTree('Work tree'), true);
	assert.equal(gitFilesIsWorkTree('HEAD'), false);
	assert.equal(gitFilesRevLabel(''), 'Work tree');
	assert.equal(gitFilesRevLabel('master'), 'master');
	assert.equal(gitFilesView('blame'), 'blame');
	assert.equal(gitFilesView('nope'), 'contents');
});

test('the file tree nests directories and sorts them first', () => {
	const tree = gitFilesTree(['README.md', 'src/git-files.ts', 'src/git-log.ts', 'AGENTS.md']);
	assert.deepEqual(tree.map((entry) => entry.name), ['src', 'AGENTS.md', 'README.md']);
	assert.equal(tree[0]?.kind, 'dir');
	assert.deepEqual(tree[0]?.children.map((entry) => entry.name), ['git-files.ts', 'git-log.ts']);
	assert.equal(gitFilesHasPath(['README.md', 'src/git-files.ts'], 'src/git-files.ts'), true);
});

test('a path filter keeps the parent directories of matching files', () => {
	const tree = gitFilesTree(['README.md', 'src/git-files.ts', 'src/git-log.ts']);
	const filtered = filterGitFilesTree(tree, 'git-files');
	assert.deepEqual(filtered.map((entry) => entry.name), ['src']);
	assert.deepEqual(filtered[0]?.children.map((entry) => entry.name), ['git-files.ts']);
	assert.deepEqual([...gitFilesFilterOpens(tree, 'git-files')], ['src']);
	assert.equal(filterGitFilesTree(tree, '').length, 2);
});

test('work tree marks name unstaged, staged, untracked, and ignored files', () => {
	const marks = gitFilesMarks(
		['AGENTS.md', 'note.txt', 'tmp.log'],
		{
			conflicts: [],
			untracked: [{ path: 'note.txt' }],
			unstaged: [{ path: 'AGENTS.md' }],
			staged: [{ path: 'AGENTS.md' }],
		},
		['tmp.log'],
	);
	assert.deepEqual(marks['AGENTS.md'], ['unstaged', 'staged']);
	assert.deepEqual(marks['note.txt'], ['untracked']);
	assert.deepEqual(marks['tmp.log'], ['ignored']);
	assert.equal(gitFilesMarkText(marks['AGENTS.md']), 'unstaged, staged');
	assert.equal(gitFilesMarkLabel('unstaged'), 'unstaged');
	assert.equal(gitFilesMarkText(undefined), '');
});

test('a file size uses binary B, kB, MB, GB, and TB', () => {
	assert.equal(gitFilesSizeLabel(0), '0 B');
	assert.equal(gitFilesSizeLabel(400), '400 B');
	assert.equal(gitFilesSizeLabel(1536), '1.5 kB');
	assert.equal(gitFilesSizeLabel(undefined), '');
});

test('a tree listing keeps each blob size', () => {
	const listed = parseGitFilesTreeList([
		'100644 blob aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa      12\tREADME.md',
		'100644 blob bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb    1536\tsrc/note.txt',
		'160000 commit cccccccccccccccccccccccccccccccccccccccc       -\tvendor/lib',
	].join('\n'));
	assert.deepEqual(listed.paths, ['README.md', 'src/note.txt', 'vendor/lib']);
	assert.equal(listed.sizes['README.md'], 12);
	assert.equal(listed.sizes['src/note.txt'], 1536);
	assert.equal(listed.sizes['vendor/lib'], undefined);
});

test('blame porcelain keeps the commit, author, date, and line', () => {
	const lines = parseGitFilesBlame([
		'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa 1 1 1',
		'author Christopher Mark Gore',
		'author-mail <decaf@example.com>',
		'author-time 1767200000',
		'author-tz -0600',
		'committer Christopher Mark Gore',
		'filename note.txt',
		'\thello',
		'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb 2 2 1',
		'author Decaf',
		'author-time 1767203600',
		'\tworld',
	].join('\n'));
	assert.equal(lines.length, 2);
	assert.equal(lines[0]?.short, 'aaaaaaa');
	assert.equal(lines[0]?.author, 'Christopher Mark Gore');
	assert.equal(lines[0]?.text, 'hello');
	assert.match(lines[0]?.date ?? '', /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/);
	assert.equal(lines[1]?.author, 'Decaf');
	assert.equal(lines[1]?.text, 'world');
	assert.equal(gitFilesBlameAuthorChars(lines), 'Christopher Mark Gore'.length);
	assert.equal(gitFilesBlameAuthorChars([]), 1);
});

test('Material Icon Theme names the folder and file icons', () => {
	assert.equal(gitFilesFolderIcon('xyzzy', false), 'decaf-mit-folder');
	assert.equal(gitFilesFolderIcon('xyzzy', true), 'decaf-mit-folder-open');
	assert.equal(gitFilesFolderIcon('src', false), 'decaf-mit-folder-src');
	assert.equal(gitFilesFolderIcon('src', true), 'decaf-mit-folder-src-open');
	assert.equal(gitFilesFolderIcon('.github', false), 'decaf-mit-folder-github');
	assert.equal(gitFilesFileIcon('src/git-files.ts'), 'decaf-mit-typescript');
	assert.equal(gitFilesFileIcon('README.md'), 'decaf-mit-readme');
	assert.equal(gitFilesFileIcon('AGENTS.md'), 'decaf-mit-agent');
	assert.equal(gitFilesFileIcon('package.json'), 'decaf-mit-nodejs');
	assert.equal(gitFilesFileIcon('.gitignore'), 'decaf-mit-git');
	assert.equal(gitFilesFileIcon('src/types.d.ts'), 'decaf-mit-typescript-def');
	assert.equal(gitFilesFileIcon('notes.xyzzy'), 'decaf-mit-file');
	assert.equal(gitFilesFileIcon('vercel.json', true), 'decaf-mit-vercel_light');
});

test('file history follows a rename and previous walks toward older commits', () => {
	const history = parseGitFilesHistory([
		'\x1eaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa\x1faaaaaaa\x1fDecaf\x1f2026-12-30T16:21:00-06:00\x1fRename note',
		'R100\told.txt\tnote.txt',
		'\x1ebbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb\x1fbbbbbbb\x1fDecaf\x1f2026-12-29T10:00:00-06:00\x1fStart',
		'A\told.txt',
	].join('\n'), 'note.txt');
	assert.equal(history.length, 2);
	assert.equal(history[0]?.path, 'note.txt');
	assert.equal(history[1]?.path, 'old.txt');
	assert.equal(history[0]?.subject, 'Rename note');
	assert.equal(gitFilesHistoryStep(history, '', true, -1), history[0]);
	assert.equal(gitFilesHistoryStep(history, '', true, 1), null);
	assert.equal(gitFilesHistoryStep(history, history[0]?.id ?? '', false, 1), 'work-tree');
	assert.equal(gitFilesHistoryStep(history, history[0]?.id ?? '', false, -1), history[1]);
	assert.equal(gitFilesHistoryStep(history, history[1]?.id ?? '', false, -1), null);
});

test('revision autocomplete matches a prefix and Tab walks the matches', () => {
	const names = parseGitFilesRefs('master\norigin/master\norigin/HEAD\n1.6.0\nmaster\n');
	assert.deepEqual(names, ['master', 'origin/master', '1.6.0']);
	assert.deepEqual(gitFilesRevMatches('mas', names), ['master']);
	assert.equal(gitFilesRevMatches('work', names)[0], 'Work tree');
	assert.equal(gitFilesNextMatch('mas', names, 'master'), 'master');
	assert.equal(gitFilesNextMatch('', names, 'Work tree'), 'master');
	assert.equal(gitFilesDiffOther('', ''), 'HEAD');
	assert.equal(gitFilesDiffOther('HEAD', 'master'), 'master');
});

test('an image is shown, a NUL marks a binary file, and long text is cut', () => {
	assert.equal(gitFilesImageMime('pic.PNG'), 'image/png');
	assert.equal(gitFilesImageMime('note.txt'), null);
	assert.equal(gitFilesIsBinary(Uint8Array.from([104, 0, 105])), true);
	assert.equal(gitFilesKind('pic.png', Uint8Array.from([1, 2, 3])), 'image');
	assert.equal(gitFilesKind('a.bin', Uint8Array.from([1, 0, 2])), 'binary');
	assert.equal(gitFilesKind('a.txt', Uint8Array.from([104, 105])), 'text');
	const cut = gitFilesText(Uint8Array.from(Array.from({ length: 12 }, () => 97)), 8);
	assert.equal(cut.text, 'aaaaaaaa');
	assert.equal(cut.cut, true);
});

test('a file name picks the Prism language, and source lines drop one trailing newline', () => {
	assert.equal(gitFilesLanguage('src/git-files.ts'), 'typescript');
	assert.equal(gitFilesLanguage('AGENTS.md'), 'markdown');
	assert.equal(gitFilesLanguage('styles.css'), 'css');
	assert.equal(gitFilesLanguage('Makefile'), 'makefile');
	assert.equal(gitFilesLanguage('note.txt'), null);
	assert.deepEqual(gitFilesSourceLines('two\n'), ['two']);
	assert.deepEqual(gitFilesSourceLines('two\n\n'), ['two', '']);
	assert.deepEqual(gitFilesSourceLines(''), []);
	assert.equal(gitFilesEscapeHtml('<a & b>'), '&lt;a &amp; b&gt;');
});

test('highlighted lines keep a span that crosses a newline', () => {
	const lines = gitFilesHtmlLines('<span class="token keyword">const</span> x\n<span class="token comment">/* a\nb */</span>\n');
	assert.equal(lines.length, 3);
	assert.equal(lines[0]?.[0]?.cls, 'token keyword');
	assert.equal(lines[0]?.[0]?.children[0]?.text, 'const');
	assert.equal(lines[1]?.[0]?.cls, 'token comment');
	assert.equal(lines[1]?.[0]?.children[0]?.text, '/* a');
	assert.equal(lines[2]?.[0]?.cls, 'token comment');
	assert.equal(lines[2]?.[0]?.children[0]?.text, 'b */');
});
