import assert from 'node:assert/strict';
import { test } from 'node:test';
import { adoptProjectDocument, chatProjectLink, headingSection, isDecafProjectMarkdown, newProjectDocument, openTodos, projectChainTurnContext, projectTurnContext, setChatProject, toggleTodoLine, writeHeadingSection } from './project-note';
import { modelForAccount, resolveChatSettings } from './project-cascade';
import { mergeRootLinks } from './project-roots';
import { folderNotePath, folderPathForNote, normalizeFolderNoteSettings } from './folder-note';

const project = `---
decaf: project
decaf-account: work
model: grok-4.7
decaf-approve: always
decaf-roots:
  - "[[Chorus repo]]"
---

# Chorus

Notes that stay out of the turn.

# Decaf

## Brief

Ship Chorus.

## Decisions

Use the existing root note.

## To-dos

- [ ] Write the brief
- [x] Name the project
  - [ ] Nested open

# Later

## Brief

This brief is outside Decaf.
`;

test('a project note is marked decaf: project', () => {
	assert.equal(isDecafProjectMarkdown(newProjectDocument()), true);
	assert.match(newProjectDocument(), /^---\ndecaf: project\n---\n\n# Decaf\n\n## Brief\n\n## Decisions\n\n## To-dos\n\n$/);
	assert.equal(isDecafProjectMarkdown('---\ndecaf: chat\n---\n'), false);
	const refused = adoptProjectDocument('---\ndecaf: chat\n---\n');
	assert.equal('error' in refused, true);
	if ('error' in refused) assert.equal(refused.error, 'That note is already marked for Decaf.');
	const adopted = adoptProjectDocument('# Notes\n');
	assert.equal('text' in adopted, true);
	if ('text' in adopted) assert.match(adopted.text, /decaf: project/);
});

test('a chat stores and clears its project link', () => {
	const filed = setChatProject('---\ndecaf: chat\n---\n', 'Chorus');
	assert.equal(chatProjectLink(filed), 'Chorus');
	assert.equal(chatProjectLink(setChatProject(filed, null)), null);
});

test('turn context keeps the brief and open to-dos', () => {
	assert.equal(headingSection(project, 'Brief'), 'Ship Chorus.');
	assert.deepEqual(openTodos(project).map((todo) => todo.text), ['Write the brief', 'Nested open']);
	const slice = projectTurnContext(project);
	assert.match(slice.text, /Ship Chorus/);
	assert.match(slice.text, /Write the brief/);
	assert.equal(slice.text.includes('Use the existing root note'), false);
	assert.equal(slice.text.includes('Name the project'), false);
	assert.equal(slice.truncated, false);
	const cut = projectTurnContext(project, 20);
	assert.equal(cut.truncated, true);
	assert.match(cut.text, /\[truncated\]/);
});

test('missing headings send nothing for that part', () => {
	const slice = projectTurnContext('---\ndecaf: project\n---\n\nJust a note.\n');
	assert.equal(slice.text, '');
	const outside = projectTurnContext('---\ndecaf: project\n---\n\n## Brief\n\nShip Chorus.\n\n## To-dos\n\n- [ ] Write the brief\n');
	assert.equal(outside.text, '');
	assert.equal(headingSection(project, 'Brief'), 'Ship Chorus.');
});

test('writing a section replaces that part of the project note', () => {
	const brief = writeHeadingSection(project, 'Brief', 'Ship the parser.');
	assert.equal(headingSection(brief, 'Brief'), 'Ship the parser.');
	assert.equal(headingSection(brief, 'Decisions'), 'Use the existing root note.');
	assert.match(brief, /- \[ \] Write the brief/);
	assert.match(brief, /This brief is outside Decaf/);
	const decisions = writeHeadingSection(project, 'Decisions', 'Keep the folder note.');
	assert.equal(headingSection(decisions, 'Decisions'), 'Keep the folder note.');
	assert.equal(headingSection(decisions, 'Brief'), 'Ship Chorus.');
	const crlf = writeHeadingSection(project.replace(/\n/g, '\r\n'), 'Brief', 'One line.');
	assert.equal(crlf.includes('\r\n'), true);
	assert.equal(headingSection(crlf, 'Brief'), 'One line.');
	const missing = writeHeadingSection('---\ndecaf: project\n---\n\n# Decaf\n\n## To-dos\n\n- [ ] Write the brief\n', 'Brief', 'A short brief.');
	assert.equal(headingSection(missing, 'Brief'), 'A short brief.');
	assert.match(missing, /## To-dos/);
	const adopted = writeHeadingSection('---\ndecaf: project\n---\n\nJust a note.\n', 'Decisions', 'Stay in the note.');
	assert.equal(headingSection(adopted, 'Decisions'), 'Stay in the note.');
	assert.match(adopted, /Just a note/);
	assert.match(adopted, /# Decaf/);
	const cleared = writeHeadingSection(project, 'Brief', '');
	assert.equal(headingSection(cleared, 'Brief'), '');
	assert.equal(headingSection(cleared, 'Decisions'), 'Use the existing root note.');
	const missingDecisions = writeHeadingSection('---\ndecaf: project\n---\n\n# Decaf\n\n## Brief\n\nShip Chorus.\n\n## To-dos\n\n- [ ] Write the brief\n', 'Decisions', 'Keep the folder note.');
	assert.equal(headingSection(missingDecisions, 'Decisions'), 'Keep the folder note.');
	assert.equal(headingSection(missingDecisions, 'Brief'), 'Ship Chorus.');
	assert.match(missingDecisions, /## To-dos/);
});

test('checking a to-do rewrites that line', () => {
	const next = toggleTodoLine(project, openTodos(project)[0]?.line ?? 0, true);
	assert.equal('error' in next, false);
	if ('error' in next) return;
	assert.match(next.text, /- \[x\] Write the brief/);
});

test('root merge keeps project roots first and drops duplicates', () => {
	const chat = `---
decaf: chat
decaf-note-roots: true
decaf-roots:
  - "[[Chorus repo]]"
  - "[[Scratch]]"
---
`;
	const merged = mergeRootLinks(project, chat);
	assert.deepEqual(merged.links, ['Chorus repo', 'Scratch']);
	const unfiled = mergeRootLinks(null, chat);
	assert.deepEqual(unfiled.links, ['Chorus repo', 'Scratch']);
	const inherited = mergeRootLinks(project, '---\ndecaf: chat\ndecaf-roots:\n  - "[[Scratch]]"\n---\n');
	assert.deepEqual(inherited.links, ['Chorus repo']);
});

test('an older machine map stays note-only after the project roots', () => {
	const chat = `---
decaf: chat
decaf-roots:
  decaf:
    Habakkuk: D:\\Programming\\Obsidian\\decaf
---
`;
	const merged = mergeRootLinks(project, chat);
	assert.equal(merged.legacy, true);
	assert.deepEqual(merged.project, ['Chorus repo']);
	assert.deepEqual(merged.links, ['Chorus repo']);
});

test('a note-only account uses its own model when the project model is missing from that account', () => {
	assert.equal(modelForAccount('grok-4.7', ['grok-4.7', 'grok-4']), 'grok-4.7');
	assert.equal(modelForAccount('grok-4.7', ['other']), null);
	assert.equal(modelForAccount('grok-4.7', null), 'grok-4.7');
});

test('settings cascade from defaults to the project to a note-only chat', () => {
	const unfiled = resolveChatSettings('---\ndecaf: chat\ndecaf-account: home\n---\n', null, { accountId: 'default', approval: 'ask' });
	assert.equal(unfiled.accountId, 'home');
	assert.equal(unfiled.approval, 'ask');

	const filed = resolveChatSettings('---\ndecaf: chat\ndecaf-account: home\n---\n', project, { accountId: 'default', approval: 'ask' });
	assert.equal(filed.accountId, 'work');
	assert.equal(filed.accountFrom, 'project');
	assert.equal(filed.model, 'grok-4.7');
	assert.equal(filed.approval, 'always');

	const inherited = resolveChatSettings('---\ndecaf: chat\n---\n', '---\ndecaf: project\n---\n', { accountId: 'default', approval: 'smart' });
	assert.equal(inherited.approval, 'smart');
	assert.equal(inherited.approvalFrom, 'default');

	const noteOnly = resolveChatSettings('---\ndecaf: chat\ndecaf-note-account: true\ndecaf-account: home\ndecaf-note-approve: true\ndecaf-approve: ask\n---\n', project, { accountId: 'default', approval: 'smart' });
	assert.equal(noteOnly.accountId, 'home');
	assert.equal(noteOnly.approval, 'ask');
	assert.equal(noteOnly.model, 'grok-4.7');
});

test('a chat with no project stays unfiled', () => {
	const settings = resolveChatSettings('---\ndecaf: chat\n---\n', null, { accountId: 'work', approval: 'smart' });
	assert.equal(settings.accountId, 'work');
	assert.equal(settings.approval, 'ask');
});

test('nested settings use the nearest project that set each value', () => {
	const parent = `---
decaf: project
decaf-account: work
model: grok-4.7
context: 256000
effort: high
decaf-approve: always
---
`;
	const child = `---
decaf: project
model: grok-4
---
`;
	const settings = resolveChatSettings('---\ndecaf: chat\n---\n', [parent, child], { accountId: 'default', approval: 'ask' });
	assert.equal(settings.accountId, 'work');
	assert.equal(settings.model, 'grok-4');
	assert.equal(settings.context, 256000);
	assert.equal(settings.effort, 'high');
	assert.equal(settings.approval, 'always');
});

test('nested roots keep ancestor roots first and drop duplicates', () => {
	const parent = `---
decaf: project
decaf-roots:
  - "[[Chorus repo]]"
---
`;
	const child = `---
decaf: project
decaf-roots:
  - "[[Chorus repo]]"
  - "[[Game art]]"
---
`;
	const chat = `---
decaf: chat
decaf-note-roots: true
decaf-roots:
  - "[[Scratch]]"
---
`;
	const merged = mergeRootLinks([parent, child], chat);
	assert.deepEqual(merged.links, ['Chorus repo', 'Game art', 'Scratch']);
});

test('a nested turn keeps ancestor briefs and open to-dos first', () => {
	const parent = `---
decaf: project
---

# Decaf

## Brief

Ship Chorus.

## To-dos

- [ ] Write the brief
`;
	const child = `---
decaf: project
---

# Decaf

## Brief

Draw the game.

## Decisions

Use tiles.

## To-dos

- [ ] Sketch the map
- [x] Name the game
`;
	const slice = projectChainTurnContext([
		{ path: 'Chorus.md', markdown: parent },
		{ path: 'Game.md', markdown: child },
	]);
	assert.match(slice.text, /Chorus\.md/);
	assert.match(slice.text, /Ship Chorus/);
	assert.match(slice.text, /Write the brief/);
	assert.match(slice.text, /Game\.md/);
	assert.match(slice.text, /Draw the game/);
	assert.match(slice.text, /Sketch the map/);
	assert.equal(slice.text.includes('Use tiles'), false);
	assert.equal(slice.text.includes('Name the game'), false);
	assert.ok(slice.text.indexOf('Ship Chorus') < slice.text.indexOf('Draw the game'));
	const cut = projectChainTurnContext([
		{ path: 'Chorus.md', markdown: parent },
		{ path: 'Game.md', markdown: child },
	], 20);
	assert.equal(cut.truncated, true);
	assert.match(cut.text, /\[truncated\]/);
});

test('folder note paths follow the configured type and name', () => {
	const inside = normalizeFolderNoteSettings('inside', '_about_');
	assert.equal(folderNotePath('Chorus', inside), 'Chorus/Chorus.md');
	assert.equal(folderPathForNote('Chorus/Chorus.md', inside), 'Chorus');
	const index = normalizeFolderNoteSettings('index', '_about_');
	assert.equal(folderNotePath('Chorus', index), 'Chorus/_about_.md');
	assert.equal(folderPathForNote('Chorus/_about_.md', index), 'Chorus');
	const outside = normalizeFolderNoteSettings('outside', '_about_');
	assert.equal(folderNotePath('Chorus', outside), 'Chorus.md');
	assert.equal(folderPathForNote('Chorus.md', outside), 'Chorus');
});
