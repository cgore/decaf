import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	buildGitLogArgv,
	emptyGitLogFacts,
	emptyGitLogQuery,
	formatGitLogDate,
	gitClientInnerTab,
	gitLogAllOpen,
	gitLogDetailLead,
	gitStatusQuiet,
	GIT_CLIENT_TABS,
	gitLogChildren,
	gitLogFindMatches,
	gitLogGraphWanted,
	gitLogHeadGraph,
	gitLogJump,
	gitLogKinds,
	gitLogSplitShare,
	gitLogRelatedRevs,
	nextGitLogLimit,
	parseGitCherry,
	parseGitLogOutput,
	parseGitLogRefs,
	parseGitReflog,
	parseGitShortlog,
} from './git-log';

test('the log split starts at half and stays between the two panes', () => {
	assert.equal(gitLogSplitShare(Number.NaN), 0.5);
	assert.equal(gitLogSplitShare(0.5), 0.5);
	assert.equal(gitLogSplitShare(0.1), 0.2);
	assert.equal(gitLogSplitShare(0.9), 0.8);
});

test('the git client opens Status and can keep Files, Log, Branches, Tags, Remotes, or The Rest', () => {
	assert.deepEqual(GIT_CLIENT_TABS.map((tab) => tab.label), ['Status', 'Files', 'Log', 'Branches', 'Tags', 'Remotes', 'The Rest']);
	assert.equal(gitClientInnerTab(null), 'status');
	assert.equal(gitClientInnerTab('status'), 'status');
	assert.equal(gitClientInnerTab('files'), 'files');
	assert.equal(gitClientInnerTab('log'), 'log');
	assert.equal(gitClientInnerTab('branches'), 'branches');
	assert.equal(gitClientInnerTab('tags'), 'tags');
	assert.equal(gitClientInnerTab('remotes'), 'remotes');
	assert.equal(gitClientInnerTab('rest'), 'rest');
});

test('log files are all open only when every path is open', () => {
	const paths = ['AGENTS.md', 'README.md'];
	assert.equal(gitLogAllOpen(paths, new Set()), false);
	assert.equal(gitLogAllOpen(paths, new Set(['AGENTS.md'])), false);
	assert.equal(gitLogAllOpen(paths, new Set(['AGENTS.md', 'README.md'])), true);
	assert.equal(gitLogAllOpen([], new Set()), false);
});

test('a commit detail keeps the message and stat above the first file patch', () => {
	const text = ['commit abc', '    subject', '', ' note.txt | 1 +', 'diff --git a/note.txt b/note.txt', '@@ -1 +1 @@'].join('\n');
	assert.equal(gitLogDetailLead(text), ['commit abc', '    subject', '', ' note.txt | 1 +'].join('\n'));
	assert.equal(gitLogDetailLead('no patch'), 'no patch');
});

test('a quiet status has no conflicts, changes, stashes, or remote commits', () => {
	const quiet = {
		bare: false,
		conflict: null,
		status: { conflicts: [], untracked: [], unstaged: [], staged: [] },
		stashes: [],
		unpulled: [],
		unpushed: [],
	};
	assert.equal(gitStatusQuiet(quiet), true);
	assert.equal(gitStatusQuiet({ ...quiet, status: { ...quiet.status, unstaged: [{}] } }), false);
	assert.equal(gitStatusQuiet({ ...quiet, conflict: 'merge' }), false);
	assert.equal(gitStatusQuiet({ ...quiet, bare: true }), false);
});

test('related log names the branch, push target, and upstream', () => {
	assert.deepEqual(gitLogRelatedRevs({
		...emptyGitLogFacts(),
		branch: 'master',
		push: 'origin/master',
		upstream: 'origin/master',
		upup: null,
	}), ['master', 'origin/master']);
	assert.deepEqual(gitLogRelatedRevs({
		...emptyGitLogFacts(),
		branch: null,
		previous: 'topic',
		upstream: 'origin/topic',
		push: 'origin/topic',
	}), ['HEAD', 'topic', 'origin/topic']);
});

test('log argv covers Magit scopes, filters, and drops graph when Git cannot draw it', () => {
	const facts = { ...emptyGitLogFacts(), branch: 'master', upstream: 'origin/master' };
	const current = buildGitLogArgv(emptyGitLogQuery(), facts);
	assert.equal('error' in current, false);
	if ('error' in current) return;
	assert.equal(current.argv.includes('--graph'), true);
	assert.equal(current.argv.includes('-n'), true);
	assert.equal(current.argv.includes('256'), true);
	assert.equal(current.argv.includes('--decorate=short'), true);
	assert.equal(current.argv.at(-1), 'master');

	const all = buildGitLogArgv({ ...emptyGitLogQuery(), kind: 'all', author: 'Ada', grep: 'fix', firstParent: true, order: 'topo' }, facts);
	assert.equal('error' in all, false);
	if ('error' in all) return;
	assert.equal(all.argv.includes('--all'), true);
	assert.equal(all.argv.includes('--author=Ada'), true);
	assert.equal(all.argv.includes('--grep=fix'), true);
	assert.equal(all.argv.includes('--first-parent'), true);
	assert.equal(all.argv.includes('--topo-order'), true);

	const follow = emptyGitLogQuery();
	follow.file = 'src/git-log.ts';
	follow.follow = true;
	follow.pickaxe = 'drawGit';
	assert.equal(gitLogGraphWanted(follow), false);
	const built = buildGitLogArgv(follow, facts);
	assert.equal('error' in built, false);
	if ('error' in built) return;
	assert.equal(built.argv.includes('--graph'), false);
	assert.equal(built.argv.includes('--follow'), true);
	assert.equal(built.argv.includes('-G'), true);
	assert.deepEqual(built.argv.slice(-2), ['--', 'src/git-log.ts']);
});

