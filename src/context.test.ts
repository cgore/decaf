import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildSystemMessage, capText, systemPieces, type SystemContext } from './context';

function context(patch: Partial<SystemContext> = {}): SystemContext {
	return {
		intro: 'You are Decaf.',
		machine: 'Habakkuk',
		vaultPath: 'C:\\Vault',
		roots: [],
		tabs: [],
		instructions: [],
		skills: [],
		...patch,
	};
}

test('a skill catalog names the source and keeps the body out', () => {
	const text = buildSystemMessage(context({
		skills: [{
			name: 'find-notes',
			description: 'Find notes.',
			whenToUse: 'The user asks where something is.',
			disableModelInvocation: false,
			source: 'bundled',
			version: '0.1.0',
			path: null,
			replacesBundled: false,
		}],
	}));
	assert.match(text, /find-notes \(Decaf 0\.1\.0\): Find notes\./);
	assert.match(text, /Call read_skill with a skill name before following it\./);
	assert.equal(text.includes('Search the vault'), false);
});

test('the tool card lists an extra tool only when one is passed', () => {
	const plain = buildSystemMessage(context());
	assert.match(plain, /- read_note:/);
	assert.equal(plain.includes('excalidraw_list'), false);
	const text = buildSystemMessage(context({
		tools: [{ function: { name: 'excalidraw_list', description: 'List drawings.' } }],
	}));
	assert.match(text, /- excalidraw_list: List drawings\./);
	assert.equal(text.includes('- read_note:'), false);
});

test('a turn with no note names the machine and the vault', () => {
	const text = buildSystemMessage(context());
	assert.match(text, /^You are Decaf\./);
	assert.match(text, /Machine: Habakkuk/);
	assert.match(text, /Vault: C:\\Vault/);
	assert.equal(text.includes('Roots:'), false);
	assert.match(text, /No tabs are open\./);
	assert.match(text, /- read_note:/);
	assert.equal(text.includes('excalidraw_list'), false);
	assert.match(text, /The chat transcript is the conversation, not the document\./);
});

