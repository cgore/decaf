import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gitRemoteDefaultSelection, gitRemoteNamed, parseGitRemotes } from './git-remotes';

test('remote -v keeps fetch and push urls for each remote', () => {
	const remotes = parseGitRemotes([
		'origin\thttps://github.com/cgore/decaf.git (fetch)',
		'origin\thttps://github.com/cgore/decaf.git (push)',
		'upstream\thttps://example.com/upstream.git (fetch)',
		'upstream\tssh://git@example.com/upstream.git (push)',
	].join('\n'));
	assert.deepEqual(remotes.map((remote) => remote.name), ['origin', 'upstream']);
	assert.equal(remotes[0]?.fetchUrl, 'https://github.com/cgore/decaf.git');
	assert.equal(remotes[0]?.pushUrl, 'https://github.com/cgore/decaf.git');
	assert.equal(remotes[1]?.fetchUrl, 'https://example.com/upstream.git');
	assert.equal(remotes[1]?.pushUrl, 'ssh://git@example.com/upstream.git');
	assert.equal(gitRemoteDefaultSelection(remotes), 'origin');
	assert.equal(gitRemoteNamed(remotes, 'upstream')?.name, 'upstream');
});

test('the default remote is origin, then the first remote, then none', () => {
	assert.equal(gitRemoteDefaultSelection([]), null);
	assert.equal(gitRemoteDefaultSelection([{ name: 'upstream', fetchUrl: 'https://example.com/a.git', pushUrl: 'https://example.com/a.git' }]), 'upstream');
	assert.equal(gitRemoteNamed([], 'origin'), null);
});