test('commit limit doubles, halves, and toggles like Magit', () => {
	assert.equal(nextGitLogLimit(256, 'double'), 512);
	assert.equal(nextGitLogLimit(256, 'half'), 128);
	assert.equal(nextGitLogLimit(256, 'toggle'), 0);
	assert.equal(nextGitLogLimit(0, 'toggle'), 256);
	assert.equal(nextGitLogLimit(0, 'half'), 256);
});

test('a graph log keeps connector lines and commit fields', () => {
	const stdout = [
		`* \x1eaaa111\x1faaa1111\x1fbbb222\x1fAda\x1fada@example.com\x1f2026-12-29T12:00:00-06:00\x1fAda\x1fada@example.com\x1f2026-12-29T12:00:00-06:00\x1fStart\x1fHEAD -> master, tag: v1\x1fN\x1f\x1f`,
		'|\\',
		`| * \x1ebbb222\x1fbbb2222\x1f\x1fBea\x1fbea@example.com\x1f2026-12-28T12:00:00-06:00\x1fBea\x1fbea@example.com\x1f2026-12-28T12:00:00-06:00\x1fSide\x1forigin/master\x1fG\x1fBea\x1fnote`,
	].join('\n');
	const rows = parseGitLogOutput(stdout, 'aaa111', 'master');
	assert.equal(rows.length, 3);
	assert.equal(rows[0]?.commit?.subject, 'Start');
	assert.equal(rows[0]?.commit?.head, true);
	assert.equal(rows[0]?.commit?.refs[0]?.current, true);
	assert.equal(rows[1]?.commit, null);
	assert.equal(rows[1]?.graph, '|\\');
	assert.equal(rows[2]?.commit?.signature, 'G');
	assert.equal(rows[2]?.commit?.notes, 'note');
	assert.deepEqual(gitLogChildren(rows.flatMap((row) => row.commit ? [row.commit] : []), 'bbb222').map((commit) => commit.id), ['aaa111']);
	assert.deepEqual(gitLogHeadGraph('* '), { before: '', after: ' ' });
	assert.deepEqual(gitLogHeadGraph('| * '), { before: '| ', after: ' ' });
	assert.equal(gitLogHeadGraph('|\\'), null);
});

test('refs, shortlog, reflog, cherry, find, and jump read the usual Git text', () => {
	assert.deepEqual(parseGitLogRefs('HEAD -> master, origin/master, tag: v1', 'master').map((ref) => ref.kind), ['local', 'remote', 'tag']);
	assert.deepEqual(parseGitShortlog('     3\tAda Lovelace <ada@example.com>\n'), [{ count: 3, name: 'Ada Lovelace', email: 'ada@example.com' }]);
	assert.equal(parseGitReflog('abc1234 HEAD@{0} commit: start')[0]?.selector, 'HEAD@{0}');
	assert.equal(parseGitCherry('+ abc1234 only here')[0]?.mark, '+');
	const rows = parseGitLogOutput(`\x1eaaa111\x1faaa\x1f\x1fAda\x1fada@example.com\x1f2026-12-29T12:00:00Z\x1fAda\x1fada@example.com\x1f2026-12-29T12:00:00Z\x1fFix parser\x1f\x1fN\x1f\x1f`, null);
	const commits = rows.flatMap((row) => row.commit ? [row.commit] : []);
	const query = emptyGitLogQuery();
	query.find = 'parser';
	assert.deepEqual(gitLogFindMatches(commits, query, null), ['aaa111']);
	assert.equal(gitLogJump(commits, 'aaa')?.id, 'aaa111');
	const written = new Date(2026, 11, 30, 16, 21, 0);
	assert.equal(formatGitLogDate(written.toISOString()), '2026-12-30 16:21');
	assert.equal(formatGitLogDate(''), '');
	assert.equal(formatGitLogDate('not a date'), '');
	assert.equal(gitLogKinds({ ...emptyGitLogFacts(), wipIndex: 'refs/wip/index/HEAD' }).some((kind) => kind.id === 'wip-index'), true);
	assert.equal(gitLogKinds(emptyGitLogFacts()).some((kind) => kind.id === 'wip-index'), false);
});
