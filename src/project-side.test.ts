import assert from 'node:assert/strict';
import { test } from 'node:test';
import { availableProjectSide, projectSideIsShown, projectSideTab, rootSideTab, rootSideTabs, sideChoiceFromCollapsed, sideIsOpen, wantedProjectSide } from './project-side';

test('a project side stays open until it is saved closed', () => {
	assert.equal(sideIsOpen(null), true);
	assert.equal(sideIsOpen('open'), true);
	assert.equal(sideIsOpen('closed'), false);
	assert.equal(sideIsOpen(1), true);
});

test('the show button follows the right sidebar', () => {
	assert.equal(sideChoiceFromCollapsed(true), 'closed');
	assert.equal(sideChoiceFromCollapsed(false), 'open');
	assert.equal(projectSideIsShown(false, true, true), true);
	assert.equal(projectSideIsShown(true, true, true), false);
	assert.equal(projectSideIsShown(false, false, true), false);
	assert.equal(projectSideIsShown(false, true, false), false);
});

test('the project side keeps the chosen tab and falls back to the brief', () => {
	assert.equal(projectSideTab(null), 'brief');
	assert.equal(projectSideTab('brief'), 'brief');
	assert.equal(projectSideTab('decisions'), 'decisions');
	assert.equal(projectSideTab('todos'), 'todos');
	assert.equal(projectSideTab('chats'), 'chats');
	assert.equal(projectSideTab('config'), 'config');
	assert.equal(projectSideTab('roots'), 'brief');
});

test('the root side keeps the chosen tab and falls back to projects', () => {
	assert.equal(rootSideTab(null), 'projects');
	assert.equal(rootSideTab('config'), 'config');
	assert.equal(rootSideTab('projects'), 'projects');
	assert.equal(rootSideTab('brief'), 'projects');
	assert.equal(rootSideTab('version'), 'projects');
	assert.deepEqual(rootSideTabs(false).map((tab) => tab.id), ['projects', 'config']);
});

test('a git root opens version control first and still restores projects or config', () => {
	assert.equal(rootSideTab(null, true), 'version');
	assert.equal(rootSideTab('brief', true), 'version');
	assert.equal(rootSideTab('version', true), 'version');
	assert.equal(rootSideTab('projects', true), 'projects');
	assert.equal(rootSideTab('config', true), 'config');
	assert.equal(rootSideTab('version', false), 'projects');
	assert.deepEqual(rootSideTabs(true).map((tab) => tab.id), ['version', 'projects', 'config']);
	assert.equal(rootSideTabs(true)[0]?.label, 'Git');
});

test('the right side follows the open project or filed chat', () => {
	assert.equal(wantedProjectSide('project', null, true, true, true), 'project');
	assert.equal(wantedProjectSide('chat', null, true, true, true), 'chat');
	assert.equal(wantedProjectSide('project', 'chat', false, true, true), null);
	assert.equal(wantedProjectSide('chat', 'project', true, true, false), null);
	assert.equal(wantedProjectSide('chat', 'project', true, false, true), null);
});

test('the right side stays with the last project or chat while that side is focused', () => {
	assert.equal(wantedProjectSide('side', 'project', true, false, false), 'project');
	assert.equal(wantedProjectSide('side', 'chat', false, true, true), 'chat');
	assert.equal(wantedProjectSide('other', 'project', true, true, true), null);
	assert.equal(wantedProjectSide('side', null, true, true, true), null);
});

test('a filed chat keeps the project tab even when that sidebar is closed', () => {
	assert.equal(availableProjectSide('chat', null, true), 'chat');
	assert.equal(availableProjectSide('project', null, false), 'project');
	assert.equal(availableProjectSide('side', 'chat', true), 'chat');
	assert.equal(availableProjectSide('chat', null, false), null);
	assert.equal(availableProjectSide('other', 'chat', true), null);
	assert.equal(wantedProjectSide('chat', null, true, false, true), null);
});

test('a root page keeps the coffee cup tab in the right sidebar', () => {
	assert.equal(availableProjectSide('root', null, false), 'root');
	assert.equal(availableProjectSide('side', 'root', false), 'root');
	assert.equal(wantedProjectSide('root', null, true, true, false, true), 'root');
	assert.equal(wantedProjectSide('root', null, true, true, false, false), null);
	assert.equal(wantedProjectSide('side', 'root', true, true, false, true), 'root');
	assert.equal(wantedProjectSide('other', 'root', true, true, false, true), null);
});
