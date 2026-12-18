import assert from 'node:assert/strict';
import path from 'path';
import { test } from 'node:test';
import { appendNoteText, applyHunks, baseCreatePath, cleanNotePath, configFolderName, createPreview, editPreview, formatHeadings, formatRead, HUNK_LIMIT, incomingLinkCount, insertAtLine, lineExcerpt, locateOnce, movePath, noteCreatePath, offsetToPosition, passagesChanged, pdfSavePath, planHunks, readHunkList, replacementEdits, resolveInside, sectionUnderHeading, settleHunks, soleIndex, tabPlace, type TextEdit } from './note-text';

const note = [
	'# Title',
	'intro',
	'## Plan',
	'- one',
	'### Detail',
	'more',
	'## Next',
	'done',
].join('\n');

test('headings list the level and the text', () => {
	const text = formatHeadings([
		{ level: 1, heading: 'Title' },
		{ level: 2, heading: 'Plan' },
	]);
	assert.equal(text, '- # Title\n- ## Plan');
	assert.equal(formatHeadings([]), 'This note has no headings.');
});

test('a long heading list is capped', () => {
	const rows = Array.from({ length: 41 }, (_, index) => ({ level: 2, heading: `Section ${index}` }));
	const text = formatHeadings(rows);
	assert.match(text, /- ## Section 39/);
	assert.doesNotMatch(text, /Section 40/);
	assert.match(text, /1 more headings are not listed\./);
});

test('a heading section runs until the next heading of the same level', () => {
	const section = sectionUnderHeading(note, 'Plan');
	assert.ok(section);
	assert.equal(section.matches, 1);
	assert.match(section.text, /^## Plan\n- one\n### Detail\nmore$/);
	assert.equal(sectionUnderHeading(note, '## Plan')?.text, section.text);
	assert.equal(sectionUnderHeading(note, 'Missing'), null);
	assert.equal(sectionUnderHeading(note, 'Plan', false)?.text, '## Plan\n- one');
	const alone = formatRead(note, 'Plan', false, 100000, false);
	assert.match(alone, /Child sections are left out/);
	assert.match(alone, /## Plan\n- one/);
	assert.equal(alone.includes('### Detail'), false);
});

test('text can be inserted before one line, and a repeated line keeps its neighbors', () => {
	const placed = insertAtLine('one\ntwo\nthree', 2, 'between');
	assert.ok(!('error' in placed));
	if ('error' in placed) return;
	assert.equal(placed.oldString, 'two');
	assert.equal(placed.newString, 'between\ntwo');
	const repeated = insertAtLine('same\nsame\nend', 2, 'here');
	assert.ok(!('error' in repeated));
	if ('error' in repeated) return;
	assert.equal(repeated.oldString, 'same\nsame');
	assert.equal(repeated.newString, 'same\nhere\nsame');
	const tail = insertAtLine('one\ntwo', 3, 'three');
	assert.ok(!('error' in tail));
	if ('error' in tail) return;
	assert.equal(tail.newString, 'two\nthree');
	assert.equal('error' in insertAtLine('one', 4, 'x'), true);
	assert.equal('error' in insertAtLine('', 1, 'x'), true);
	assert.equal('error' in insertAtLine('one', 1, '  '), true);
});

test('append adds text at the end or under one heading', () => {
	const end = appendNoteText('# Title\n\nbody', '- later', null);
	assert.ok(!('error' in end));
	if ('error' in end) return;
	assert.equal(end.where, 'the end of the note');
	assert.equal(end.text, '# Title\n\nbody\n\n- later\n');
	const under = appendNoteText(note, '- two', 'Plan');
	assert.ok(!('error' in under));
	if ('error' in under) return;
	assert.equal(under.where, 'under Plan');
	assert.match(under.text, /### Detail\nmore\n\n- two\n## Next/);
	assert.deepEqual(appendNoteText(note, '  ', 'Plan'), { error: 'Pass the text to append.' });
	assert.equal('error' in appendNoteText(note, 'x', 'Missing'), true);
	assert.deepEqual(appendNoteText('# A\n\n# A\n', 'x', 'A'), { error: 'That heading appears more than once.' });
});

test('a repeated heading reports how many matches and returns the first', () => {
	const text = formatRead('# A\none\n# A\ntwo', '# A', false);
	assert.match(text, /appears 2 times/);
	assert.match(text, /# A\none/);
	assert.equal(text.includes('two'), false);
});

test('a long note without a heading is cut and a hinted heading is preferred', () => {
	const long = `# Keep\n${'x'.repeat(50)}\n# Other\ny`;
	const cut = formatRead(long, null, false, 20);
	assert.match(cut, /\[truncated\]/);
	assert.match(cut, /The note was truncated/);
	assert.match(cut, /Headings:\n- # Keep/);
	const hinted = formatRead(long, '# Other', true, 20);
	assert.match(hinted, /section under "# Other"/);
	assert.match(hinted, /# Other\ny/);
});

test('a passage is located once, including a Windows line ending', () => {
	assert.deepEqual(locateOnce('alpha beta', 'beta'), { start: 6, end: 10 });
	assert.equal(locateOnce('alpha beta', 'missing'), null);
	assert.equal(locateOnce('beta and beta', 'beta'), null);
	const located = locateOnce('a\r\nhello\r\nb', 'a\nhello');
	assert.deepEqual(located, { start: 0, end: 8 });
});

test('an exact replacement must match once', () => {
	assert.deepEqual(soleIndex('alpha beta', 'beta'), { index: 6 });
	assert.deepEqual(soleIndex('alpha beta', ''), { error: 'empty' });
	assert.deepEqual(soleIndex('alpha beta', 'gamma'), { error: 'missing' });
	assert.deepEqual(soleIndex('beta beta', 'beta'), { error: 'ambiguous' });
});

test('offsets count lines', () => {
	assert.deepEqual(offsetToPosition('ab\ncd', 0), { line: 0, ch: 0 });
	assert.deepEqual(offsetToPosition('ab\ncd', 3), { line: 1, ch: 0 });
	assert.deepEqual(offsetToPosition('ab\ncd', 5), { line: 1, ch: 2 });
});

test('a search hit quotes the matching line', () => {
	const text = 'first\nsee the list here\nlast';
	const excerpt = lineExcerpt(text, text.indexOf('list'));
	assert.equal(excerpt.line, 2);
	assert.equal(excerpt.text, 'see the list here');
});

test('a wikilink keeps the path and drops the alias and heading', () => {
	assert.equal(cleanNotePath('[[Notes/Foo|the note]]'), 'Notes/Foo');
	assert.equal(cleanNotePath('[[Notes/Foo#Plan]]'), 'Notes/Foo');
	assert.equal(cleanNotePath('Notes\\Foo.md'), 'Notes/Foo.md');
});

test('a path cannot climb out of its root', () => {
	const root = path.resolve('/work/repo');
	assert.equal(resolveInside(root, 'src/a.ts'), path.join(root, 'src', 'a.ts'));
	assert.equal(resolveInside(root, '../secret'), null);
	assert.equal(resolveInside(root, root), null);
	const outside = path.resolve('/other/file');
	assert.equal(resolveInside(root, outside), null);
});

test('several passages in one edit stay apart and apply together', () => {
	const text = 'alpha beta gamma';
	const hunks = [
		{ oldString: 'alpha', newString: 'ALPHA beta' },
		{ oldString: 'beta', newString: 'BETA' },
		{ oldString: 'gamma', newString: 'GAMMA' },
	];
	const planned = planHunks(text, hunks, 'A.md');
	assert.equal('hunks' in planned, true);
	assert.equal(applyHunks(text, hunks), 'ALPHA beta BETA GAMMA');
	assert.equal(applyHunks('a\r\nb\r\n', [
		{ oldString: 'a', newString: 'A' },
		{ oldString: 'b', newString: 'B' },
	]), 'A\r\nB\r\n');
	assert.equal(applyHunks('abcd', [
		{ oldString: 'ab', newString: 'AB' },
		{ oldString: 'cd', newString: 'CD' },
	]), 'ABCD');
	assert.equal(applyHunks('a b c', [
		{ oldString: 'a ', newString: '' },
		{ oldString: ' c', newString: '' },
	]), 'b');
});

test('overlapping or repeated passages are refused before anything is applied', () => {
	const overlap = planHunks('hello world', [
		{ oldString: 'hello world', newString: 'x' },
		{ oldString: 'world', newString: 'y' },
	], 'A.md');
	assert.equal('error' in overlap ? overlap.error : '', 'Passage 1 and passage 2 overlap. Give each one its own surrounding text.');
	const missing = planHunks('alpha', [
		{ oldString: 'alpha', newString: 'A' },
		{ oldString: 'beta', newString: 'B' },
	], 'A.md');
	assert.equal('error' in missing ? missing.error : '', 'Passage 2 is not in A.md. Read the note and pass the exact text.');
	const repeated = planHunks('keep beta and beta', [
		{ oldString: 'keep', newString: 'KEEP' },
		{ oldString: 'beta', newString: 'B' },
	], 'A.md');
	assert.equal('error' in repeated ? repeated.error : '', 'Passage 2 appears more than once in A.md. Include more surrounding text so it matches once.');
	const same = planHunks('alpha', [{ oldString: 'beta', newString: 'B' }], 'A.md');
	assert.equal('error' in same ? same.error : '', 'That passage is not in A.md. Read the note and pass the exact text.');
	const empty = planHunks('alpha', [{ oldString: '', newString: 'B' }], 'A.md');
	assert.equal('error' in empty ? empty.error : '', 'old_string is empty. Include the passage to replace.');
	const unchanged = planHunks('alpha', [{ oldString: 'alpha', newString: 'alpha' }], 'A.md');
	assert.equal('error' in unchanged ? unchanged.error : '', 'old_string and new_string are the same.');
	assert.throws(() => applyHunks('alpha', [{ oldString: 'beta', newString: 'B' }]), new Error(passagesChanged(1)));
	assert.throws(() => applyHunks('hello world', [
		{ oldString: 'hello world', newString: 'goodbye' },
		{ oldString: 'world', newString: 'earth' },
	]), new Error(passagesChanged(2)));
});

test('a later passage can use text an earlier passage just wrote', () => {
	assert.equal(applyHunks('foo baz', [
		{ oldString: 'foo', newString: 'bar' },
		{ oldString: 'bar baz', newString: 'bar qux' },
	]), 'bar qux');
	assert.equal(applyHunks('hello world', [
		{ oldString: 'hello world', newString: 'hi world' },
		{ oldString: 'world', newString: 'earth' },
	]), 'hi earth');
	assert.equal(applyHunks('hello world', [
		{ oldString: 'world', newString: 'earth' },
		{ oldString: 'hello world', newString: 'hello earth' },
	]), 'hello earth');
});

test('a passage that only moved is applied onto the note', () => {
	const original = '---\ntitle: Old\n---\n\nalpha\n';
	const renamed = '---\ntitle: New\n---\n\nalpha\n';
	const edited = '---\ntitle: Old\n---\n\nbeta\n';
	assert.equal(applyHunks(edited, [{ oldString: original, newString: renamed }]), '---\ntitle: New\n---\n\nbeta\n');
	assert.equal(applyHunks('alpha \nbeta\n', [{ oldString: 'alpha\nbeta', newString: 'ALPHA\nBETA' }]), 'ALPHA\nBETA\n');
});

test('an added line still lands when another line changed', () => {
	const before = 'alpha\nbeta\n';
	const after = 'alpha\nbeta\ngamma\n';
	assert.equal(applyHunks('ALPHA\nbeta\n', [{ oldString: before, newString: after }]), 'ALPHA\nbeta\ngamma\n');
	assert.equal(applyHunks('see beta.', [
		{ oldString: 'see beta.', newString: 'see beta. remember beta.' },
		{ oldString: 'remember beta', newString: 'remember BETA' },
	]), 'see beta. remember BETA.');
	assert.equal(applyHunks('see beta. remember beta.', [
		{ oldString: 'see beta.', newString: 'see beta. remember beta.' },
		{ oldString: 'remember beta', newString: 'remember BETA' },
	]), 'see beta. remember beta. remember BETA.');
});

test('a passage copied by an earlier edit is not the one that changes', () => {
	const inserted = 'see beta. remember beta.';
	const text = `${inserted} remember beta.`;
	assert.equal(
		applyHunks(text, [{ oldString: 'remember beta', newString: 'remember BETA' }], [inserted]),
		`${inserted} remember BETA.`,
	);
	const settled = settleHunks('beta and beta', [{ oldString: 'beta', newString: 'B' }]);
	assert.equal('error' in settled ? settled.error : '', 'That passage appears more than once in the note. Include more surrounding text so it matches once.');
});

function applyRanges(text: string, ranges: readonly TextEdit[]): string {
	let next = text;
	for (const range of [...ranges].sort((left, right) => right.start - left.start)) {
		next = next.slice(0, range.start) + range.text + next.slice(range.end);
	}
	return next;
}

test('editor ranges keep the rest of the note', () => {
	const before = 'alpha\nbeta\ngamma\n';
	const after = 'alpha\nBETA\ngamma\n';
	const ranges = replacementEdits(before, after);
	assert.equal(applyRanges(before, ranges), after);
	assert.equal(ranges.length, 1);
	assert.ok((ranges[0]?.start ?? 0) > 0);
	assert.ok((ranges[0]?.end ?? before.length) < before.length);
	assert.equal(applyRanges('a\nb\nc\n', replacementEdits('a\nb\nc\n', 'a\nB\nc\nEXTRA\n')), 'a\nB\nc\nEXTRA\n');
	assert.equal(applyRanges('a\nb\nc\n', replacementEdits('a\nb\nc\n', 'a\nc\n')), 'a\nc\n');
	assert.equal(applyRanges('a\r\nb\r\nc\r\n', replacementEdits('a\r\nb\r\nc\r\n', 'a\r\nB\r\nc\r\n')), 'a\r\nB\r\nc\r\n');
});

test('a hunk list is a list of passages', () => {
	assert.equal(readHunkList(undefined), null);
	assert.deepEqual(readHunkList([{ old_string: 'a\r\nb', new_string: 'c' }]), [{ oldString: 'a\nb', newString: 'c' }]);
	const broken = readHunkList([{ old_string: 'a' }]);
	assert.equal(broken && 'error' in broken ? broken.error : '', 'Each hunk needs old_string and new_string.');
	const notList = readHunkList('no');
	assert.equal(notList && 'error' in notList ? notList.error : '', 'hunks must be a list of passages.');
	const empty = readHunkList([]);
	assert.equal(empty && 'error' in empty ? empty.error : '', 'Pass at least one passage in hunks.');
	const blank = readHunkList([null]);
	assert.equal(blank && 'error' in blank ? blank.error : '', 'Each hunk needs old_string and new_string.');
	const nested = readHunkList([['old_string', 'new_string']]);
	assert.equal(nested && 'error' in nested ? nested.error : '', 'Each hunk needs old_string and new_string.');
	const numbers = readHunkList([{ old_string: 1, new_string: 'c' }]);
	assert.equal(numbers && 'error' in numbers ? numbers.error : '', 'Each hunk needs old_string and new_string.');
	const tooMany = readHunkList(Array.from({ length: HUNK_LIMIT + 1 }, () => ({ old_string: 'a', new_string: 'b' })));
	assert.equal(tooMany && 'error' in tooMany ? tooMany.error : '', `An edit can hold ${HUNK_LIMIT} passages.`);
});

test('an edit preview clips a long passage and names a deletion', () => {
	const preview = editPreview({ path: 'A.md', oldString: 'a'.repeat(20), newString: '' }, 10);
	assert.match(preview.before, /…/);
	assert.equal(preview.after, '');
});

test('the configuration folder name follows the vault, including a rename', () => {
	assert.equal(configFolderName('.obsidian'), '.obsidian');
	assert.equal(configFolderName('vault-config'), 'vault-config');
	assert.equal(configFolderName('.obsidian\\'), '.obsidian');
	assert.equal(configFolderName('C:/Vault/.obsidian'), '.obsidian');
	assert.equal(configFolderName(''), '');
	assert.equal(configFolderName('.'), '');
	assert.equal(configFolderName('..'), '');
	assert.equal(configFolderName('foo/..'), '');
});

test('a move stays inside the vault and counts notes that link to the file', () => {
	assert.deepEqual(movePath('Notes/Ada', 'md', '.obsidian'), { path: 'Notes/Ada.md' });
	assert.deepEqual(movePath('Notes/Ada.md', 'md', '.obsidian'), { path: 'Notes/Ada.md' });
	assert.deepEqual(movePath('Attachments/photo.png', 'png', '.obsidian'), { path: 'Attachments/photo.png' });
	assert.equal('error' in movePath('../Ada.md', 'md', '.obsidian'), true);
	assert.equal('error' in movePath('.obsidian/Ada.md', 'md', '.obsidian'), true);
	assert.deepEqual(movePath('.obsidian/Ada.md', 'md', 'vault-config'), { path: '.obsidian/Ada.md' });
	const count = incomingLinkCount('People/Ada.md', [
		{ source: 'People/Bea.md', destination: 'People/Ada.md' },
		{ source: 'People/Bea.md', destination: 'People/Ada.md' },
		{ source: 'People/Ada.md', destination: 'People/Ada.md' },
		{ source: 'Inbox/Other.md', destination: 'People/Cara.md' },
	], '.obsidian');
	assert.equal(count, 1);
	assert.equal(incomingLinkCount('People/Ada.md', [], '.obsidian'), 0);
});

test('a new note stays inside the vault and opens left, right, or in a tab', () => {
	assert.equal(created('[[Education/Continuum|the company]]'), 'Education/Continuum.md');
	assert.equal(created('Education/Continuum.md'), 'Education/Continuum.md');
	assert.equal(created('../secret'), 'That path is outside the vault.');
	assert.equal(created('.obsidian/plugins/decaf/data'), 'That path is inside the configuration folder.');
	assert.equal(created('vault-config/secret', 'vault-config'), 'That path is inside the configuration folder.');
	assert.equal(created('C:/outside.md'), 'Name a path inside the vault.');
	assert.equal(based('People/Coordinators'), 'People/Coordinators.base');
	assert.equal(based('People/Coordinators.base'), 'People/Coordinators.base');
	assert.equal(based('People/Coordinators.md'), 'A base path ends in .base.');
	assert.equal(based('../secret'), 'That path is outside the vault.');
	assert.equal(saved('Family/Form.pdf'), 'Family/Form.pdf');
	assert.equal(saved('Family/Form'), 'The vault path must end in .pdf.');
	assert.equal(saved('../secret.pdf'), 'That path is outside the vault.');
	assert.equal(tabPlace(null), 'tab');
	assert.equal(tabPlace('Left'), 'left');
	assert.equal(placed('beside'), 'place is left, right, or tab.');
	assert.equal(createPreview(''), '');
});

function created(raw: string, configDir = '.obsidian'): string {
	const named = noteCreatePath(raw, configDir);
	return 'path' in named ? named.path : named.error;
}

function based(raw: string): string {
	const named = baseCreatePath(raw, '.obsidian');
	return 'path' in named ? named.path : named.error;
}

function saved(raw: string): string {
	const named = pdfSavePath(raw, '.obsidian');
	return 'path' in named ? named.path : named.error;
}

function placed(value: string): string {
	const place = tabPlace(value);
	return typeof place === 'string' ? place : place.error;
}
