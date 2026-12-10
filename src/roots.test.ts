import assert from 'node:assert/strict';
import { test } from 'node:test';
import { clearMachine, readRoots, removeRoot, rootIdFor, rootPathProblem, setMachinePath, writeRootLinks, writeRoots } from './roots';

const note = `---
decaf: chat
decaf-account: xai-2
---

#### You

Hello
`;

test('a chat without decaf-roots is an empty map', () => {
	const read = readRoots(note);
	assert.equal(read.error, null);
	assert.equal(read.links, null);
	assert.deepEqual(read.map.ids, []);
});

test('writing a root keeps the other machine and the other keys', () => {
	const started = readRoots(note).map;
	const withLaptop = setMachinePath(started, 'decaf', 'laptop', 'C:\\src\\decaf');
	const withDesktop = setMachinePath(withLaptop, 'decaf', 'Habakkuk', 'D:\\Programming\\Obsidian\\decaf');
	const written = writeRoots(note, withDesktop);
	const again = readRoots(written);
	assert.equal(again.error, null);
	assert.deepEqual(again.map.ids, ['decaf']);
	assert.equal(again.map.byId.decaf?.paths.laptop, 'C:\\src\\decaf');
	assert.equal(again.map.byId.decaf?.paths.Habakkuk, 'D:\\Programming\\Obsidian\\decaf');
	assert.match(written, /decaf-account: xai-2/);
	assert.match(written, /#### You/);
	const updated = writeRoots(written, setMachinePath(again.map, 'decaf', 'Habakkuk', 'D:\\Programming\\decaf'));
	const kept = readRoots(updated);
	assert.equal(kept.map.byId.decaf?.paths.laptop, 'C:\\src\\decaf');
	assert.equal(kept.map.byId.decaf?.paths.Habakkuk, 'D:\\Programming\\decaf');
});

test('clear path leaves the root id and remove drops it', () => {
	let map = setMachinePath(readRoots(note).map, 'decaf', 'Habakkuk', 'D:\\Programming\\Obsidian\\decaf');
	map = setMachinePath(map, 'some-lib', 'Habakkuk', 'D:\\Programming\\some-lib');
	const cleared = clearMachine(map, 'decaf', 'Habakkuk');
	assert.deepEqual(cleared.ids, ['decaf', 'some-lib']);
	assert.deepEqual(cleared.byId.decaf?.machines, []);
	const removed = removeRoot(cleared, 'decaf');
	assert.deepEqual(removed.ids, ['some-lib']);
	const written = writeRoots(note, removeRoot(removed, 'some-lib'));
	assert.equal(written.includes('decaf-roots'), false);
});

test('a flow value is left unread', () => {
	const markdown = '---\ndecaf: chat\ndecaf-roots: {decaf: {Habakkuk: \'D:\\\\x\'}}\n---\n';
	const read = readRoots(markdown);
	assert.equal(read.error, 'decaf-roots could not be read.');
	assert.deepEqual(read.map.ids, []);
});

test('a quoted machine name round-trips', () => {
	const map = setMachinePath(readRoots(note).map, 'decaf', 'My Laptop', 'C:\\src\\decaf');
	const read = readRoots(writeRoots(note, map));
	assert.equal(read.map.byId.decaf?.paths['My Laptop'], 'C:\\src\\decaf');
});

test('root ids slug like account ids', () => {
	assert.equal(rootIdFor('Decaf', []), 'decaf');
	assert.equal(rootIdFor('Decaf', ['decaf']), 'decaf');
	assert.equal(rootIdFor('???', []), 'root');
	assert.equal(rootIdFor('!!!', ['root']), 'root-2');
});

test('a chat can list root notes as wikilinks', () => {
	const markdown = `---
decaf: chat
decaf-roots:
  - '[[Projects/Decaf]]'
  - "[[Other/Lib|library]]"
---
`;
	const read = readRoots(markdown);
	assert.equal(read.error, null);
	assert.deepEqual(read.links, ['Projects/Decaf', 'Other/Lib']);
	assert.deepEqual(read.map.ids, []);
	const written = writeRootLinks(note, ['Projects/Decaf', 'Other/Lib']);
	assert.deepEqual(readRoots(written).links, ['Projects/Decaf', 'Other/Lib']);
	assert.match(written, /decaf-account: xai-2/);
	assert.equal(writeRootLinks(written, []).includes('decaf-roots'), false);
});

test('an empty link list is not a map', () => {
	const read = readRoots('---\ndecaf: chat\ndecaf-roots: []\n---\n');
	assert.equal(read.error, null);
	assert.deepEqual(read.links, []);
});

test('a mix of a link and a folder map cannot be read', () => {
	const markdown = `---
decaf: chat
decaf-roots:
  - '[[Projects/Decaf]]'
  decaf:
    Habakkuk: 'D:\\repo'
---
`;
	assert.equal(readRoots(markdown).error, 'decaf-roots could not be read.');
});

test('a root path has to be an absolute folder outside the vault', () => {
	const vault = 'C:\\Users\\cgore\\OneDrive\\Documents';
	assert.equal(rootPathProblem('', vault), 'Enter a folder path.');
	assert.equal(rootPathProblem('decaf', vault), 'The path must be absolute.');
	assert.equal(rootPathProblem('C:\\', vault), 'The path is a drive root.');
	assert.equal(rootPathProblem('C:\\Users\\cgore\\OneDrive\\Documents\\Notes', vault), 'That folder is inside the vault.');
	assert.equal(rootPathProblem(vault, vault), 'That folder is inside the vault.');
	assert.equal(rootPathProblem('D:\\Programming\\Obsidian\\decaf', vault), null);
});

test('CRLF frontmatter stays CRLF', () => {
	const crlf = note.replace(/\n/g, '\r\n');
	const written = writeRoots(crlf, setMachinePath(readRoots(crlf).map, 'decaf', 'Habakkuk', 'D:\\repo'));
	assert.equal(written.includes('\r\n'), true);
	assert.equal(written.includes('\n\n####'), false);
	assert.equal(readRoots(written).map.byId.decaf?.paths.Habakkuk, 'D:\\repo');
});
