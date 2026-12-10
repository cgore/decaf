import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newRootDocument, planRootWrite, previewFileText, readRootNote, relativeFileProblem, suggestRootKind, writeRootFields } from './root-note';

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

function problem(markdown: string): string {
	const read = readRootNote(markdown);
	return 'error' in read ? read.error : '';
}

function problemOf(result: { error: string } | { after: string }): string {
	return 'error' in result ? result.error : '';
}
