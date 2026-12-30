import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adoptRootDocument, isDecafRootMarkdown, newRootDocument, planRootWrite, previewFileText, readRootNote, relativeFileProblem, rootPageKeepsFile, suggestRootKind, writeRootFields } from './root-note';

const note = `---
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

test('a root note reads its fields and defaults the ones that are missing', () => {
	const read = readRootNote(note);
	assert.equal('note' in read, true);
	if (!('note' in read)) return;
	assert.equal(read.note.name, 'decaf');
	assert.equal(read.note.type, 'code');
	assert.equal(read.note.versionControl, 'git');
	assert.equal(read.note.writes, 'allow');
	assert.equal(read.note.paths.Habakkuk, 'D:\\Programming\\Obsidian\\decaf');
	const sparse = readRootNote('---\ndecaf: root\ndecaf-root-name: lib\n---\n');
	if (!('note' in sparse)) throw new Error('expected a note');
	assert.deepEqual(sparse.note, { name: 'lib', type: 'folder', versionControl: 'none', writes: 'allow', paths: {} });
});

test('a root note rejects a bad type and a note that is not a root', () => {
	assert.equal(problem("---\ndecaf: chat\n---\n"), 'That note is not a Decaf root.');
	assert.equal(problem('---\ndecaf: root\ndecaf-root-type: repo\n---\n'), 'That root type is not vault, code, or folder.');
	assert.equal(problem('---\ndecaf: root\ndecaf-version-control: svn\n---\n'), 'That version control is not none or git.');
	assert.equal(problem('---\ndecaf: root\ndecaf-writes: maybe\n---\n'), 'That writes setting is not allow or refuse.');
	assert.equal(problem('---\ndecaf: root\ndecaf-root-paths: []\n---\n'), 'decaf-root-paths could not be read.');
});

test('an existing note becomes a root and keeps its body', () => {
	const source = '---\ntags:\n  - project\naliases:\n  - Decaf plugin\n---\n\n# Obsidian Decaf Plugin\n\nNotes stay.\n';
	const adopted = adoptRootDocument(source, { name: 'obsidian-decaf-plugin', type: 'code', versionControl: 'git', writes: 'allow', paths: { Habakkuk: 'C:\\Programming\\Obsidian\\decaf' } });
	if (!('text' in adopted)) throw new Error(adopted.error);
	const read = readRootNote(adopted.text);
	if (!('note' in read)) throw new Error(read.error);
	assert.equal(read.note.name, 'obsidian-decaf-plugin');
	assert.equal(read.note.type, 'code');
	assert.equal(read.note.paths.Habakkuk, 'C:\\Programming\\Obsidian\\decaf');
	assert.match(adopted.text, /tags:/);
	assert.match(adopted.text, /# Obsidian Decaf Plugin/);
	assert.match(adopted.text, /Notes stay\./);
	const heading = adoptRootDocument('# Plain\n\nBody.\n', { name: 'plain', type: 'folder', versionControl: 'none', writes: 'allow', paths: {} });
	if (!('text' in heading)) throw new Error(heading.error);
	assert.match(heading.text, /^---\n/);
	assert.match(heading.text, /# Plain/);
	const kept = adoptRootDocument('---\ndecaf: root\ndecaf-root-name: custom\n---\n\nBody.\n', { name: 'other', type: 'folder', versionControl: 'none', writes: 'refuse', paths: {} });
	if (!('text' in kept)) throw new Error(kept.error);
	const keptNote = readRootNote(kept.text);
	if (!('note' in keptNote)) throw new Error(keptNote.error);
	assert.equal(keptNote.note.name, 'custom');
	assert.equal(keptNote.note.writes, 'refuse');
	assert.equal(adoptError('---\ndecaf: chat\n---\n'), 'That file is a Decaf chat. Leave the chat note unchanged.');
	assert.equal(adoptError('---\ndecaf: skill\n---\n'), 'That file is a Decaf skill. Leave the skill note unchanged.');
});

test('saving root fields keeps the name and the note body', () => {
	const next = writeRootFields(note, { type: 'folder', versionControl: 'none', writes: 'refuse', paths: { Habakkuk: 'D:\\repo', laptop: 'C:\\repo' } });
	const read = readRootNote(next);
	if (!('note' in read)) throw new Error('expected a note');
	assert.equal(read.note.name, 'decaf');
	assert.equal(read.note.type, 'folder');
	assert.equal(read.note.versionControl, 'none');
	assert.equal(read.note.writes, 'refuse');
	assert.equal(read.note.paths.laptop, 'C:\\repo');
	assert.match(next, /Notes about this checkout/);
	const created = newRootDocument(read.note);
	assert.match(created, /decaf: root/);
	assert.match(created, /decaf-root-name: decaf/);
});

test('a folder suggests vault, code, or folder', () => {
	assert.deepEqual(suggestRootKind(true, true), { type: 'vault', versionControl: 'none' });
	assert.deepEqual(suggestRootKind(false, true), { type: 'code', versionControl: 'git' });
	assert.deepEqual(suggestRootKind(false, false), { type: 'folder', versionControl: 'none' });
});

test('a file path has to stay inside the root', () => {
	assert.equal(relativeFileProblem(''), 'Pass a path.');
	assert.equal(relativeFileProblem('src/main.ts'), null);
	assert.equal(relativeFileProblem('Makefile'), null);
	assert.equal(relativeFileProblem('C:\\repo\\main.ts'), 'That path must stay inside the root.');
	assert.equal(relativeFileProblem('../main.ts'), 'That path cannot leave the root.');
	assert.equal(relativeFileProblem('src/.git/config'), 'That path cannot leave the root.');
	assert.equal(relativeFileProblem('src/\nmain.ts'), 'That path cannot contain a new line.');
});

test('a new file takes text and an existing file takes hunks', () => {
	assert.deepEqual(planRootWrite({ exists: false, current: '', text: 'hello', hunks: null, relative: 'a.txt' }), { after: 'hello', hunks: null });
	assert.equal(problemOf(planRootWrite({ exists: false, current: '', text: null, hunks: [{ oldString: 'a', newString: 'b' }], relative: 'a.txt' })), 'That file is missing. Pass text.');
	assert.equal(problemOf(planRootWrite({ exists: true, current: 'hello', text: 'hello!', hunks: null, relative: 'a.txt' })), 'That file already exists. Pass hunks.');
	assert.equal(problemOf(planRootWrite({ exists: true, current: 'hello', text: 'x', hunks: [{ oldString: 'h', newString: 'j' }], relative: 'a.txt' })), 'Pass text or hunks, not both.');
	assert.equal(problemOf(planRootWrite({ exists: true, current: 'hello', text: null, hunks: null, relative: 'a.txt' })), 'Pass text or hunks.');
	assert.equal(problemOf(planRootWrite({ exists: false, current: '', text: 'a\0b', hunks: null, relative: 'a.txt' })), 'That text cannot contain a null.');
	const planned = planRootWrite({ exists: true, current: 'hello', text: null, hunks: [{ oldString: 'hello', newString: 'hi' }], relative: 'a.txt' });
	assert.deepEqual(planned, { after: 'hi', hunks: [{ oldString: 'hello', newString: 'hi' }] });
	assert.equal(previewFileText(''), '(empty file)');
	assert.match(previewFileText('x'.repeat(8001)), /The preview was cut/);
});

test('a root page keeps a root note and hands a normal note off', () => {
	assert.equal(rootPageKeepsFile('md', true), true);
	assert.equal(rootPageKeepsFile('md', false), false);
	assert.equal(rootPageKeepsFile('pdf', false), false);
	assert.equal(isDecafRootMarkdown(note), true);
	assert.equal(isDecafRootMarkdown('---\ndecaf: project\n---\n'), false);
});

function adoptError(markdown: string): string {
	const adopted = adoptRootDocument(markdown, { name: 'note', type: 'folder', versionControl: 'none', writes: 'allow', paths: {} });
	return 'error' in adopted ? adopted.error : '';
}

function problem(markdown: string): string {
	const read = readRootNote(markdown);
	return 'error' in read ? read.error : '';
}

function problemOf(result: { error: string } | { after: string }): string {
	return 'error' in result ? result.error : '';
}
