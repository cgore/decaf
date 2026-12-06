import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CONTEXT_LIMIT } from './context';
import { CONFIG_PATH_ERROR } from './note-text';
import {
	createTarget,
	describeTemplaterApply,
	describeTemplaterCreate,
	describeTemplaterInsert,
	describeTemplaterRun,
	fileTemplateEntry,
	folderTemplateEntry,
	formatTemplateList,
	formatTemplateRead,
	hotkeyEntry,
	mergeFrontmatter,
	mergeTemplateOutput,
	startupEntry,
	TEMPLATE_LIST_LIMIT,
	TEMPLATE_SIDE_EFFECT,
	templateLookup,
	vaultNotePath,
} from './templater';
import { activeTools, DECAF_TOOLS, isTemplaterTool, toolReminder, toolStatus } from './tools';

function pathError(value: { path: string } | { candidates: string[] } | { error: string } | { folder: string; filename: string; extension: string }): string {
	return 'error' in value ? value.error : '';
}

test('a template name tries the path and then the templates folder', () => {
	const named = templateLookup('Weekly Note Template', 'Templater Templates', '.obsidian');
	assert.deepEqual('candidates' in named ? named.candidates : [], [
		'Weekly Note Template.md',
		'Templater Templates/Weekly Note Template.md',
	]);
	const exact = templateLookup('[[Weekly Note Template.md]]', 'Templater Templates', '.obsidian');
	assert.deepEqual('candidates' in exact ? exact.candidates : [], [
		'Weekly Note Template.md',
		'Templater Templates/Weekly Note Template.md',
	]);
	assert.equal(pathError(templateLookup('', 'Templater Templates', '.obsidian')), 'Name a template.');
	assert.equal(pathError(templateLookup('C:/Notes/A.md', 'Templater Templates', '.obsidian')), 'Name a path inside the vault.');
	assert.equal(pathError(templateLookup('../Secret.md', 'Templater Templates', '.obsidian')), 'That path is outside the vault.');
	assert.equal(pathError(templateLookup('.obsidian/plugins/a.md', '', '.obsidian')), CONFIG_PATH_ERROR);
});

test('a new note takes its extension from the template and drops a matching suffix', () => {
	assert.deepEqual(createTarget('Notes/Week.md', 'md', '.obsidian'), { folder: 'Notes', filename: 'Week', extension: 'md' });
	assert.deepEqual(createTarget('Week', 'canvas', '.obsidian'), { folder: '', filename: 'Week', extension: 'canvas' });
	assert.deepEqual(createTarget('Notes/Week.md', 'TXT', '.obsidian'), { folder: 'Notes', filename: 'Week', extension: 'txt' });
	assert.equal(pathError(createTarget('', 'md', '.obsidian')), 'Name the new note.');
	assert.equal(pathError(createTarget('.hidden', 'md', '.obsidian')), 'Name a visible path inside the vault.');
	assert.equal(pathError(vaultNotePath('.obsidian/secret', '.obsidian', 'Name a note.')), CONFIG_PATH_ERROR);
});

test('the template list names the kind and where it applies, and stops at 40', () => {
	const folder = folderTemplateEntry({ folder: 'Daily', template: 'Templater Templates/Daily Note Template.md' });
	const file = fileTemplateEntry({ regex: 'Week.*', template: 'Templater Templates/Weekly Note Template.md' });
	const startup = startupEntry('Templater Templates/Startup.md');
	const hotkey = hotkeyEntry('Templater Templates/Hotkey.md');
	const insertOnly = hotkeyEntry({ template: 'Templater Templates/Insert.md', insert_enabled: true, create_enabled: false });
	assert.equal(folder?.applies, 'Daily');
	assert.equal(file?.kind, 'file');
	assert.equal(startup?.applies, 'startup');
	assert.equal(hotkey?.applies, 'Insert, Create');
	assert.equal(insertOnly?.applies, 'Insert');
	assert.equal(hotkeyEntry({ template: 'A', insert_enabled: false, create_enabled: false })?.applies, 'None');
	assert.equal(folderTemplateEntry({ folder: 'Daily' }), null);
	const entries = [
		folder,
		file,
		startup,
		hotkey,
		...Array.from({ length: TEMPLATE_LIST_LIMIT }, (_, index) => ({ path: `T${index}.md`, kind: 'template' as const, applies: 'templates folder' })),
	].flatMap((entry) => entry ? [entry] : []);
	const list = formatTemplateList(entries);
	assert.match(list, /^- Templater Templates\/Daily Note Template\.md: folder, Daily/m);
	assert.equal(list.includes('T39.md'), false);
	assert.match(list, /4 more are not listed/);
	assert.equal(formatTemplateList([]), 'Templater has no templates.');
});

