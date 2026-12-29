import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultProjectNoteView, projectNoteBody, projectPageKeepsFile, readProjectNoteView, toggleProjectTask } from './project-mode';

test('a project page keeps a project note and hands a normal note off', () => {
	assert.equal(projectPageKeepsFile('md', true), true);
	assert.equal(projectPageKeepsFile('md', false), false);
	assert.equal(projectPageKeepsFile('pdf', false), false);
});

test('a project note starts in the vault default view', () => {
	assert.deepEqual(defaultProjectNoteView('preview', true), { mode: 'preview', source: false });
	assert.deepEqual(defaultProjectNoteView('source', true), { mode: 'source', source: false });
	assert.deepEqual(defaultProjectNoteView('source', false), { mode: 'source', source: true });
	assert.deepEqual(defaultProjectNoteView(undefined, undefined), { mode: 'source', source: false });
});

test('saved project view state keeps reading and source choices', () => {
	const fallback = defaultProjectNoteView('source', true);
	assert.deepEqual(readProjectNoteView({ mode: 'preview', source: true }, fallback), { mode: 'preview', source: true });
	assert.deepEqual(readProjectNoteView({ file: 'Chorus.md' }, fallback), fallback);
	assert.deepEqual(readProjectNoteView(null, fallback), fallback);
});

test('reading view leaves the project frontmatter out of the body', () => {
	assert.equal(projectNoteBody('---\ndecaf: project\n---\n\n# Chorus\n'), '\n# Chorus\n');
	assert.equal(projectNoteBody('# Chorus\n'), '# Chorus\n');
});

test('a reading-view checkbox toggles that task line', () => {
	const note = '# Decaf\n\n## To-dos\n\n- [ ] Write the brief\n- [x] Name the project\n';
	assert.equal(toggleProjectTask(note, 0), '# Decaf\n\n## To-dos\n\n- [x] Write the brief\n- [x] Name the project\n');
	assert.equal(toggleProjectTask(note, 1), '# Decaf\n\n## To-dos\n\n- [ ] Write the brief\n- [ ] Name the project\n');
	assert.equal(toggleProjectTask(note, 2), null);
});
