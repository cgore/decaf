import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pathInFolder, vaultFolder } from './vault-query';

test('a vault folder is a relative path and stays out of .obsidian', () => {
	assert.deepEqual(vaultFolder(' People/Notes/ '), { folder: 'People/Notes' });
	assert.deepEqual(vaultFolder('[[People/Notes]]'), { folder: 'People/Notes' });
	assert.equal('error' in vaultFolder(''), true);
	assert.equal('error' in vaultFolder('../People'), true);
	assert.equal('error' in vaultFolder('.obsidian/plugins'), true);
	assert.equal('error' in vaultFolder('C:/Vault/People'), true);
});

test('a folder holds the notes under it', () => {
	assert.equal(pathInFolder('People/Ada.md', 'People'), true);
	assert.equal(pathInFolder('People/Notes/Ada.md', 'People'), true);
	assert.equal(pathInFolder('People.md', 'People'), false);
	assert.equal(pathInFolder('Peoples/Ada.md', 'People'), false);
});
