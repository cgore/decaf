// The request's system text. The chat note keeps only the typed turns.

import { skillCatalogLine, type SkillCatalogEntry } from './skill-catalog';
import { DECAF_TOOLS } from './tools';

export const CONTEXT_LIMIT = 100_000;

export interface ContextRoot {
	id: string;
	path: string | null;
}

export interface ContextTab {
	path: string;
	kind: 'note' | 'file';
	current: boolean;
	heading: string | null;
	frontmatter: Record<string, unknown> | null;
	selection: string | null;
	cursorLine: string | null;
}

export interface InstructionFile {
	label: string;
	text: string;
}

export interface SystemContext {
	intro: string;
	machine: string;
	vaultPath: string;
	roots: ContextRoot[];
	tabs: ContextTab[];
	instructions: InstructionFile[];
	skills: SkillCatalogEntry[];
	chatPath?: string | null;
	tools?: readonly { function: { name: string; description: string } }[];
}

export function capText(text: string, limit = CONTEXT_LIMIT): string {
	if (text.length <= limit) return text;
	return `${text.slice(0, limit)}\n[truncated]`;
}

export function buildSystemMessage(context: SystemContext): string {
	const parts = [context.intro.trim()];
	const instructions = context.instructions
		.filter((file) => file.text.trim().length > 0)
		.map((file) => `${file.label}\n${capText(file.text.trim())}`);
	if (instructions.length > 0) {
		parts.push(['Project instructions. A nearer file wins.', ...instructions].join('\n\n'));
	}
	parts.push(renderCard(context));
	return parts.join('\n\n');
}

function renderCard(context: SystemContext): string {
	const lines = ['--- Attached Context ---', '', `Machine: ${context.machine}`, `Vault: ${context.vaultPath}`];
	if (context.chatPath) lines.push(`Chat: ${context.chatPath}`);
	lines.push('', 'Tools:');
	for (const tool of context.tools ?? DECAF_TOOLS) lines.push(`- ${tool.function.name}: ${tool.function.description}`);
	if (context.skills.length > 0) {
		lines.push('', 'Skills:');
		for (const skill of context.skills) lines.push(skillCatalogLine(skill));
		lines.push('Call read_skill with a skill name before following it.');
	}
	if (context.roots.length > 0) {
		lines.push('', 'Roots:');
		for (const root of context.roots) lines.push(`- ${root.id}: ${root.path ?? 'missing'}`);
	}
	lines.push('');
	if (context.tabs.length === 0) {
		lines.push('No tabs are open.');
	} else {
		lines.push('Open tabs:', '');
		for (const tab of context.tabs) lines.push(renderTab(tab), '');
	}
	lines.push('', 'The chat transcript is the conversation, not the document.');
	lines.push('Note bodies are not attached. Use read_note to read one, and propose_edit to ask for a change.');
	return lines.join('\n');
}

function renderTab(tab: ContextTab): string {
	const lines = [tab.kind === 'note' ? `Note: ${tab.path}` : `File: ${tab.path}`];
	if (tab.current) lines.push('Last focused.');
	if (tab.heading) lines.push(`Heading: ${tab.heading}`);
	const frontmatter = frontmatterText(tab.frontmatter);
	if (frontmatter) lines.push('Frontmatter:', frontmatter);
	if (tab.selection && tab.selection.length > 0) lines.push('', 'Selection:', capText(tab.selection));
	else if (tab.cursorLine !== null) lines.push('', 'Cursor:', capText(tab.cursorLine));
	return lines.join('\n');
}

function frontmatterText(frontmatter: Record<string, unknown> | null): string | null {
	if (!frontmatter) return null;
	const lines: string[] = [];
	for (const [key, value] of Object.entries(frontmatter)) {
		if (key === 'position' || value === undefined) continue;
		const rendered = renderValue(value);
		if (rendered === null) continue;
		lines.push(`${key}: ${rendered}`);
	}
	return lines.length > 0 ? lines.join('\n') : null;
}

function renderValue(value: unknown): string | null {
	if (value === null) return 'null';
	if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return String(value);
	if (Array.isArray(value)) {
		const items = value.filter((item) => typeof item === 'string' || typeof item === 'number' || typeof item === 'boolean').map((item) => String(item));
		return items.length > 0 ? items.join(', ') : null;
	}
	return null;
}
