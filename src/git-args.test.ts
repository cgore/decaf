import assert from 'node:assert/strict';
import { test } from 'node:test';
import { gitCommandDenied } from './git-args';

test('a deny rule matches the canonical git line and not a message', () => {
	const rules = [{ kind: 'command' as const, effect: 'deny' as const, pattern: 'git commit' }];
	assert.equal(gitCommandDenied('git commit', ['hello'], rules), 'Decaf denied that command.');
	assert.equal(gitCommandDenied('git commit', ['git push origin'], rules), 'Decaf denied that command.');
	assert.equal(gitCommandDenied('git status', ['git push origin'], [{ kind: 'command', effect: 'deny', pattern: 'git push' }]), null);
	assert.equal(gitCommandDenied('git add', ['git'], [{ kind: 'command', effect: 'deny', pattern: 'git push' }]), null);
});
