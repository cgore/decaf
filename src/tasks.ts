// Tasks in one note. Nothing here talks to Obsidian.

import { soleIndex } from './note-text';

export const TASK_LIMIT = 40;

const TASK_LINE = /^((?:>\s*)*\s*(?:[-*+]|\d+[.)])\s+\[)(.)(\]\s*)(.*)$/;

export interface TaskRow {
	line: number;
	done: boolean;
	text: string;
}

export interface TaskMark {
	line: number;
	mark: string;
}

export function taskRows(lines: string[], tasks: TaskMark[]): TaskRow[] {
	const rows: TaskRow[] = [];
	for (const task of tasks) {
		if (task.line < 0 || task.line >= lines.length) continue;
		const source = lines[task.line] ?? '';
		const parsed = parseTaskLine(source);
		rows.push({
			line: task.line + 1,
			done: parsed ? parsed.done : task.mark !== ' ',
			text: parsed ? parsed.text : source.replace(/\s+/g, ' ').trim(),
		});
	}
	return rows;
}

export function formatTasks(rows: TaskRow[], limit = TASK_LIMIT): string {
	if (rows.length === 0) return 'This note has no tasks.';
	const shown = rows.slice(0, limit);
	const lines = shown.map((row) => `- ${row.done ? 'done' : 'open'} ${row.line}: ${row.text}`);
	if (rows.length > shown.length) lines.push(`${rows.length - shown.length} more tasks are not listed.`);
	return lines.join('\n');
}

export function setTaskLine(line: string, done: boolean): { text: string } | { error: string } {
	const match = TASK_LINE.exec(line);
	if (!match) return { error: 'That line is not a task.' };
	const mark = match[2] ?? ' ';
	if (done && mark !== ' ') return { error: 'That task is already done.' };
	if (!done && mark === ' ') return { error: 'That task is already open.' };
	return { text: `${match[1]}${done ? 'x' : ' '}${match[3] ?? ''}${match[4] ?? ''}` };
}

export function uniqueLineEdit(markdown: string, lineNumber: number, nextLine: string): { oldString: string; newString: string } | { error: string } {
	const lines = markdown.split('\n');
	const index = lineNumber - 1;
	if (index < 0 || index >= lines.length) return { error: 'That line is not in the note.' };
	let start = index;
	let end = index;
	for (;;) {
		const oldString = lines.slice(start, end + 1).join('\n');
		const replaced = lines.slice();
		replaced[index] = nextLine;
		const newString = replaced.slice(start, end + 1).join('\n');
		const found = soleIndex(markdown, oldString);
		if ('index' in found) return { oldString, newString };
		if (start === 0 && end === lines.length - 1) return { error: 'That line could not be matched once.' };
		if (start > 0) start -= 1;
		else end += 1;
	}
}

function parseTaskLine(line: string): { done: boolean; text: string } | null {
	const match = TASK_LINE.exec(line);
	if (!match) return null;
	return {
		done: (match[2] ?? ' ') !== ' ',
		text: (match[4] ?? '').replace(/\s+/g, ' ').trim(),
	};
}
