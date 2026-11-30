import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setNoteProperty } from './property';

const note = ['---', 'status: open', 'aliases:', '  - Ada', '---', '# Title', 'body'].join('\n');

test('setting a property leaves the body and the other keys', () => {
	const changed = setNoteProperty(note, 'status', 'done');
	assert.ok(!('error' in changed));
	if ('error' in changed) return;
	assert.equal(changed.summary, 'Set status from open to done.');
	assert.match(changed.text, /status: done/);
	assert.match(changed.text, /aliases:\n {2}- Ada/);
	assert.match(changed.text, /# Title\nbody$/);
});

test('a new property is added and a missing note gains frontmatter', () => {
	const added = setNoteProperty(note, 'owner', 'Ada');
	assert.ok(!('error' in added));
	if ('error' in added) return;
	assert.match(added.text, /owner: Ada/);
	assert.match(added.text, /status: open/);
	const fresh = setNoteProperty('# Title\nbody', 'status', 'open');
	assert.ok(!('error' in fresh));
	if ('error' in fresh) return;
	assert.match(fresh.text, /^---\nstatus: open\n---\n\n# Title\nbody$/);
});

test('clearing a property removes that key and leaves the body', () => {
	const cleared = setNoteProperty(note, 'status', null);
	assert.ok(!('error' in cleared));
	if ('error' in cleared) return;
	assert.equal(cleared.summary, 'Clear status. It was open.');
	assert.doesNotMatch(cleared.text, /status/);
	assert.match(cleared.text, /# Title\nbody$/);
	assert.deepEqual(setNoteProperty(note, 'missing', null), { error: 'That note has no missing.' });
});

test('tags stay on the tag tools, and a value that needs quotes is quoted', () => {
	assert.deepEqual(setNoteProperty(note, 'tags', 'person'), { error: 'Change tags with set_tags.' });
	const changed = setNoteProperty(note, 'status', 'to: do');
	assert.ok(!('error' in changed));
	if ('error' in changed) return;
	assert.match(changed.text, /status: "to: do"/);
});
