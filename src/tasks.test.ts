import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatTasks, setTaskLine, taskRows, uniqueLineEdit } from './tasks';

test('tasks list open and done lines', () => {
	const lines = ['# Today', '- [ ] buy milk', '  - [x] call Ada', '1. [ ] read', '> - [ ] quote'];
	const rows = taskRows(lines, [
		{ line: 1, mark: ' ' },
		{ line: 2, mark: 'x' },
		{ line: 3, mark: ' ' },
		{ line: 4, mark: ' ' },
	]);
	const text = formatTasks(rows);
	assert.match(text, /- open 2: buy milk/);
	assert.match(text, /- done 3: call Ada/);
	assert.match(text, /- open 4: read/);
	assert.match(text, /- open 5: quote/);
	assert.equal(formatTasks([]), 'This note has no tasks.');
});

test('a long task list is capped', () => {
	const rows = Array.from({ length: 41 }, (_, index) => ({ line: index + 1, done: false, text: `task ${index}` }));
	const text = formatTasks(rows);
	assert.match(text, /- open 40: task 39/);
	assert.doesNotMatch(text, /task 40/);
	assert.match(text, /1 more tasks are not listed\./);
});

test('marking a task changes only the checkbox', () => {
	assert.deepEqual(setTaskLine('- [ ] buy milk', true), { text: '- [x] buy milk' });
	assert.deepEqual(setTaskLine('  - [x] call Ada', false), { text: '  - [ ] call Ada' });
	assert.deepEqual(setTaskLine('- [x] done', true), { error: 'That task is already done.' });
	assert.deepEqual(setTaskLine('- [ ] open', false), { error: 'That task is already open.' });
	assert.deepEqual(setTaskLine('not a task', true), { error: 'That line is not a task.' });
});

test('a repeated task line is matched with its neighbor', () => {
	const note = '- [ ] buy\n\n- [ ] buy\n';
	const edit = uniqueLineEdit(note, 3, '- [x] buy');
	assert.deepEqual(edit, { oldString: '\n- [ ] buy', newString: '\n- [x] buy' });
	assert.equal(note.split(edit && 'oldString' in edit ? edit.oldString : '').length, 2);
});
