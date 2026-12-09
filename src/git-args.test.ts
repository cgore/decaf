import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatGitStatus, gitCommandDenied } from './git-args';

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
