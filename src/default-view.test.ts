import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultNoteView } from './default-view';

test('a project note opens as a project and a root note opens as a root', () => {
	assert.equal(defaultNoteView(true, false, false), 'project');
	assert.equal(defaultNoteView(false, true, false), 'root');
	assert.equal(defaultNoteView(false, false, false), null);
});

test('Open as note keeps that pane on the normal editor', () => {
	assert.equal(defaultNoteView(true, false, true), null);
	assert.equal(defaultNoteView(false, true, true), null);
});
