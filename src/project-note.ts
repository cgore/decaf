// A Decaf project is one Markdown note. Frontmatter `decaf: project` marks it.
// The body is free-form. A turn looks under # Decaf for ## Brief and ## To-dos.
// Nothing here talks to Obsidian.

import { frontmatterValue, removeFrontmatterKey, setFrontmatterValue, type ApprovalMode } from './chat-format';
import { readRoots, writeRootLinks } from './roots';

export const PROJECT_CONTEXT_LIMIT = 8000;
export const PROJECT_KEY = 'decaf-project';
export const NOTE_ACCOUNT_KEY = 'decaf-note-account';
export const NOTE_MODEL_KEY = 'decaf-note-model';
export const NOTE_APPROVE_KEY = 'decaf-note-approve';
export const NOTE_ROOTS_KEY = 'decaf-note-roots';

const TASK_LINE = /^((?:>\s*)*\s*(?:[-*+]|\d+[.)])\s+\[)(.)(\]\s*)(.*)$/;
const HEADING = /^(#{1,6})\s+(.+?)\s*$/;

export interface ProjectSlice {
	text: string;
	truncated: boolean;
	brief: string;
	todos: string;
}

export interface OpenTodo {
	line: number;
	text: string;
	raw: string;
}

export function isDecafProjectMarkdown(markdown: string): boolean {
	return frontmatterValue(markdown, 'decaf') === 'project';
}

export function newProjectDocument(body = ''): string {
	const text = body.replace(/^\uFEFF/, '');
	if (/^---\n/.test(text.replace(/\r\n/g, '\n'))) {
		const adopted = adoptProjectDocument(text);
		return 'text' in adopted ? adopted.text : `---\ndecaf: project\n---\n`;
	}
	const trimmed = text.trim();
	return trimmed ? `---\ndecaf: project\n---\n\n${trimmed}\n` : '---\ndecaf: project\n---\n\n# Decaf\n\n## Brief\n\n## Decisions\n\n## To-dos\n\n';
}

export function adoptProjectDocument(markdown: string): { text: string } | { error: string } {
	const kind = frontmatterValue(markdown, 'decaf');
	if (kind && kind !== 'project') return { error: 'That note is already marked for Decaf.' };
	if (kind === 'project') return { text: markdown };
	const marked = setFrontmatterValue(markdown.includes('---') ? markdown : `---\n---\n${markdown}`, 'decaf', 'project');
	return { text: marked };
}

export function alreadyMarkedReason(markdown: string): string | null {
	const kind = frontmatterValue(markdown, 'decaf');
	if (!kind) return null;
	if (kind === 'project') return 'That note is already a Decaf project.';
	return 'That note is already marked for Decaf.';
}

export function chatProjectLink(markdown: string): string | null {
	const raw = frontmatterValue(markdown, PROJECT_KEY);
	if (!raw) return null;
	return unwrapLink(raw);
}

export function setChatProject(markdown: string, link: string | null): string {
	if (!link) return removeFrontmatterKey(markdown, PROJECT_KEY);
	return setFrontmatterValue(markdown, PROJECT_KEY, wikiLink(link));
}

export function wikiLink(target: string): string {
	const name = unwrapLink(target);
	return `[[${name}]]`;
}

export function unwrapLink(raw: string): string {
	const trimmed = raw.trim();
	const match = /^\[\[([^\]|#]+)(?:[|#][^\]]*)?\]\]$/.exec(trimmed);
	return (match?.[1] ?? trimmed).trim();
}

export function noteOnlyFlag(markdown: string, key: string): boolean {
	const value = frontmatterValue(markdown, key)?.toLowerCase();
	return value === 'true' || value === 'yes' || value === '1';
}

export function setNoteOnlyFlag(markdown: string, key: string, on: boolean): string {
	if (!on) return removeFrontmatterKey(markdown, key);
	return setFrontmatterValue(markdown, key, 'true');
}

export function storedApproval(markdown: string): ApprovalMode | null {
	const value = frontmatterValue(markdown, 'decaf-approve')?.toLowerCase();
	if (value === 'smart' || value === 'always' || value === 'ask') return value;
	return null;
}

export function writeApproval(markdown: string, mode: ApprovalMode | null): string {
	if (!mode) return removeFrontmatterKey(markdown, 'decaf-approve');
	return setFrontmatterValue(markdown, 'decaf-approve', mode);
}

export function headingSection(markdown: string, title: string): string | null {
	const body = stripFrontmatter(markdown);
	const lines = body.split(/\r?\n/);
	const range = decafRange(lines);
	if (!range) return null;
	const want = title.trim().toLowerCase();
	let start = -1;
	let level = 0;
	for (let i = range.start; i < range.end; i += 1) {
		const match = HEADING.exec(lines[i] ?? '');
		if (!match) continue;
		const foundLevel = match[1]?.length ?? 0;
		const foundTitle = (match[2] ?? '').trim().toLowerCase();
		if (start < 0) {
			if (foundTitle === want) {
				start = i + 1;
				level = foundLevel;
			}
			continue;
		}
		if (foundLevel <= level) return lines.slice(start, i).join('\n').trim();
	}
	if (start < 0) return null;
	return lines.slice(start, range.end).join('\n').trim();
}

export function openTodos(markdown: string): OpenTodo[] {
	const section = headingSection(markdown, 'To-dos');
	if (section === null) return [];
	const body = stripFrontmatter(markdown);
	const lines = body.split(/\r?\n/);
	const range = decafRange(lines);
	if (!range) return [];
	const start = sectionStart(lines, 'To-dos', range);
	if (start < 0) return [];
	const end = Math.min(sectionEnd(lines, start), range.end);
	const todos: OpenTodo[] = [];
	for (let i = start; i < end; i += 1) {
		const raw = lines[i] ?? '';
		const match = TASK_LINE.exec(raw);
		if (!match) continue;
		if ((match[2] ?? ' ') !== ' ') continue;
		todos.push({ line: i + 1, text: (match[4] ?? '').trim(), raw });
	}
	return todos;
}

export function projectTurnContext(markdown: string, limit = PROJECT_CONTEXT_LIMIT): ProjectSlice {
	const brief = headingSection(markdown, 'Brief') ?? '';
	const todos = openTodos(markdown).map((todo) => todo.raw.trimEnd()).join('\n');
	const parts: string[] = [];
	if (brief) parts.push(`Brief\n${brief}`);
	if (todos) parts.push(`Open to-dos\n${todos}`);
	const full = parts.join('\n\n');
	if (full.length <= limit) return { text: full, truncated: false, brief, todos };
	return { text: `${full.slice(0, limit)}\n[truncated]`, truncated: true, brief, todos };
}

export function toggleTodoLine(markdown: string, lineNumber: number, done: boolean): { text: string } | { error: string } {
	const newline = markdown.includes('\r\n') ? '\r\n' : '\n';
	const source = markdown.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
	const front = /^---\n[\s\S]*?\n---\n?/.exec(source);
	const offset = front ? front[0].split('\n').length - 1 : 0;
	const lines = source.split('\n');
	const index = offset + lineNumber - 1;
	const line = lines[index];
	if (line === undefined) return { error: 'That line is not in the note.' };
	const match = TASK_LINE.exec(line);
	if (!match) return { error: 'That line is not a task.' };
	lines[index] = `${match[1]}${done ? 'x' : ' '}${match[3] ?? ''}${match[4] ?? ''}`;
	const next = lines.join('\n');
	return { text: newline === '\r\n' ? next.replace(/\n/g, '\r\n') : next };
}

export function projectRootLinks(markdown: string): string[] {
	const read = readRoots(markdown);
	return read.links ?? [];
}

export function writeProjectRootLinks(markdown: string, links: readonly string[]): string {
	return writeRootLinks(markdown, links);
}

function stripFrontmatter(markdown: string): string {
	const source = markdown.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
	const match = /^---\n[\s\S]*?\n---\n?/.exec(source);
	return match ? source.slice(match[0].length) : source;
}

function decafRange(lines: string[]): { start: number; end: number } | null {
	for (let i = 0; i < lines.length; i += 1) {
		const match = HEADING.exec(lines[i] ?? '');
		if (!match) continue;
		if ((match[1]?.length ?? 0) !== 1) continue;
		if ((match[2] ?? '').trim().toLowerCase() !== 'decaf') continue;
		return { start: i + 1, end: sectionEnd(lines, i + 1) };
	}
	return null;
}

function sectionStart(lines: string[], title: string, range: { start: number; end: number }): number {
	const want = title.trim().toLowerCase();
	for (let i = range.start; i < range.end; i += 1) {
		const match = HEADING.exec(lines[i] ?? '');
		if (match && (match[2] ?? '').trim().toLowerCase() === want) return i + 1;
	}
	return -1;
}

function sectionEnd(lines: string[], start: number): number {
	const heading = HEADING.exec(lines[start - 1] ?? '');
	const level = heading?.[1]?.length ?? 2;
	for (let i = start; i < lines.length; i += 1) {
		const match = HEADING.exec(lines[i] ?? '');
		if (match && (match[1]?.length ?? 0) <= level) return i;
	}
	return lines.length;
}