test('reading a template keeps the path and caps the source', () => {
	assert.equal(formatTemplateRead('Templater Templates/Daily.md', 'hello'), 'Templater Templates/Daily.md\nhello');
	const read = formatTemplateRead('A.md', 'x'.repeat(CONTEXT_LIMIT + 1));
	assert.match(read, /\[truncated\]$/);
});

test('frontmatter overlay keeps the note body first and does not overwrite with an empty value', () => {
	const existing = { title: 'Note', tags: ['a'], nested: { year: 2026, mood: 'old' }, keep: 'stay' };
	const incoming = { title: '', tags: ['a', 'b'], nested: { mood: 'calm' }, keep: null, added: 'yes' };
	const merged = mergeFrontmatter(existing, incoming);
	assert.equal(merged.title, 'Note');
	assert.deepEqual(merged.tags, ['a', 'b']);
	assert.deepEqual(merged.nested, { year: 2026, mood: 'calm' });
	assert.equal(merged.keep, 'stay');
	assert.equal(merged.added, 'yes');
	assert.equal(existing.title, 'Note');
	assert.deepEqual(existing.tags, ['a']);
	assert.equal(mergeFrontmatter({ count: 1 }, { count: null }).count, 1);
	assert.equal(mergeFrontmatter({}, { count: null }).count, null);
	assert.deepEqual(mergeFrontmatter({ tags: 'a' }, { tags: ['b'] }).tags, ['a', 'b']);
});

test('merging a markdown template appends the rendered body after the note', () => {
	const existing = '---\ntitle: Note\ntags:\n  - a\n---\nHello\n';
	const rendered = '---\ntitle: ""\ntags:\n  - b\nmood: calm\n---\nThere\n';
	assert.equal(mergeTemplateOutput(existing, rendered), '---\ntitle: Note\ntags:\n  - a\n  - b\nmood: calm\n---\nHello\nThere\n');
	assert.equal(mergeTemplateOutput('Keep', 'Add', false), 'KeepAdd');
	const broken = mergeTemplateOutput('---\ntitle: Note\n---\nBody\n', '---\n: bad\n---\nTail\n');
	assert.match(broken, /^---\ntitle: Note\n---\nBody\n---\n: bad\n---\nTail\n$/);
});

test('a preview names the operation and says the template can touch other notes', () => {
	const created = describeTemplaterCreate({ template: 'Templater Templates/Weekly.md', folder: 'Notes', filename: 'Week', extension: 'md' });
	assert.match(created, /Name, Name_0, or Name_1/);
	assert.match(created, /extension comes from the template/);
	assert.match(created, /New note: Notes\/Week\.md/);
	assert.equal(created.includes(TEMPLATE_SIDE_EFFECT), true);
	assert.match(describeTemplaterApply({ template: 'T.md', path: 'Notes/A.md' }), /note stays first/);
	assert.match(describeTemplaterInsert({ template: 'T.md', path: 'Notes/A.md' }), /replaces the selection/);
	assert.match(describeTemplaterRun({ path: 'Notes/A.md' }), /result replaces the note/);
});

test('templater tools are offered only while the plugin is enabled', () => {
	const off = activeTools(false, false);
	const on = activeTools(false, true);
	const both = activeTools(true, true);
	assert.equal(off.length, DECAF_TOOLS.length);
	assert.equal(off.some((tool) => tool.function.name === 'templater_list'), false);
	assert.equal(on.some((tool) => tool.function.name === 'excalidraw_list'), false);
	for (const name of ['templater_list', 'templater_read', 'templater_create', 'templater_apply', 'templater_insert', 'templater_run_commands']) {
		assert.equal(on.some((tool) => tool.function.name === name), true);
		assert.equal(isTemplaterTool(name), true);
	}
	assert.equal(isTemplaterTool('read_note'), false);
	assert.equal(both.some((tool) => tool.function.name === 'excalidraw_create'), true);
	assert.equal(both.some((tool) => tool.function.name === 'templater_apply'), true);
	assert.equal(toolReminder().includes('templater_list'), false);
	assert.equal(toolReminder(on).includes('templater_run_commands'), true);
	assert.match(toolStatus('templater_list', '{}'), /Listing templates/);
	assert.match(toolStatus('templater_read', '{"path":"Weekly Note Template"}'), /Reading template Weekly Note Template/);
	assert.match(toolStatus('templater_create', '{"path":"Daily/Week"}'), /Preparing a note from a template at Daily\/Week/);
	assert.match(toolStatus('templater_apply', '{"path":"Notes/A.md"}'), /Preparing to apply a template to Notes\/A\.md/);
	assert.match(toolStatus('templater_insert', '{}'), /Preparing to insert a template/);
	assert.match(toolStatus('templater_run_commands', '{"path":"Notes/A.md"}'), /Preparing to run commands in Notes\/A\.md/);
});
