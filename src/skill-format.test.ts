import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatSkillRead, isDecafSkillMarkdown, newSkillDocument, parseSkillMarkdown, skillBaseName, writeSkillFields } from './skill-format';

test('a new skill is one note marked decaf: skill', () => {
	const document = newSkillDocument();
	assert.equal(isDecafSkillMarkdown(document), true);
	assert.equal(parseSkillMarkdown(document), null);
});

test('the marker is the word skill', () => {
	assert.equal(isDecafSkillMarkdown('---\ndecaf: "skill"\n---\n'), true);
	assert.equal(isDecafSkillMarkdown('---\ndecaf: chat\n---\n'), false);
	assert.equal(isDecafSkillMarkdown('---\ndecaf: skills\n---\n'), false);
	assert.equal(isDecafSkillMarkdown('---\ntitle: Skill\n---\n'), false);
	assert.equal(isDecafSkillMarkdown('# Skill\n\nNo frontmatter.\n'), false);
});

test('the default name starts with Decaf Skill', () => {
	assert.equal(skillBaseName(new Date(2026, 10, 29, 15, 4)), 'Decaf Skill 2026-11-29 1504');
});

test('a skill keeps its name, lists, and body', () => {
	const parsed = parseSkillMarkdown([
		'---',
		'decaf: skill',
		'decaf-skill-name: fill-brief',
		'decaf-skill-description: Fill the brief.',
		'decaf-skill-when-to-use: The user asks for a brief.',
		'decaf-skill-disable-model-invocation: true',
		'decaf-programs:',
		'  fill: scripts/fill.py',
		'  python:',
		"    Habakkuk: 'C:\\Python\\python.exe'",
		'decaf-references:',
		'  - Skills/voice.md',
		'decaf-assets:',
		'  - Templates/brief.pptx',
		'---',
		'Read the voice note first.',
	].join('\n'));
	assert.ok(parsed);
	assert.equal(parsed.name, 'fill-brief');
	assert.equal(parsed.disableModelInvocation, true);
	assert.equal(parsed.programs.fill?.vaultPath, 'scripts/fill.py');
	assert.equal(parsed.programs.python?.machines.Habakkuk, 'C:\\Python\\python.exe');
	assert.deepEqual(parsed.references, ['Skills/voice.md']);
	assert.deepEqual(parsed.assets, ['Templates/brief.pptx']);
	assert.equal(parsed.body, 'Read the voice note first.');
	assert.match(formatSkillRead(parsed, 'Decaf 0.1.0'), /Source: Decaf 0\.1\.0/);
	assert.match(formatSkillRead(parsed, 'Decaf 0.1.0'), /Only when the user names it/);
});

test('writing skill fields keeps the programs, the lists, and the body', () => {
	const source = [
		'---',
		'decaf: skill',
		'decaf-skill-name: fill-brief',
		'decaf-skill-description: Fill the brief.',
		'decaf-programs:',
		'  fill: scripts/fill.py',
		'decaf-references:',
		'  - Skills/voice.md',
		'---',
		'Read the voice note first.',
	].join('\n');
	const next = writeSkillFields(source, {
		name: 'fill-brief',
		description: 'Fill the brief: "now"',
		whenToUse: 'The user asks for a brief.',
		disableModelInvocation: false,
	});
	const parsed = parseSkillMarkdown(next);
	assert.ok(parsed);
	assert.equal(parsed.name, 'fill-brief');
	assert.equal(parsed.description, 'Fill the brief: "now"');
	assert.equal(parsed.whenToUse, 'The user asks for a brief.');
	assert.equal(parsed.disableModelInvocation, false);
	assert.equal(parsed.programs.fill?.vaultPath, 'scripts/fill.py');
	assert.deepEqual(parsed.references, ['Skills/voice.md']);
	assert.equal(parsed.body, 'Read the voice note first.');
});

test('writing skill fields keeps Windows line endings', () => {
	const next = writeSkillFields('---\r\ndecaf: skill\r\ndecaf-skill-name: old\r\n---\r\nBody.\r\n', {
		name: 'new',
		description: '',
		whenToUse: '',
		disableModelInvocation: true,
	});
	assert.match(next, /\r\n/);
	assert.equal(next.includes('\n') && !next.includes('\r\n') ? 'lf' : 'crlf', 'crlf');
	const parsed = parseSkillMarkdown(next);
	assert.equal(parsed?.name, 'new');
	assert.equal(parsed?.disableModelInvocation, true);
	assert.equal(parsed?.body.trim(), 'Body.');
});
