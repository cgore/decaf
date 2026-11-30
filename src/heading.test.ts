import assert from 'node:assert/strict';
import { test } from 'node:test';
import { movedHeadingLink, relativeNotePath, rewriteHeadingLinks, rewriteMovedHeading } from './heading';
import { moveHeadingSection, replaceHeading } from './note-text';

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

test('moving a heading leaves a link and retargets the old one', () => {
	assert.equal(relativeNotePath('People/Ada.md', 'People/Plan.md'), 'Plan.md');
	assert.equal(relativeNotePath('People/Ada.md', 'Notes/Plan.md'), '../Notes/Plan.md');
	assert.equal(movedHeadingLink('People/Ada.md', 'People/Plan.md', 'Plan', { markdown: false, format: 'shortest' }), '[[Plan#Plan]]');
	assert.equal(movedHeadingLink('People/Ada.md', 'Notes/Plan.md', 'Plan', { markdown: true, format: 'relative' }), '[Plan](../Notes/Plan.md#Plan)');
	const moved = moveHeadingSection('Intro\n\n## Plan\n\nBody\n\n## Later\n', 'Plan', '[[Plan#Plan]]');
	assert.deepEqual(moved, { text: 'Intro\n\n[[Plan#Plan]]\n## Later\n', section: '## Plan\n\nBody\n' });
	const links = rewriteMovedHeading('See [[People/Ada#Plan|Ada]] and [[Other#Plan]].', 'Plan', (link) => link === 'People/Ada', 'Notes/Plan#Plan', '../Notes/Plan.md#Plan');
	assert.equal(links, 'See [[Notes/Plan#Plan|Ada]] and [[Other#Plan]].');
});
