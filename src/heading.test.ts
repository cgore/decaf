import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rewriteHeadingLinks } from './heading';
import { replaceHeading } from './note-text';

test('renaming a heading keeps the level and the body', () => {
	const changed = replaceHeading('## Plan\n\nBody\n### Later\n', 'Plan', 'Next');
	assert.deepEqual(changed, { text: '## Next\n\nBody\n### Later\n' });
	assert.deepEqual(replaceHeading('## Plan\n## Plan\n', 'plan', 'Next'), { error: 'That heading appears more than once.' });
	assert.deepEqual(replaceHeading('## Plan\n', 'Missing', 'Next'), { error: 'No heading "Missing".' });
	assert.deepEqual(replaceHeading('## Plan\n', 'Plan', 'Plan'), { error: 'Those are the same heading.' });
});

test('links to that heading are renamed and a code span stays', () => {
	const note = 'See [[#Plan]] and [[People/Ada#Plan|Ada]] and [[Other#Plan]] and `[[#Plan]]`.\n```\n[[#Plan]]\n```\n[Plan](People/Ada.md#Plan)\n[[#^block]]\n';
	const pointsAt = (link: string) => link === '' || link === 'People/Ada' || link === 'People/Ada.md';
	const text = rewriteHeadingLinks(note, 'Plan', 'Next', pointsAt);
	assert.match(text, /\[\[#Next\]\]/);
	assert.match(text, /\[\[People\/Ada#Next\|Ada\]\]/);
	assert.match(text, /\[\[Other#Plan\]\]/);
	assert.match(text, /`\[\[#Plan\]\]`/);
	assert.match(text, /```\n\[\[#Plan\]\]\n```/);
	assert.match(text, /\[Plan\]\(People\/Ada\.md#Next\)/);
	assert.match(text, /\[\[#\^block\]\]/);
});
