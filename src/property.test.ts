import assert from 'node:assert/strict';
import { test } from 'node:test';
import { propertyEdits, renameNoteProperty, replaceNotePropertyValue, setNoteProperties, setNoteProperty, type PropertyEdit } from './property';

function edit(partial: Partial<PropertyEdit> & { name: string }): PropertyEdit {
	return { clear: false, value: null, add: [], remove: [], kind: 'text', ...partial };
}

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

test('a list gains and loses items, and a scalar becomes a list', () => {
	const added = setNoteProperties(note, [edit({ name: 'aliases', add: ['Bea'] })]);
	assert.ok(!('error' in added));
	if ('error' in added) return;
	assert.equal(added.summary, 'Add Bea to aliases.');
	assert.match(added.text, /aliases:\n {2}- Ada\n {2}- Bea/);
	assert.match(added.text, /status: open/);
	assert.match(added.text, /# Title\nbody$/);
	const scalar = setNoteProperties(note, [edit({ name: 'status', add: ['done'] })]);
	assert.ok(!('error' in scalar));
	if ('error' in scalar) return;
	assert.match(scalar.text, /status:\n {2}- open\n {2}- done/);
	const removed = setNoteProperties(note, [edit({ name: 'aliases', remove: ['ada'] })]);
	assert.ok(!('error' in removed));
	if ('error' in removed) return;
	assert.match(removed.text, /aliases: \[\]/);
	assert.deepEqual(setNoteProperties(note, [edit({ name: 'aliases', add: ['Ada'] })]), { error: 'aliases already has those items.' });
	const flow = setNoteProperties('---\naliases: ["Ada", "Bea"]\n---\nbody', [edit({ name: 'aliases', add: ['Cara'] })]);
	assert.ok(!('error' in flow));
	if ('error' in flow) return;
	assert.match(flow.text, /aliases:\n {2}- Ada\n {2}- Bea\n {2}- Cara/);
	assert.deepEqual(setNoteProperties('---\naddress:\n  city: Town\n---\n', [edit({ name: 'address', add: ['Town'] })]), { error: 'That property is not a list.' });
});

test('a number, a checkbox, and a date are written as that kind of value', () => {
	const number = setNoteProperties(note, [edit({ name: 'count', value: '2', kind: 'number' })]);
	assert.ok(!('error' in number));
	if ('error' in number) return;
	assert.match(number.text, /count: 2\n/);
	assert.doesNotMatch(number.text, /count: "2"/);
	const quoted = setNoteProperties(note, [edit({ name: 'count', value: '2' })]);
	assert.ok(!('error' in quoted));
	if ('error' in quoted) return;
	assert.match(quoted.text, /count: "2"/);
	const box = setNoteProperties(note, [edit({ name: 'done', value: 'TRUE', kind: 'checkbox' })]);
	assert.ok(!('error' in box));
	if ('error' in box) return;
	assert.match(box.text, /done: true\n/);
	assert.deepEqual(setNoteProperties(note, [edit({ name: 'done', value: 'yes', kind: 'checkbox' })]), { error: 'A checkbox is true or false.' });
	const date = setNoteProperties(note, [edit({ name: 'due', value: '2026-12-06', kind: 'date' })]);
	assert.ok(!('error' in date));
	if ('error' in date) return;
	assert.match(date.text, /due: 2026-12-06\n/);
	assert.deepEqual(setNoteProperties(note, [edit({ name: 'due', value: '2026-02-31', kind: 'date' })]), { error: 'A date is YYYY-MM-DD.' });
	assert.deepEqual(setNoteProperties(note, [edit({ name: 'count', value: 'two', kind: 'number' })]), { error: 'Pass a number.' });
});

test('several properties share one change, and a name is used once', () => {
	const changed = setNoteProperties(note, [
		edit({ name: 'status', value: 'done' }),
		edit({ name: 'count', value: '2', kind: 'number' }),
	]);
	assert.ok(!('error' in changed));
	if ('error' in changed) return;
	assert.equal(changed.summary, 'Set status from open to done. Set count to 2.');
	assert.match(changed.text, /status: done/);
	assert.match(changed.text, /count: 2/);
	assert.match(changed.text, /aliases:\n {2}- Ada/);
	assert.deepEqual(setNoteProperties(note, [edit({ name: 'status', value: 'done' }), edit({ name: 'Status', value: 'open' })]), { error: 'Name Status once.' });
	assert.deepEqual(setNoteProperties(note, [edit({ name: 'tags', value: 'person' })]), { error: 'Change tags with set_tags.' });
	const parsed = propertyEdits({ changes: [{ name: 'status', value: 'done' }, { name: 'count', value: '2', kind: 'number' }] });
	assert.ok(!('error' in parsed));
	assert.deepEqual(propertyEdits({ name: 'status', changes: [{ name: 'count', value: '2' }] }), { error: 'Pass one property, or pass changes.' });
	assert.deepEqual(propertyEdits({ name: 'status', value: 'done', add: ['later'] }), { edits: [edit({ name: 'status', value: 'done', add: ['later'] })] });
});

test('renaming a property keeps its value and refuses a name that is already there', () => {
	const changed = renameNoteProperty(note, 'status', 'state');
	assert.ok(!('error' in changed));
	if ('error' in changed) return;
	assert.equal(changed.summary, 'Rename status to state.');
	assert.match(changed.text, /state: open/);
	assert.doesNotMatch(changed.text, /status/);
	assert.match(changed.text, /aliases:\n {2}- Ada/);
	assert.match(changed.text, /# Title\nbody$/);
	const cased = renameNoteProperty(note, 'status', 'Status');
	assert.ok(!('error' in cased));
	if ('error' in cased) return;
	assert.match(cased.text, /Status: open/);
	assert.deepEqual(renameNoteProperty(note, 'status', 'status'), { error: 'Those are the same property.' });
	assert.deepEqual(renameNoteProperty(note, 'status', 'aliases'), { error: 'aliases is already set.' });
	assert.deepEqual(renameNoteProperty(note, 'tags', 'labels'), { error: 'Change tags with rename_tag.' });
	assert.deepEqual(renameNoteProperty(note, 'missing', 'state'), { error: 'That note has no missing.' });
});

test('replacing a value keeps the other keys, and a list changes one item', () => {
	const changed = replaceNotePropertyValue(note, 'status', 'OPEN', 'done');
	assert.ok(!('error' in changed));
	if ('error' in changed) return;
	assert.equal(changed.summary, 'Change status from OPEN to done.');
	assert.match(changed.text, /status: done\n/);
	assert.match(changed.text, /aliases:\n {2}- Ada/);
	assert.match(changed.text, /# Title\nbody$/);
	const list = replaceNotePropertyValue(note, 'aliases', 'ada', 'Anne');
	assert.ok(!('error' in list));
	if ('error' in list) return;
	assert.match(list.text, /aliases:\n {2}- Anne/);
	assert.doesNotMatch(list.text, /Ada/);
	const quoted = replaceNotePropertyValue(note, 'status', 'open', 'to: do');
	assert.ok(!('error' in quoted));
	if ('error' in quoted) return;
	assert.match(quoted.text, /status: "to: do"/);
	assert.deepEqual(replaceNotePropertyValue(note, 'status', 'open', 'open'), { error: 'Those are the same value.' });
	assert.deepEqual(replaceNotePropertyValue(note, 'status', 'gone', 'done'), { error: "That note's status is not gone." });
	assert.deepEqual(replaceNotePropertyValue(note, 'tags', 'person', 'contact'), { error: 'Change tags with set_tags.' });
	assert.deepEqual(replaceNotePropertyValue('---\naddress:\n  city: Town\n---\n', 'address', 'Town', 'City'), { error: "That note's address is not Town." });
});