test('a selection is sent and the cursor line is not', () => {
	const text = buildSystemMessage(context({
		tabs: [{
			path: 'Notes/Foo.md',
			kind: 'note',
			current: true,
			heading: '## Plan',
			frontmatter: { title: 'Foo', tags: ['a', 'b'], position: { start: { line: 0 } } },
			selection: 'hello',
			cursorLine: 'ignored',
		}],
	}));
	assert.match(text, /Open tabs:/);
	assert.match(text, /Note: Notes\/Foo\.md/);
	assert.match(text, /Last focused\./);
	assert.match(text, /Heading: ## Plan/);
	assert.match(text, /title: Foo/);
	assert.match(text, /tags: a, b/);
	assert.equal(text.includes('position:'), false);
	assert.match(text, /Selection:\nhello/);
	assert.equal(text.includes('Cursor:'), false);
});

test('the cursor line is sent when there is no selection', () => {
	const text = buildSystemMessage(context({
		tabs: [{ path: 'Notes/Foo.md', kind: 'note', current: true, heading: null, frontmatter: null, selection: null, cursorLine: 'one line' }],
	}));
	assert.match(text, /Cursor:\none line/);
	assert.equal(text.includes('Selection:'), false);
	assert.equal(text.includes('Frontmatter:'), false);
});

test('a long selection is cut', () => {
	const text = buildSystemMessage(context({
		tabs: [{ path: 'Notes/Foo.md', kind: 'note', current: true, heading: null, frontmatter: null, selection: 'x'.repeat(20), cursorLine: null }],
	}));
	assert.equal(capText('x'.repeat(20), 10), `${'x'.repeat(10)}\n[truncated]`);
	assert.match(buildSystemMessage(context({
		tabs: [{ path: 'Notes/Foo.md', kind: 'note', current: true, heading: null, frontmatter: null, selection: 'x'.repeat(100_001), cursorLine: null }],
	})), /\[truncated\]/);
	assert.equal(text.includes('[truncated]'), false);
});

test('instructions are outermost first and a missing root stays on the card', () => {
	const text = buildSystemMessage(context({
		roots: [
			{ id: 'decaf', path: 'D:\\Programming\\Obsidian\\decaf' },
			{ id: 'some-lib', path: null },
		],
		instructions: [
			{ label: 'Vault / AGENTS.md', text: 'outer' },
			{ label: 'Vault / Notes / AGENTS.md', text: 'near' },
			{ label: 'decaf / AGENTS.md', text: 'repo' },
		],
	}));
	const outer = text.indexOf('Vault / AGENTS.md');
	const near = text.indexOf('Vault / Notes / AGENTS.md');
	const repo = text.indexOf('decaf / AGENTS.md');
	assert.ok(outer < near && near < repo);
	assert.match(text, /Project instructions\. A nearer file wins\./);
	assert.match(text, /- decaf: D:\\Programming\\Obsidian\\decaf/);
	assert.match(text, /- some-lib: missing/);
});

test('every open tab is listed and the last focused note comes first', () => {
	const text = buildSystemMessage(context({
		tabs: [
			{ path: 'Notes/Foo.md', kind: 'note', current: true, heading: '## Plan', frontmatter: null, selection: null, cursorLine: 'here' },
			{ path: 'Notes/Bar.md', kind: 'note', current: false, heading: '## Other', frontmatter: null, selection: null, cursorLine: null },
			{ path: 'Scans/page.pdf', kind: 'file', current: false, heading: null, frontmatter: null, selection: null, cursorLine: null },
		],
	}));
	const foo = text.indexOf('Note: Notes/Foo.md');
	const bar = text.indexOf('Note: Notes/Bar.md');
	assert.ok(foo >= 0 && foo < bar);
	assert.match(text, /File: Scans\/page\.pdf/);
	assert.equal(text.includes('No tabs are open.'), false);
});

test('system pieces keep the sent text and sit inside it', () => {
	const sample = context({
		instructions: [{ label: 'Vault / AGENTS.md', text: 'outer' }],
		skills: [{
			name: 'find-notes',
			description: 'Find notes.',
			whenToUse: 'When looking.',
			disableModelInvocation: false,
			source: 'bundled',
			version: '0.1.0',
			path: null,
			replacesBundled: false,
		}],
		tabs: [{ path: 'Notes/Foo.md', kind: 'note', current: true, heading: null, frontmatter: null, selection: null, cursorLine: 'here' }],
	});
	const pieces = systemPieces(sample);
	assert.equal(pieces.text, buildSystemMessage(sample));
	assert.ok(pieces.instructions.length > 0 && pieces.text.includes(pieces.instructions));
	assert.ok(pieces.tools.length > 0 && pieces.text.includes(pieces.tools));
	assert.ok(pieces.skills.length > 0 && pieces.text.includes(pieces.skills));
	assert.ok(pieces.tabs.length > 0 && pieces.text.includes(pieces.tabs));
});

test('the card lists signed-in mailboxes when they are passed', () => {
	const plain = buildSystemMessage(context());
	assert.equal(plain.includes('Mail and calendars:'), false);
	const text = buildSystemMessage(context({
		services: ['- Ada (ada@example.com) · mail · calendars: Home (id home, default)'],
	}));
	assert.match(text, /Mail and calendars:\n- Ada \(ada@example.com\)/);
});

test('the card names the chat note and points at the read tools', () => {
	const text = buildSystemMessage(context({ chatPath: 'Chats/Decaf Chat.md' }));
	assert.match(text, /Chat: Chats\/Decaf Chat\.md/);
	assert.match(text, /Use read_note to read one/);
	assert.match(text, /- web_search: Search the web/);
	assert.match(text, /- web_fetch: Fetch one http or https page/);
});

test('the card includes the project brief and open to-dos', () => {
	const text = buildSystemMessage(context({
		chatPath: 'Chats/Decaf Chat.md',
		project: { path: 'Chorus.md', text: 'Brief\nShip Chorus.\n\nOpen to-dos\n- [ ] Write the brief' },
	}));
	assert.match(text, /Project: Chorus\.md/);
	assert.match(text, /Ship Chorus/);
	assert.match(text, /Write the brief/);
});
