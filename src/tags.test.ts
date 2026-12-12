import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canonicalTag, changeNoteTags, describeTagEdit, formatNoteTags, formatTagList, formatTaggedNotes, mergeTagCounts, noteUsesRename, planTagEdit, renameNoteTags, renameNoteTagsMany, spareNotePath, tagAliasNames, tagChangePreview, tagPageBody, tagPagePath, tagRenameMerges, tagRenameSteps, type TaggedNote, type TagQuery } from './tags';

test('a tag keeps its name and rejects a bare number', () => {
	assert.deepEqual(canonicalTag(' #Contact/Work '), { tag: 'Contact/Work' });
	assert.equal('error' in canonicalTag('123'), true);
	assert.equal('error' in canonicalTag('contact/'), true);
	assert.equal('error' in canonicalTag(''), true);
});

test('the same tag on one note counts once, and case shares a row', () => {
	const counts = mergeTagCounts([['#Person', 'person', '#contact'], ['#person']]);
	assert.deepEqual(formatTagList(counts, null), ['Tags:', '- contact (1 note)', '- Person (2 notes)'].join('\n'));
});

test('a prefix keeps that tag and its children', () => {
	const counts = mergeTagCounts([['contact'], ['contact/work'], ['person']]);
	assert.match(formatTagList(counts, 'contact'), /contact \(1 note\)/);
	assert.match(formatTagList(counts, 'contact'), /contact\/work \(1 note\)/);
	assert.doesNotMatch(formatTagList(counts, 'contact'), /person/);
	assert.equal(formatTagList(counts, 'missing'), 'No tags under missing.');
});

function query(partial: Partial<TagQuery>): TagQuery {
	return { tags: [], untagged: false, nested: true, exclude: null, match: 'any', ...partial };
}

const notes: TaggedNote[] = [
	{ path: 'People/Ada.md', tags: ['person', 'contact'], frontmatter: { tags: ['person', 'contact'], telephone: '555' } },
	{ path: 'People/Bea.md', tags: ['contact/work'], frontmatter: { tags: ['contact/work'] } },
	{ path: 'Inbox/Loose.md', tags: [], frontmatter: null },
];

test('a tag search returns the path and frontmatter, and a parent includes children', () => {
	const text = formatTaggedNotes(notes, query({ tags: ['contact'] }));
	assert.match(text, /People\/Ada\.md/);
	assert.match(text, /telephone: 555/);
	assert.match(text, /People\/Bea\.md/);
	assert.doesNotMatch(text, /Loose/);
});

test('an exact tag skips children, all requires every tag, and exclude drops a note', () => {
	assert.doesNotMatch(formatTaggedNotes(notes, query({ tags: ['contact'], nested: false })), /Bea/);
	assert.match(formatTaggedNotes(notes, query({ tags: ['person', 'contact'], match: 'all' })), /Ada/);
	assert.doesNotMatch(formatTaggedNotes(notes, query({ tags: ['person', 'contact'], match: 'all' })), /Bea/);
	assert.doesNotMatch(formatTaggedNotes(notes, query({ tags: ['contact'], exclude: 'person' })), /Ada/);
});

test('tags on one note name frontmatter and the body', () => {
	const text = formatNoteTags('People/Ada.md', [
		{ tag: '#contact', where: 'frontmatter' },
		{ tag: 'contact', where: 'frontmatter' },
		{ tag: 'person', where: 'body' },
	]);
	assert.match(text, /- contact \(frontmatter\)/);
	assert.match(text, /- person \(body\)/);
	assert.equal(text.match(/contact/g)?.length, 1);
	assert.equal(formatNoteTags('People/Ada.md', []), 'No tags on People/Ada.md.');
});

test('untagged notes are listed on their own', () => {
	assert.match(formatTaggedNotes(notes, query({ untagged: true })), /Inbox\/Loose\.md/);
	assert.doesNotMatch(formatTaggedNotes(notes, query({ untagged: true })), /Ada/);
});

