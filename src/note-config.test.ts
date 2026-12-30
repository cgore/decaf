import assert from 'node:assert/strict';
import { test } from 'node:test';
import { linksWithoutRoot, missingThisComputerFolder, projectConfigFromForm, projectConfigProblem, projectUsesRoot, rootConfigProblem, rootLinkTaken, rootNoteOpen, rootPathsFromRows, thisComputerHasFolder, thisComputerRowLabel } from './note-config';
import { readProjectConfig, writeProjectConfig } from './project-note';
import { readRootNote, rootNameProblem, writeRootNote } from './root-note';

const project = `---
decaf: project
decaf-account: work
model: grok-4.7
context: 256000
effort: high
decaf-approve: always
decaf-roots:
  - "[[Chorus repo]]"
---

# Chorus
`;

const root = `---
decaf: root
decaf-root-name: decaf
decaf-root-type: code
decaf-version-control: git
decaf-writes: allow
decaf-root-paths:
  Habakkuk: 'D:\\Programming\\Obsidian\\decaf'
---

Notes about this checkout.
`;

test('a project config reads and writes the frontmatter fields', () => {
	const read = readProjectConfig(project);
	assert.deepEqual(read, {
		roots: ['Chorus repo'],
		account: 'work',
		model: 'grok-4.7',
		context: '256000',
		effort: 'high',
		approval: 'always',
	});
	const next = writeProjectConfig(project, {
		roots: ['Obsidian Decaf Source'],
		account: null,
		model: 'grok-4.6',
		context: '500000',
		effort: 'xhigh',
		approval: null,
	});
	assert.deepEqual(readProjectConfig(next), {
		roots: ['Obsidian Decaf Source'],
		account: null,
		model: 'grok-4.6',
		context: '500000',
		effort: 'xhigh',
		approval: null,
	});
	assert.match(next, /# Chorus/);
	const cleared = writeProjectConfig(project, {
		roots: [],
		account: null,
		model: null,
		context: null,
		effort: null,
		approval: 'ask',
	});
	assert.deepEqual(readProjectConfig(cleared), {
		roots: [],
		account: null,
		model: null,
		context: null,
		effort: null,
		approval: 'ask',
	});
});

test('a project form stores a parsed context and refuses a window without a model', () => {
	assert.equal(projectConfigProblem({ model: '', context: '32k', effort: '' }), 'Set a model before a context window.');
	assert.equal(projectConfigProblem({ model: '', context: '', effort: 'high' }), 'Set a model before an effort.');
	assert.equal(projectConfigProblem({ model: 'grok-4.7', context: 'wide', effort: '' }), 'That context window is not a token count.');
	const formed = projectConfigFromForm({
		roots: ['Chorus repo'],
		account: ' work ',
		model: ' grok-4.7 ',
		context: '32k',
		effort: 'high',
		approval: '',
	});
	assert.equal('config' in formed, true);
	if (!('config' in formed)) return;
	assert.equal(formed.config.account, 'work');
	assert.equal(formed.config.model, 'grok-4.7');
	assert.equal(formed.config.context, '32000');
	assert.equal(formed.config.approval, null);
});

test('a root config writes the name and keeps the body', () => {
	assert.equal(rootNameProblem(''), 'Enter a root name.');
	assert.equal(rootNameProblem('vault'), 'The name vault is the running vault.');
	assert.equal(rootNameProblem('decaf'), null);
	const next = writeRootNote(root, {
		name: 'obsidian-decaf',
		type: 'folder',
		versionControl: 'none',
		writes: 'refuse',
		paths: { Habakkuk: 'D:\\repo', laptop: 'C:\\repo' },
	});
	const read = readRootNote(next);
	if (!('note' in read)) throw new Error(read.error);
	assert.equal(read.note.name, 'obsidian-decaf');
	assert.equal(read.note.type, 'folder');
	assert.equal(read.note.writes, 'refuse');
	assert.equal(read.note.paths.laptop, 'C:\\repo');
	assert.match(next, /Notes about this checkout/);
});

test('a root form refuses a taken name and a blank computer path', () => {
	assert.equal(rootConfigProblem({ name: 'decaf', type: 'code', versionControl: 'git', writes: 'allow', paths: {} }, ['decaf']), 'That root name is already used.');
	assert.equal(rootConfigProblem({ name: 'other', type: 'code', versionControl: 'git', writes: 'allow', paths: { Habakkuk: '' } }, []), 'Enter a folder for each computer.');
	assert.deepEqual(rootPathsFromRows([{ machine: 'Habakkuk', folder: 'D:\\repo' }, { machine: '', folder: '' }]), { paths: { Habakkuk: 'D:\\repo' } });
	assert.deepEqual(rootPathsFromRows([{ machine: 'Habakkuk', folder: '' }]), { error: 'Enter a folder for each computer.' });
	assert.deepEqual(rootPathsFromRows([{ machine: 'Habakkuk', folder: 'D:\\a' }, { machine: 'Habakkuk', folder: 'D:\\b' }]), { error: 'That computer is already listed.' });
});

test('this computer is marked when its folder is set, and named when it is missing', () => {
	assert.equal(thisComputerHasFolder([{ machine: 'Habakkuk', folder: 'D:\\repo' }, { machine: 'laptop', folder: 'C:\\repo' }], 'Habakkuk'), true);
	assert.equal(thisComputerHasFolder([{ machine: 'Habakkuk', folder: '' }, { machine: 'laptop', folder: 'C:\\repo' }], 'Habakkuk'), false);
	assert.equal(thisComputerHasFolder([{ machine: 'laptop', folder: 'C:\\repo' }], 'Habakkuk'), false);
	assert.equal(thisComputerRowLabel('Habakkuk'), 'Habakkuk (this computer)');
	assert.equal(missingThisComputerFolder('Habakkuk'), 'No folder is set for this computer (Habakkuk).');
});

test('a linked root is recognized by path, file name, or root name', () => {
	const row = { path: 'Roots/Obsidian Decaf Source.md', name: 'Obsidian Decaf Source', id: 'obsidian-decaf-source' };
	assert.equal(rootLinkTaken('Roots/Obsidian Decaf Source', row), true);
	assert.equal(rootLinkTaken('Obsidian Decaf Source', row), true);
	assert.equal(rootLinkTaken('obsidian-decaf-source', row), true);
	assert.equal(rootNoteOpen(row, ['Chorus repo']), true);
	assert.equal(rootNoteOpen(row, ['Roots/Obsidian Decaf Source']), false);
});

test('a project uses a root when its link resolves there, and remove drops that link', () => {
	const row = { path: 'Roots/Obsidian Decaf Source.md', name: 'Obsidian Decaf Source', id: 'obsidian-decaf-source' };
	const dest = (link: string) => link === 'Chorus repo' ? 'Roots/Chorus.md' : link === 'Obsidian Decaf Source' ? 'Roots/Obsidian Decaf Source.md' : null;
	assert.equal(projectUsesRoot(['Obsidian Decaf Source'], row, dest), true);
	assert.equal(projectUsesRoot(['Chorus repo'], row, dest), false);
	assert.equal(projectUsesRoot(['obsidian-decaf-source'], row, dest), true);
	assert.deepEqual(linksWithoutRoot(['Chorus repo', 'Obsidian Decaf Source'], row, dest), ['Chorus repo']);
});
