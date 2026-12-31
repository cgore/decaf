import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	formatGitBranchDistance,
	gitBranchCreateStart,
	gitRemoteLocalName,
	groupGitBranches,
	parseGitBranchRefs,
} from './git-branches';

test('branch refs keep local and remote branches and drop remote HEAD', () => {
	const stdout = [
		['refs/heads/master', 'master', 'aaa', 'Start', '*', '0 0', ''].join('\0'),
		['refs/heads/topic', 'topic', 'bbb', 'Side', ' ', '2 1', ''].join('\0'),
		['refs/remotes/origin/HEAD', 'origin', 'aaa', 'Start', ' ', '0 0', 'refs/remotes/origin/master'].join('\0'),
		['refs/remotes/origin/master', 'origin/master', 'aaa', 'Start', ' ', '0 0', ''].join('\0'),
		['refs/remotes/origin/topic', 'origin/topic', 'ccc', 'Remote side', ' ', '1 0', ''].join('\0'),
	].join('\n');
	const refs = parseGitBranchRefs(stdout);
	assert.deepEqual(refs.map((ref) => ref.name), ['master', 'topic', 'origin/master', 'origin/topic']);
	assert.equal(refs[0]?.current, true);
	assert.equal(refs[1]?.ahead, 2);
	assert.equal(refs[1]?.behind, 1);
	assert.equal(refs[2]?.remote, 'origin');
	const groups = groupGitBranches(refs);
	assert.deepEqual(groups.local.map((ref) => ref.name), ['master', 'topic']);
	assert.deepEqual(groups.remotes.map((remote) => remote.name), ['origin']);
	assert.deepEqual(groups.remotes[0]?.branches.map((ref) => ref.name), ['origin/master', 'origin/topic']);
});

test('branch distance uses words, and a new branch starts at the open commit', () => {
	assert.equal(formatGitBranchDistance(0, 0), 'same commit');
	assert.equal(formatGitBranchDistance(3, 0), '3 ahead');
	assert.equal(formatGitBranchDistance(0, 1), '1 behind');
	assert.equal(formatGitBranchDistance(3, 1), '3 ahead, 1 behind');
	assert.equal(gitRemoteLocalName('origin/topic'), 'topic');
	assert.equal(gitRemoteLocalName('origin/feature/x'), 'feature/x');
	assert.equal(gitRemoteLocalName('origin'), null);
	assert.equal(gitBranchCreateStart(null), 'HEAD');
	assert.equal(gitBranchCreateStart('abc123'), 'abc123');
});
