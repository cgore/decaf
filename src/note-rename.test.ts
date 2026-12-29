import assert from 'node:assert/strict';
import { test } from 'node:test';
import { noteRenameProblem, noteTitleName, renamedNotePath } from './note-rename';

test('a title rename keeps the folder and the markdown extension', () => {
	assert.equal(noteTitleName('  Saint Charles  '), 'Saint Charles');
	assert.equal(renamedNotePath('Chats', 'Saint Charles'), 'Chats/Saint Charles.md');
	assert.equal(renamedNotePath('', 'Saint Charles.md'), 'Saint Charles.md');
	assert.equal(renamedNotePath('/', 'Cargo ship'), 'Cargo ship.md');
});

test('a title rename refuses an empty, reserved, or taken name', () => {
	assert.equal(noteRenameProblem('   ', { windows: true, taken: false }), 'File name cannot be empty.');
	assert.equal(noteRenameProblem('Cargo/ship', { windows: true, taken: false }), 'That name has a character a file cannot use.');
	assert.equal(noteRenameProblem('.hidden', { windows: false, taken: false }), 'File name cannot start with a dot.');
	assert.equal(noteRenameProblem('CON', { windows: true, taken: false }), 'File name is forbidden: CON');
	assert.equal(noteRenameProblem('Notes.', { windows: true, taken: false }), 'File names cannot end with a dot or a space.');
	assert.equal(noteRenameProblem('Cargo ship', { windows: true, taken: true }), 'A file with that name already exists.');
	assert.equal(noteRenameProblem('Cargo ship', { windows: true, taken: false }), null);
});
