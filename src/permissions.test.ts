import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	commandMatches,
	dangerousCommandReason,
	decideCommand,
	isReadOnlyCommand,
	decideDomain,
	decidePath,
	domainMatches,
	normalizePermissionRules,
	pathMatches,
	permissionByMode,
	reviewVerdict,
} from './permissions';

test('a domain rule matches the host and its subdomains', () => {
	assert.equal(domainMatches('example.com', 'example.com'), true);
	assert.equal(domainMatches('example.com', 'www.example.com'), true);
	assert.equal(domainMatches('example.com', 'notexample.com'), false);
	assert.equal(domainMatches('*.example.com', 'www.example.com'), true);
	assert.equal(domainMatches('*.example.com', 'example.com'), false);
	assert.equal(domainMatches('*', 'example.com'), true);
});

test('a deny rule beats an allow rule, and anything else asks', () => {
	const rules = normalizePermissionRules([
		{ kind: 'domain', effect: 'allow', pattern: 'example.com' },
		{ kind: 'domain', effect: 'deny', pattern: 'secret.example.com' },
		{ kind: 'nope', effect: 'allow', pattern: 'x' },
		{ kind: 'domain', effect: 'allow', pattern: '   ' },
	]);
	assert.equal(rules.length, 2);
	assert.equal(decideDomain(rules, 'www.example.com'), 'allow');
	assert.equal(decideDomain(rules, 'secret.example.com'), 'deny');
	assert.equal(decideDomain(rules, 'other.test'), 'ask');
	assert.equal(decideCommand([{ kind: 'command', effect: 'allow', pattern: 'git' }], 'git status'), 'allow');
	assert.equal(decideCommand([{ kind: 'command', effect: 'deny', pattern: 'git' }], 'git status'), 'deny');
	assert.equal(decideCommand([], 'npm test'), 'ask');
});

test('a path rule matches a folder, a file, and a relative name', () => {
	assert.equal(pathMatches('D:/Vault', 'D:/Vault/People/Note.md'), true);
	assert.equal(pathMatches('D:/Vault/People', 'D:/Vault/People2/Note.md'), false);
	assert.equal(pathMatches('Secret.md', 'D:/Vault/People/Secret.md'), true);
	assert.equal(pathMatches('People/*.md', 'd:\\Vault\\People\\A.md'), true);
	assert.equal(pathMatches('D:/Vault/*.md', 'D:/Vault/People/A.md'), false);
	assert.equal(commandMatches('git', 'git status'), true);
	assert.equal(commandMatches('git', 'gitk'), false);
	assert.equal(commandMatches('npm test*', 'npm test --watch'), true);
});

test('the vault stays allowed until a path rule denies it', () => {
	assert.equal(decidePath([], 'D:/Vault/Note.md', ['D:/Vault']), 'allow');
	assert.equal(decidePath([{ kind: 'path', effect: 'deny', pattern: 'Secret.md' }], 'D:/Vault/People/Secret.md', ['D:/Vault']), 'deny');
	assert.equal(decidePath([], 'D:/Other/a.md', ['D:/Vault']), 'ask');
	assert.equal(decidePath([{ kind: 'path', effect: 'allow', pattern: 'D:/Other' }], 'D:/Other/a.md', ['D:/Vault']), 'allow');
});

test('a dangerous command stays denied when an allow rule matches it', () => {
	const allow = [{ kind: 'command' as const, effect: 'allow' as const, pattern: '*' }];
	assert.match(dangerousCommandReason('format C:') ?? '', /denylist/);
	assert.equal(decideCommand(allow, 'format C:'), 'deny');
	assert.equal(decideCommand(allow, 'rm -rf /'), 'deny');
	assert.equal(decideCommand(allow, 'rm -rf C:\\'), 'deny');
	assert.equal(decideCommand(allow, 'Remove-Item -Recurse -Force C:\\'), 'deny');
	assert.equal(decideCommand(allow, 'del /s /q C:\\'), 'deny');
	assert.equal(dangerousCommandReason('git format-patch HEAD~1'), null);
	assert.equal(decideCommand(allow, 'rm -rf ./node_modules'), 'allow');
	assert.equal(decideCommand([], 'git push'), 'ask');
	assert.equal(decideCommand(allow, 'git status | rm -rf /'), 'deny');
});

test('a read-only command skips the prompt unless a deny rule matches', () => {
	assert.equal(isReadOnlyCommand('git status'), true);
	assert.equal(isReadOnlyCommand('git diff -- README.md'), true);
	assert.equal(isReadOnlyCommand('git push'), false);
	assert.equal(isReadOnlyCommand('git status | findstr M'), false);
	assert.equal(isReadOnlyCommand('Get-ChildItem'), true);
	assert.equal(decideCommand([], 'git status'), 'allow');
	assert.equal(decideCommand([], 'dir'), 'allow');
	assert.equal(decideCommand([{ kind: 'command', effect: 'deny', pattern: 'git' }], 'git status'), 'deny');
	assert.equal(decideCommand([], 'npm test'), 'ask');
});

test('a chat mode decides whether a prompt is shown', () => {
	assert.equal(permissionByMode('always', null), 'allow');
	assert.equal(permissionByMode('always', 'escalate'), 'allow');
	assert.equal(permissionByMode('ask', 'allow'), 'card');
	assert.equal(permissionByMode('smart', null), 'card');
	assert.equal(permissionByMode('smart', 'allow'), 'allow');
	assert.equal(permissionByMode('smart', 'escalate'), 'smart-card');
});

test('a reviewer allows only an explicit allow', () => {
	assert.equal(reviewVerdict('allow'), 'allow');
	assert.equal(reviewVerdict('Allow\nThe page is public.'), 'allow');
	assert.equal(reviewVerdict('escalate'), 'escalate');
	assert.equal(reviewVerdict(''), 'escalate');
	assert.equal(reviewVerdict('I think this is fine'), 'escalate');
});