test('adding a tag extends the frontmatter list and leaves the body', () => {
	const note = '---\ntags:\n  - person\ncreated: 2026-11-30\n---\n\n# Ada\n';
	const changed = changeNoteTags(note, { add: ['contact'], remove: [], nested: false });
	assert.ok(!('error' in changed));
	if ('error' in changed) return;
	assert.equal(changed.summary, 'Add contact.');
	assert.match(changed.text, / {2}- person\n {2}- contact/);
	assert.match(changed.text, /created: 2026-11-30/);
	assert.match(changed.text, /# Ada/);
});

test('a note without frontmatter gains a tags list', () => {
	const changed = changeNoteTags('# Ada\n', { add: ['#contact'], remove: [], nested: false });
	assert.ok(!('error' in changed));
	if ('error' in changed) return;
	assert.match(changed.text, /^---\ntags:\n {2}- contact\n---\n\n# Ada\n/);
});

test('removing a tag clears frontmatter and the body, and a child tag stays', () => {
	const note = '---\ntags: [contact, contact/work]\n---\n\nSee #contact and #contact/work.\n```\n#contact\n```\n';
	const changed = changeNoteTags(note, { add: [], remove: ['contact'], nested: false });
	assert.ok(!('error' in changed));
	if ('error' in changed) return;
	assert.equal(changed.summary, 'Remove contact.');
	assert.match(changed.text, /tags: \[contact\/work\]/);
	assert.match(changed.text, /See {2}and #contact\/work/);
	assert.match(changed.text, /```\n#contact\n```/);
});

test('a nested remove also clears child tags', () => {
	const changed = changeNoteTags('---\ntags:\n  - contact/work\n---\n\n#contact\n', { add: [], remove: ['contact'], nested: true });
	assert.ok(!('error' in changed));
	if ('error' in changed) return;
	assert.match(changed.summary, /contact\/work/);
	assert.match(changed.summary, /contact\./);
	assert.doesNotMatch(changed.text, /contact/);
});

test('an existing tag is not added twice', () => {
	const changed = changeNoteTags('---\ntags:\n  - Contact\n---\n', { add: ['contact'], remove: [], nested: false });
	assert.deepEqual(changed, { error: 'That note already has those tags.' });
});

test('renaming a tag updates frontmatter and the body, and children follow', () => {
	const note = '---\ntags:\n  - contact\n  - contact/work\n---\n\nSee #contact and `#contact` in code.\n';
	const changed = renameNoteTags(note, 'contact', 'people', true);
	assert.ok(!('error' in changed));
	if ('error' in changed) return;
	assert.equal(changed.summary, 'Rename contact, contact/work to people, people/work.');
	assert.match(changed.text, / {2}- people\n {2}- people\/work/);
	assert.match(changed.text, /See #people and `#contact` in code/);
	const exact = renameNoteTags(note, '#contact', 'people', false);
	assert.ok(!('error' in exact));
	if ('error' in exact) return;
	assert.match(exact.text, /contact\/work/);
	assert.doesNotMatch(exact.text, / {2}- contact\n/);
});

test('a case change is kept, and the same letters are refused', () => {
	const changed = renameNoteTags('---\ntags:\n  - Contact\n---\n\n#Contact\n', 'Contact', 'contact', true);
	assert.ok(!('error' in changed));
	if ('error' in changed) return;
	assert.match(changed.text, / {2}- contact\n/);
	assert.match(changed.text, /#contact\n/);
	assert.equal(changed.summary, 'Rename Contact to contact.');
	assert.deepEqual(renameNoteTags('#contact\n', 'contact', '#contact', true), { error: 'Those are the same tag.' });
});

test('an alias that is exactly the tag is renamed, and another alias stays', () => {
	const note = '---\naliases: ["#contact", "Ada"]\ntags:\n  - contact\n---\n\nSee #contact.\n';
	const changed = renameNoteTags(note, 'contact', 'people', true);
	assert.ok(!('error' in changed));
	if ('error' in changed) return;
	assert.match(changed.text, /aliases: \["#people", "Ada"\]/);
	assert.match(changed.text, / {2}- people/);
	assert.match(changed.text, /#people\./);
	const block = renameNoteTags('---\nAliases:\n  - "#contact/work"\n  - Ada\n---\n', 'contact', 'people', true);
	assert.ok(!('error' in block));
	if ('error' in block) return;
	assert.match(block.text, /"#people\/work"/);
	assert.match(block.text, /- Ada/);
	const exact = renameNoteTags('---\nalias: ["#contact", "#contact/work"]\n---\n\n#contact\n', '#contact', 'people', false);
	assert.ok(!('error' in exact));
	if ('error' in exact) return;
	assert.match(exact.text, /"#people"/);
	assert.match(exact.text, /"#contact\/work"/);
	assert.match(exact.text, /#people\n/);
});

test('several renames land in one note, in order', () => {
	const note = '---\ntags: [contact, status]\n---\n\n#contact and #status\n';
	const changed = renameNoteTagsMany(note, [
		{ from: 'contact', to: 'people', nested: true },
		{ from: 'people', to: 'folks', nested: true },
		{ from: 'status', to: 'state', nested: true },
	]);
	assert.ok(!('error' in changed));
	if ('error' in changed) return;
	assert.match(changed.text, /tags: \[folks, state\]/);
	assert.match(changed.text, /#folks and #state/);
	assert.doesNotMatch(changed.text, /contact|status|people/);
});

test('a rename merges only when two tags meet', () => {
	assert.deepEqual(tagRenameMerges([{ from: 'contact', to: 'people', nested: true }], ['contact', 'contact/work']), []);
	assert.deepEqual(tagRenameMerges([{ from: 'contact', to: 'people', nested: true }], ['contact', 'people']), ['people']);
	assert.deepEqual(tagRenameMerges([{ from: 'Contact', to: 'contact', nested: true }], ['Contact']), []);
	assert.deepEqual(tagRenameMerges([
		{ from: 'contact', to: 'people', nested: true },
		{ from: 'people', to: 'folks', nested: true },
	], ['contact']), []);
	assert.deepEqual(tagRenameMerges([
		{ from: 'contact', to: 'people', nested: true },
		{ from: 'status', to: 'people', nested: true },
	], ['contact', 'status']), ['people']);
	assert.deepEqual(tagRenameMerges([{ from: 'contact', to: 'people', nested: true }], ['contact', 'people/work', 'contact/work']), ['people/work']);
	assert.deepEqual(tagRenameMerges([
		{ from: 'contact', to: 'people', nested: true },
		{ from: 'status', to: 'state', nested: true },
	], ['people', 'status']), []);
});

test('rename steps reject a duplicate and accept a list', () => {
	const one = tagRenameSteps({ from: 'contact', to: 'people' });
	assert.ok(!('error' in one));
	if ('error' in one) return;
	assert.deepEqual(one.steps[0], { from: 'contact', to: 'people', nested: true });
	assert.equal('error' in tagRenameSteps({ from: 'contact', to: 'people', changes: [{ from: 'a', to: 'b' }] }), true);
	assert.equal('error' in tagRenameSteps({ changes: [{ from: 'contact', to: 'person' }, { from: '#Contact', to: 'human' }] }), true);
	const steps = tagRenameSteps({ nested: false, changes: [{ from: 'contact', to: 'people' }, { from: 'status', to: 'state', nested: true }] });
	assert.ok(!('error' in steps));
	if ('error' in steps) return;
	assert.deepEqual(steps.steps, [
		{ from: 'contact', to: 'people', nested: false },
		{ from: 'status', to: 'state', nested: true },
	]);
	assert.equal(noteUsesRename(['#contact/work'], steps.steps), false);
	assert.equal(noteUsesRename(['status/open'], steps.steps), true);
});

test('a tag page uses the tag as an alias, and a taken name gets the next path', () => {
	assert.equal(tagPagePath('Tags', 'contact/work'), 'Tags/contact work.md');
	assert.equal(tagPagePath('', 'contact'), 'contact.md');
	assert.match(tagPageBody('contact/work'), /aliases: \["#contact\/work"\]/);
	const taken = new Set(['contact.md', 'contact 1.md']);
	assert.equal(spareNotePath('contact.md', (path) => taken.has(path)), 'contact 2.md');
	assert.deepEqual(tagAliasNames(['#contact', 'Ada'], '#contact/work'), ['contact', 'contact/work']);
	assert.deepEqual(tagAliasNames('Ada'), []);
});

test('tags can target one path or every note in a folder', () => {
	const one = planTagEdit({ path: 'People/Ada.md', add: ['contact'] });
	assert.ok(!('error' in one));
	if ('error' in one) return;
	assert.deepEqual(one.target, { kind: 'paths', paths: ['People/Ada.md'] });
	const folder = planTagEdit({ folder: 'People', add: ['#contact'] });
	assert.ok(!('error' in folder));
	if ('error' in folder) return;
	assert.equal(folder.target.kind, 'query');
	if (folder.target.kind !== 'query') return;
	assert.equal(folder.target.query.all, true);
	assert.equal(folder.target.folder, 'People');
	assert.equal(describeTagEdit({ add: ['#contact'], remove: ['person'], nested: true }), 'Add contact. Remove person and child tags.');
	assert.equal('error' in planTagEdit({ path: 'Ada.md', tag: 'person', add: ['contact'] }), true);
	assert.deepEqual(planTagEdit({ add: ['contact'] }), { error: 'Pass a path.' });
});

test('the preview shows the inserted lines', () => {
	const before = '---\ntags:\n  - person\n---\n';
	const after = '---\ntags:\n  - person\n  - contact\n---\n';
	assert.match(tagChangePreview(before, after), /\+ {3}- contact/);
	assert.doesNotMatch(tagChangePreview(before, after), /person/);
});

test('a long tag list says how many were left out', () => {
	const counts = mergeTagCounts([['b', 'a', 'c']]);
	assert.match(formatTagList(counts, null, 2), /1 more tags are not listed/);
});
