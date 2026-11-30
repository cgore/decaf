import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatCanvas } from './canvas';

test('a canvas lists node text, file paths, and edges', () => {
	const text = formatCanvas(JSON.stringify({
		nodes: [
			{ id: 'a', type: 'text', text: 'Hello\nthere' },
			{ id: 'b', type: 'file', file: 'People/Ada.md', subpath: '#Plan' },
			{ id: 'c', type: 'group', label: 'People' },
		],
		edges: [{ fromNode: 'a', toNode: 'b', label: 'see' }],
	}));
	assert.match(text, /- Hello there/);
	assert.match(text, /- People\/Ada\.md#Plan/);
	assert.match(text, /- People$/m);
	assert.match(text, /Hello there -> People\/Ada\.md#Plan \(see\)/);
	assert.equal(formatCanvas('{}'), 'This canvas has no nodes.');
	assert.equal(formatCanvas('{'), 'That canvas could not be read.');
});
