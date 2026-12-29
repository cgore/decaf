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
	services?: readonly string[];
	project?: { path: string; text: string; paths?: readonly string[] } | null;
}

export function capText(text: string, limit = CONTEXT_LIMIT): string {
	if (text.length <= limit) return text;
	return `${text.slice(0, limit)}\n[truncated]`;
}

export interface SystemPieces {
	text: string;
	intro: string;
	instructions: string;
	tools: string;
	skills: string;
	tabs: string;
}

export function systemPieces(context: SystemContext): SystemPieces {
	const intro = context.intro.trim();
	const files = context.instructions
		.filter((file) => file.text.trim().length > 0)
		.map((file) => `${file.label}\n${capText(file.text.trim())}`);
	const instructions = files.length > 0 ? ['Project instructions. A nearer file wins.', ...files].join('\n\n') : '';
	const parts = [intro];
	if (instructions) parts.push(instructions);
	parts.push(renderCard(context));
	return {
		text: parts.join('\n\n'),
		intro,
		instructions,
		tools: toolBlock(context),
		skills: skillBlock(context),
		tabs: tabBlock(context),
	};
}

export function buildSystemMessage(context: SystemContext): string {
	return systemPieces(context).text;
}

function renderCard(context: SystemContext): string {
	const lines = ['--- Attached Context ---', '', `Machine: ${context.machine}`, `Vault: ${context.vaultPath}`];
	if (context.chatPath) lines.push(`Chat: ${context.chatPath}`);
	if (context.project?.text) {
		const paths = context.project.paths && context.project.paths.length > 0 ? context.project.paths : [context.project.path];
		lines.push('');
		for (const path of paths) lines.push(`Project: ${path}`);
		lines.push(context.project.text);
	}
	lines.push('', toolBlock(context));
	const skills = skillBlock(context);
	if (skills) lines.push('', skills);
	if (context.roots.length > 0) {
		lines.push('', 'Roots:');
		for (const root of context.roots) lines.push(`- ${root.id}: ${root.path ?? 'missing'}`);
	}
	if (context.services && context.services.length > 0) {
		lines.push('', 'Mail and calendars:');
		for (const line of context.services) lines.push(line);
	}
	lines.push('', tabBlock(context), '', 'The chat transcript is the conversation, not the document.');
	lines.push('Note bodies are not attached. Use read_note to read one, and propose_edit to ask for a change.');
	return lines.join('\n');
}

function toolBlock(context: SystemContext): string {
	const lines = ['Tools:'];
	for (const tool of context.tools ?? DECAF_TOOLS) lines.push(`- ${tool.function.name}: ${tool.function.description}`);
	return lines.join('\n');
}

function skillBlock(context: SystemContext): string {
	if (context.skills.length === 0) return '';
	const lines = ['Skills:'];
	for (const skill of context.skills) lines.push(skillCatalogLine(skill));
	lines.push('Call read_skill with a skill name before following it.');
	return lines.join('\n');
}

function tabBlock(context: SystemContext): string {
	if (context.tabs.length === 0) return 'No tabs are open.';
	const lines = ['Open tabs:', ''];
	for (const tab of context.tabs) lines.push(renderTab(tab), '');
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
