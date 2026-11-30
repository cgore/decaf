// A Decaf skill is one Markdown note. Frontmatter `decaf: skill` marks a note
// the user wrote. A skill that ships with the plugin uses the same fields.
// The body is the whole skill.

import { frontmatterValue } from './chat-format';

export interface SkillProgram {
	vaultPath: string | null;
	machines: Record<string, string>;
}

export interface SkillDocument {
	name: string;
	description: string;
	whenToUse: string;
	disableModelInvocation: boolean;
	programs: Record<string, SkillProgram>;
	references: string[];
	assets: string[];
	body: string;
}

export function newSkillDocument(): string {
	return [
		'---',
		'decaf: skill',
		'decaf-skill-name:',
		'decaf-skill-description:',
		'decaf-skill-when-to-use:',
		'decaf-skill-disable-model-invocation: false',
		'---',
		'',
	].join('\n');
}

export function isDecafSkillMarkdown(markdown: string): boolean {
	return frontmatterValue(markdown, 'decaf') === 'skill';
}

export function skillBaseName(now: Date): string {
	const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
	const time = `${pad(now.getHours())}${pad(now.getMinutes())}`;
	return `Decaf Skill ${date} ${time}`;
}

export function parseSkillMarkdown(markdown: string): SkillDocument | null {
	const source = markdown.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
	const match = /^---\n([\s\S]*?)\n---\n?/.exec(source);
	if (!match || match.index !== 0 || match[1] === undefined) return null;
	const fields = parseFields(match[1]);
	if (!fields || fields.scalars.decaf !== 'skill') return null;
	const name = (fields.scalars['decaf-skill-name'] ?? '').trim();
	if (!name) return null;
	return {
		name,
		description: (fields.scalars['decaf-skill-description'] ?? '').trim(),
		whenToUse: (fields.scalars['decaf-skill-when-to-use'] ?? '').trim(),
		disableModelInvocation: fields.scalars['decaf-skill-disable-model-invocation'] === 'true',
		programs: fields.programs,
		references: fields.lists['decaf-references'] ?? [],
		assets: fields.lists['decaf-assets'] ?? [],
		body: source.slice(match[0].length).replace(/^\n/, ''),
	};
}

export function formatSkillRead(document: SkillDocument, source: string): string {
	const lines = [`Skill: ${document.name}`, `Source: ${source}`];
	if (document.description) lines.push(`Description: ${document.description}`);
	if (document.whenToUse) lines.push(`When: ${document.whenToUse}`);
	if (document.disableModelInvocation) lines.push('Only when the user names it.');
	const programs = Object.entries(document.programs);
	if (programs.length > 0) {
		lines.push('', 'Programs:');
		for (const [id, program] of programs) {
			if (program.vaultPath) lines.push(`- ${id}: ${program.vaultPath}`);
			for (const [machine, folder] of Object.entries(program.machines)) lines.push(`- ${id} / ${machine}: ${folder}`);
		}
	}
	if (document.references.length > 0) lines.push('', 'References:', ...document.references.map((item) => `- ${item}`));
	if (document.assets.length > 0) lines.push('', 'Assets:', ...document.assets.map((item) => `- ${item}`));
	const body = document.body.trim();
	if (body) lines.push('', body);
	return lines.join('\n');
}

function pad(value: number): string {
	return String(value).padStart(2, '0');
}

interface ParsedFields {
	scalars: Record<string, string>;
	lists: Record<string, string[]>;
	programs: Record<string, SkillProgram>;
}

function parseFields(body: string): ParsedFields | null {
	const lines = body.split('\n');
	const scalars: Record<string, string> = {};
	const lists: Record<string, string[]> = {};
	const programs: Record<string, SkillProgram> = {};
	let index = 0;
	while (index < lines.length) {
		const line = lines[index] ?? '';
		if (line.trim() === '') {
			index += 1;
			continue;
		}
		if (/^\s/.test(line)) return null;
		const field = splitKey(line);
		if (!field) return null;
		if (field.value !== null) {
			scalars[field.key] = field.value;
			index += 1;
			continue;
		}
		const nested: string[] = [];
		index += 1;
		while (index < lines.length) {
			const next = lines[index] ?? '';
			if (next.trim() === '') {
				index += 1;
				continue;
			}
			if (!/^\s/.test(next)) break;
			nested.push(next);
			index += 1;
		}
		if (field.key === 'decaf-programs') {
			const parsed = parsePrograms(nested);
			if (!parsed) return null;
			Object.assign(programs, parsed);
			continue;
		}
		const items = parseList(nested);
		if (!items) return null;
		lists[field.key] = items;
	}
	return { scalars, lists, programs };
}

function parsePrograms(lines: string[]): Record<string, SkillProgram> | null {
	const programs: Record<string, SkillProgram> = {};
	let index = 0;
	while (index < lines.length) {
		const line = lines[index] ?? '';
		if (!line.startsWith('  ') || line.startsWith('   ')) return null;
		const field = splitKey(line.trim());
		if (!field || !field.key) return null;
		if (field.value !== null) {
			programs[field.key] = { vaultPath: field.value, machines: {} };
			index += 1;
			continue;
		}
		const machines: Record<string, string> = {};
		index += 1;
		while (index < lines.length && (lines[index] ?? '').startsWith('    ')) {
			const machine = splitKey((lines[index] ?? '').trim());
			if (!machine || machine.value === null || !machine.key) return null;
			machines[machine.key] = machine.value;
			index += 1;
		}
		programs[field.key] = { vaultPath: null, machines };
	}
	return programs;
}

function parseList(lines: string[]): string[] | null {
	const items: string[] = [];
	for (const line of lines) {
		const trimmed = line.trim();
		if (!trimmed.startsWith('- ')) return null;
		const value = unquote(trimmed.slice(2).trim());
		if (value === null || !value) return null;
		items.push(value);
	}
	return items;
}

function splitKey(text: string): { key: string; value: string | null } | null {
	const colon = separator(text);
	if (colon <= 0) return null;
	const key = unquote(text.slice(0, colon).trim());
	if (!key) return null;
	const raw = text.slice(colon + 1).trim();
	if (!raw) return { key, value: null };
	const value = unquote(raw);
	if (value === null) return null;
	return { key, value };
}

function separator(text: string): number {
	let index = 0;
	const quote = text[0];
	if (quote === "'" || quote === '"') {
		index = 1;
		while (index < text.length) {
			if (quote === "'" && text[index] === "'" && text[index + 1] === "'") {
				index += 2;
				continue;
			}
			if (quote === '"' && text[index] === '\\') {
				index += 2;
				continue;
			}
			if (text[index] === quote) {
				index += 1;
				break;
			}
			index += 1;
		}
	}
	return text.indexOf(':', index);
}

function unquote(raw: string): string | null {
	if (raw.startsWith("'") && raw.endsWith("'") && raw.length >= 2) return raw.slice(1, -1).replace(/''/g, "'");
	if (raw.startsWith('"') && raw.endsWith('"') && raw.length >= 2) {
		try {
			const parsed = JSON.parse(raw) as unknown;
			return typeof parsed === 'string' ? parsed : null;
		} catch {
			return null;
		}
	}
	return raw;
}
