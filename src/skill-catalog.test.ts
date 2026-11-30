import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mergeSkillCatalog, skillCatalogLine, type SkillCatalogEntry } from './skill-catalog';

function skill(patch: Partial<SkillCatalogEntry> & Pick<SkillCatalogEntry, 'name' | 'source'>): SkillCatalogEntry {
	return {
		description: '',
		whenToUse: '',
		disableModelInvocation: false,
		version: patch.source === 'bundled' ? '0.1.0' : null,
		path: patch.source === 'vault' ? 'Skills/note.md' : null,
		replacesBundled: false,
		...patch,
	};
}

test('a vault skill replaces the bundled skill of the same name', () => {
	const merged = mergeSkillCatalog(
		[skill({ name: 'find-notes', source: 'bundled', description: 'shipped' }), skill({ name: 'summarize', source: 'bundled' })],
		[skill({ name: 'find-notes', source: 'vault', description: 'mine', path: 'Notes/find.md' }), skill({ name: 'local', source: 'vault' })],
	);
	assert.deepEqual(merged.map((item) => item.name), ['find-notes', 'summarize', 'local']);
	assert.equal(merged[0]?.source, 'vault');
	assert.equal(merged[0]?.replacesBundled, true);
	assert.equal(merged[1]?.source, 'bundled');
	assert.match(skillCatalogLine(merged[0]!), /vault Notes\/find\.md/);
	assert.match(skillCatalogLine(merged[0]!), /replaces the Decaf skill/);
	assert.match(skillCatalogLine(merged[1]!), /Decaf 0\.1\.0/);
});
