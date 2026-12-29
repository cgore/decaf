import assert from 'node:assert/strict';
import { test } from 'node:test';
import { emailsListOpen, projectsListOpen, recentChats, recentListOpen, rootsListOpen, skillsListOpen, RECENT_CHAT_LIMIT, type RecentChat } from './menu';

function chat(path: string, mtime: number): RecentChat {
	const slash = path.lastIndexOf('/');
	const file = slash >= 0 ? path.slice(slash + 1) : path;
	const name = file.endsWith('.md') ? file.slice(0, -3) : file;
	return { path, name, mtime };
}

test('recent chats are the latest first and stop at 40', () => {
	const chats = Array.from({ length: RECENT_CHAT_LIMIT + 5 }, (_, index) => chat(`Notes/C${index}.md`, index));
	const listed = recentChats(chats);
	assert.equal(listed.length, RECENT_CHAT_LIMIT);
	assert.equal(listed[0]?.path, `Notes/C${RECENT_CHAT_LIMIT + 4}.md`);
	assert.equal(listed[RECENT_CHAT_LIMIT - 1]?.path, 'Notes/C5.md');
	assert.equal(chats[0]?.path, 'Notes/C0.md');
});

test('the same time keeps path order', () => {
	const listed = recentChats([chat('b.md', 1), chat('a.md', 1), chat('c.md', 2)]);
	assert.deepEqual(listed.map((item) => item.path), ['c.md', 'a.md', 'b.md']);
});

test('a saved menu keeps whether recent chats are open', () => {
	assert.equal(recentListOpen({ recentOpen: false }), false);
	assert.equal(recentListOpen({ recentOpen: true }), true);
	assert.equal(recentListOpen({}), true);
	assert.equal(recentListOpen({ recentOpen: 'no' }), true);
	assert.equal(recentListOpen(null, false), false);
});

test('a saved menu keeps whether roots are open', () => {
	assert.equal(rootsListOpen({ rootsOpen: false }), false);
	assert.equal(rootsListOpen({ rootsOpen: true }), true);
	assert.equal(rootsListOpen({}), true);
	assert.equal(rootsListOpen({ rootsOpen: 'no' }), true);
	assert.equal(rootsListOpen(null, false), false);
});

test('a saved menu keeps whether skills are open', () => {
	assert.equal(skillsListOpen({ skillsOpen: false }), false);
	assert.equal(skillsListOpen({ skillsOpen: true }), true);
	assert.equal(skillsListOpen({}), true);
	assert.equal(skillsListOpen({ skillsOpen: 'no' }), true);
	assert.equal(skillsListOpen(null, false), false);
});

test('a saved menu keeps whether projects are open', () => {
	assert.equal(projectsListOpen({ projectsOpen: false }), false);
	assert.equal(projectsListOpen({ projectsOpen: true }), true);
	assert.equal(projectsListOpen({}), true);
	assert.equal(projectsListOpen({ projectsOpen: 'no' }), true);
	assert.equal(projectsListOpen(null, false), false);
});

test('a saved menu keeps whether recent emails are open', () => {
	assert.equal(emailsListOpen({ emailsOpen: false }), false);
	assert.equal(emailsListOpen({ emailsOpen: true }), true);
	assert.equal(emailsListOpen({}), true);
	assert.equal(emailsListOpen({ emailsOpen: 'no' }), true);
	assert.equal(emailsListOpen(null, false), false);
});
