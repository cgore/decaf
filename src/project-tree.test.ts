import assert from 'node:assert/strict';
import { test } from 'node:test';
import { normalizeFolderNoteSettings } from './folder-note';
import { ancestorChain, isChildProject, parentProject, projectScopeFolder } from './project-tree';

const inside = normalizeFolderNoteSettings('inside', '_about_');

test('a folder note owns its folder, and a vault-root note owns none', () => {
	assert.equal(projectScopeFolder('Sapphire Star/Sapphire Star.md', inside), 'Sapphire Star');
	assert.equal(projectScopeFolder('Chorus.md', inside), null);
	assert.equal(projectScopeFolder('Sapphire Star/Notes.md', inside), 'Sapphire Star');
	assert.equal(projectScopeFolder('Sapphire Star/Notes.md', null), 'Sapphire Star');
});

test('a project in a subdirectory is a child, and same-folder projects are siblings', () => {
	assert.equal(isChildProject('Sapphire Star/Sapphire Star Video Game/Sapphire Star Video Game.md', 'Sapphire Star/Sapphire Star.md', inside), true);
	assert.equal(isChildProject('Sapphire Star/The Sapphire Star - Brother Gary.md', 'Sapphire Star/Sapphire Star.md', inside), false);
	assert.equal(isChildProject('Chorus.md', 'Sapphire Star/Sapphire Star.md', inside), false);
	assert.equal(isChildProject('Sapphire Star/Sapphire Star.md', 'Chorus.md', inside), false);
});

test('the parent is the nearest ancestor, and the chain runs outermost first', () => {
	const projects = [
		'Sapphire Star/Sapphire Star.md',
		'Sapphire Star/Sapphire Star Video Game/Sapphire Star Video Game.md',
		'Sapphire Star/Sapphire Star Video Game/Levels/Levels.md',
		'Sapphire Star/The Sapphire Star - Brother Gary.md',
	];
	assert.equal(parentProject('Sapphire Star/Sapphire Star Video Game/Levels/Levels.md', projects, inside), 'Sapphire Star/Sapphire Star Video Game/Sapphire Star Video Game.md');
	assert.equal(parentProject('Sapphire Star/Sapphire Star Video Game/Sapphire Star Video Game.md', projects, inside), 'Sapphire Star/Sapphire Star.md');
	assert.equal(parentProject('Sapphire Star/The Sapphire Star - Brother Gary.md', projects, inside), null);
	assert.deepEqual(ancestorChain('Sapphire Star/Sapphire Star Video Game/Levels/Levels.md', projects, inside), [
		'Sapphire Star/Sapphire Star.md',
		'Sapphire Star/Sapphire Star Video Game/Sapphire Star Video Game.md',
		'Sapphire Star/Sapphire Star Video Game/Levels/Levels.md',
	]);
	assert.deepEqual(ancestorChain('Sapphire Star/Sapphire Star.md', projects, inside), ['Sapphire Star/Sapphire Star.md']);
});
