// Pure text helpers for reading a note and proposing replacements.
// Nothing in this file talks to Obsidian or the disk.

import path from 'path';
import { CONTEXT_LIMIT, capText } from './context';
import type { ExcalidrawAdd, ExcalidrawCreate, ExcalidrawExport } from './excalidraw';
import type { PluginChange } from './plugins';
import type { ServiceChange } from './service-account';
import type { TemplaterApply, TemplaterCreate, TemplaterInsert, TemplaterRun } from './templater';

export const CONFIG_PATH_ERROR = 'That path is inside the configuration folder.';

// `configDir` is Vault.configDir. It is usually one folder at the vault root, and a vault can rename it.
export function configFolderName(configDir: string): string {
	const root = configDir.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
	if (!root || root === '.' || root === '..') return '';
	const name = root.split('/').pop() ?? '';
	if (!name || name === '.' || name === '..') return '';
	return name;
}

export function pathInConfigDir(filePath: string, configDir: string): boolean {
	const root = configDir.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
	if (!root || root === '.' || root === '..') return false;
	const normalized = filePath.trim().replace(/\\/g, '/').replace(/^\/+/, '');
	return normalized === root || normalized.startsWith(`${root}/`);
}

export interface HeadingSection {
	text: string;
	matches: number;
	start: number;
	end: number;
}

export const HUNK_LIMIT = 20;

export interface EditHunk {
	oldString: string;
	newString: string;
}

export interface NoteEdit {
	path: string;
	oldString: string;
	newString: string;
	hunks?: EditHunk[];
}

export type TabPlace = 'left' | 'right' | 'tab';

export interface NoteCreate {
	path: string;
	content: string;
	place: TabPlace;
}

export interface TagNoteEdit {
	path: string;
	before: string;
	after: string;
	summary: string;
	files?: TagRenameFile[];
}

export interface TagRenameFile {
	path: string;
	before: string;
	after: string;
}

export interface TagRename {
	from: string;
	to: string;
	files: TagRenameFile[];
	changes?: { from: string; to: string }[];
	merges?: string[];
}

export interface TagPageFile {
	tag: string;
	path: string;
	content: string;
}

export interface TagPages {
	pages: TagPageFile[];
}

export interface PropertyReplace {
	property: string;
	from: string;
	to: string;
	files: TagRenameFile[];
}

export interface HeadingRename {
	path: string;
	from: string;
	to: string;
	files: TagRenameFile[];
}

export interface HeadingMove {
	path: string;
	heading: string;
	destination: string;
	section: string;
	files: TagRenameFile[];
}

export interface NoteAppend {
	path: string;
	where: string;
	addition: string;
	before: string;
	after: string;
}

export interface NoteProperty {
	path: string;
	summary: string;
	before: string;
	after: string;
}

export interface BookmarkEdit {
	action: 'add' | 'remove';
	path: string;
	bookmarkType: 'file' | 'folder';
}

export interface PdfSave {
	path: string;
	url: string;
}

export interface NoteMove {
	path: string;
	destination: string;
	links: number;
}

export interface NoteTrash {
	path: string;
}

export interface ImageSave {
	path: string;
	bytes: Uint8Array;
	prompt: string;
}

export type GitDanger = 'publish' | 'force-push' | 'reset' | 'clean' | 'discard';
export type GitSetupOffer = 'init' | 'none' | 'folder';

export interface GitSetup {
	kind: 'git-setup';
	rootId: string;
	folder: string;
	notePath: string | null;
	vaultSetting: boolean;
	offers: GitSetupOffer[];
}

export interface GitChange {
	kind: 'git';
	title: string;
	body: string;
	note: string;
	cwd: string;
	args: string[];
	danger: GitDanger | null;
	writes: 'allow' | 'refuse';
	editor?: boolean;
	conflicts?: boolean;
	env?: Record<string, string>;
}

export interface FileWrite {
	kind: 'file';
	title: string;
	body: string;
	note: string;
	preview: string;
	rootFolder: string;
	relative: string;
	before: string | null;
	after: string;
	hunks: EditHunk[] | null;
}

export interface ProjectChange {
	kind: 'project';
	action: 'create' | 'adopt';
	path: string;
	name: string;
	folder: string | null;
	content: string;
	preview: string;
}

export interface ChatProjectChange {
	kind: 'chat-project';
	path: string;
	projectPath: string | null;
	move: boolean;
	before: string;
	after: string;
}

export type NoteProposal = ({ kind: 'edit' } & NoteEdit) | ({ kind: 'create' } & NoteCreate) | ({ kind: 'tags' } & TagNoteEdit) | ({ kind: 'tag-rename' } & TagRename) | ({ kind: 'tag-pages' } & TagPages) | ({ kind: 'heading-rename' } & HeadingRename) | ({ kind: 'heading-move' } & HeadingMove) | ({ kind: 'append' } & NoteAppend) | ({ kind: 'property' } & NoteProperty) | ({ kind: 'property-rename' } & TagRename) | ({ kind: 'property-replace' } & PropertyReplace) | ({ kind: 'bookmark' } & BookmarkEdit) | ({ kind: 'pdf' } & PdfSave) | ({ kind: 'move' } & NoteMove) | ({ kind: 'trash' } & NoteTrash) | ({ kind: 'image' } & ImageSave) | ({ kind: 'plugin' } & PluginChange) | ({ kind: 'excalidraw-create' } & ExcalidrawCreate) | ({ kind: 'excalidraw-add' } & ExcalidrawAdd) | ({ kind: 'excalidraw-export' } & ExcalidrawExport) | ({ kind: 'templater-create' } & TemplaterCreate) | ({ kind: 'templater-apply' } & TemplaterApply) | ({ kind: 'templater-insert' } & TemplaterInsert) | ({ kind: 'templater-commands' } & TemplaterRun) | GitSetup | GitChange | FileWrite | ServiceChange | ProjectChange | ChatProjectChange;

export type { PluginChange };

export function insertAtLine(markdown: string, lineNumber: number, content: string): { oldString: string; newString: string; line: number } | { error: string } {
	if (!Number.isInteger(lineNumber) || lineNumber < 1) return { error: 'Pass a line number, starting at 1.' };
	const source = normalizeNewlines(markdown);
	const lines = source.split('\n');
	if (!source) return { error: 'That note is empty. Use append_note to add the first text.' };
	if (lineNumber > lines.length + 1) return { error: `Line ${lineNumber} is out of range. This note has ${lines.length} ${lines.length === 1 ? 'line' : 'lines'}.` };
	const addition = normalizeNewlines(content);
	if (!addition.trim()) return { error: 'Pass the text to insert.' };
	const inserted = addition.split('\n');
	const insertAt = lineNumber - 1;
	let start = Math.min(insertAt, lines.length - 1);
	let end = start;
	for (;;) {
		const oldString = lines.slice(start, end + 1).join('\n');
		const rebuilt = lines.slice();
		rebuilt.splice(insertAt, 0, ...inserted);
		const newString = rebuilt.slice(start, end + inserted.length + 1).join('\n');
		const found = soleIndex(source, oldString);
		if (oldString && 'index' in found) return { oldString, newString, line: lineNumber };
		if (start === 0 && end === lines.length - 1) return { error: 'That line could not be matched once.' };
		if (start > 0) start -= 1;
		else end += 1;
	}
}

export function appendNoteText(markdown: string, addition: string, heading: string | null): { text: string; where: string } | { error: string } {
	const extra = normalizeNewlines(addition).trim();
	if (!extra) return { error: 'Pass the text to append.' };
	const text = normalizeNewlines(markdown);
	if (!heading || !heading.trim()) return { text: `${joinBlock(text, extra)}\n`, where: 'the end of the note' };
	const section = sectionUnderHeading(text, heading);
	if (!section) return { error: `No heading "${heading.trim()}".` };
	if (section.matches > 1) return { error: 'That heading appears more than once.' };
	const lines = text.split('\n');
	const inserted = joinBlock(section.text, extra).split('\n');
	const next = [...lines.slice(0, section.start), ...inserted, ...lines.slice(section.end)].join('\n');
	const title = section.text.split('\n')[0]?.replace(/^#{1,6}\s+/, '').trim() || heading.trim();
	return { text: next, where: `under ${title}` };
}

function joinBlock(existing: string, addition: string): string {
	const base = existing.replace(/\s+$/, '');
	if (!base) return addition;
	return `${base}\n\n${addition}`;
}

export function normalizeNewlines(text: string): string {
	return text.replace(/\r\n/g, '\n');
}

export function cleanNotePath(raw: string): string {
	let text = raw.trim();
	if (text.startsWith('[[') && text.endsWith(']]')) {
		text = text.slice(2, -2);
		const pipe = text.indexOf('|');
		if (pipe >= 0) text = text.slice(0, pipe);
		const hash = text.indexOf('#');
		if (hash >= 0) text = text.slice(0, hash);
		text = text.trim();
	}
	return text.replace(/\\/g, '/').replace(/^\.\//, '');
}

export function headingTitle(raw: string): { title: string } | { error: string } {
	const title = raw.trim().replace(/^#+\s*/, '').replace(/\s+/g, ' ').trim();
	if (!title) return { error: 'Name a heading.' };
	if (/[#[\]|]/.test(title)) return { error: 'A heading cannot contain those characters.' };
	return { title };
}

export function replaceHeading(markdown: string, from: string, to: string): { text: string } | { error: string } {
	const source = headingTitle(from);
	if ('error' in source) return source;
	const target = headingTitle(to);
	if ('error' in target) return target;
	if (source.title === target.title) return { error: 'Those are the same heading.' };
	const wanted = source.title.toLowerCase();
	const lines = normalizeNewlines(markdown).split('\n');
	const hits: number[] = [];
	for (let index = 0; index < lines.length; index += 1) {
		const parsed = parseHeading(lines[index] ?? '');
		if (parsed && parsed.text.toLowerCase() === wanted) hits.push(index);
	}
	const index = hits[0];
	if (index === undefined) return { error: `No heading "${source.title}".` };
	if (hits.length > 1) return { error: 'That heading appears more than once.' };
	const match = /^(\s{0,3})(#{1,6})\s+/.exec(lines[index] ?? '');
	if (!match) return { error: `No heading "${source.title}".` };
	lines[index] = `${match[1] ?? ''}${match[2] ?? ''} ${target.title}`;
	return { text: lines.join('\n') };
}

export function moveHeadingSection(markdown: string, heading: string, link: string): { text: string; section: string } | { error: string } {
	const found = sectionUnderHeading(markdown, heading);
	if (!found) return { error: `No heading "${heading.trim()}".` };
	if (found.matches > 1) return { error: 'That heading appears more than once.' };
	if (!link.trim()) return { error: 'Pass the link that stays in the note.' };
	const lines = normalizeNewlines(markdown).split('\n');
	const next = [...lines.slice(0, found.start), link, ...lines.slice(found.end)];
	const section = found.text.endsWith('\n') ? found.text : `${found.text}\n`;
	return { text: next.join('\n'), section };
}

export function sectionUnderHeading(markdown: string, heading: string, includeChildren = true): HeadingSection | null {
	const wanted = headingLabel(heading);
	if (!wanted) return null;
	const lines = normalizeNewlines(markdown).split('\n');
	const hits: { index: number; level: number }[] = [];
	for (let index = 0; index < lines.length; index += 1) {
		const parsed = parseHeading(lines[index] ?? '');
		if (parsed && parsed.text.toLowerCase() === wanted) hits.push({ index, level: parsed.level });
	}
	const first = hits[0];
	if (!first) return null;
	let end = lines.length;
	for (let index = first.index + 1; index < lines.length; index += 1) {
		const parsed = parseHeading(lines[index] ?? '');
		if (!parsed) continue;
		if (includeChildren && parsed.level > first.level) continue;
		end = index;
		break;
	}
	return { text: lines.slice(first.index, end).join('\n'), matches: hits.length, start: first.index, end };
}

export interface HeadingRow {
	level: number;
	heading: string;
}

export const HEADING_LIMIT = 40;

export function formatHeadings(rows: HeadingRow[], limit = HEADING_LIMIT): string {
	if (rows.length === 0) return 'This note has no headings.';
	const shown = rows.slice(0, limit);
	const lines = shown.map((row) => `- ${'#'.repeat(Math.min(6, Math.max(1, row.level)))} ${row.heading}`);
	if (rows.length > shown.length) lines.push(`${rows.length - shown.length} more headings are not listed.`);
	return lines.join('\n');
}

export function headingList(markdown: string, limit = 40): string {
	const found: string[] = [];
	for (const line of normalizeNewlines(markdown).split('\n')) {
		const parsed = parseHeading(line);
		if (!parsed) continue;
		found.push(`${'#'.repeat(parsed.level)} ${parsed.text}`);
		if (found.length >= limit) break;
	}
	if (found.length === 0) return 'This note has no headings.';
	return `Headings:\n${found.map((item) => `- ${item}`).join('\n')}`;
}

// A heading argument reads that section. A long note with no heading, but a
// heading from the open tab, reads that section instead of the start of the file.
export function formatRead(text: string, heading: string | null, hinted: boolean, limit = CONTEXT_LIMIT, includeChildren = true): string {
	const body = normalizeNewlines(text);
	if (!heading) {
		if (body.length <= limit) return body;
		return `${capText(body, limit)}\n\nThe note was truncated.\n${headingList(body)}`;
	}
	const section = sectionUnderHeading(body, heading, includeChildren);
	if (!section) return `No heading "${heading}".\n${headingList(body)}`;
	const notes: string[] = [];
	if (hinted) notes.push(`The note is longer than ${limit} characters. This is the section under "${heading}".`);
	if (section.matches > 1) notes.push(`This heading appears ${section.matches} times. This is the first.`);
	if (!includeChildren) notes.push('Child sections are left out.');
	let slice = section.text;
	if (slice.length > limit) {
		slice = capText(slice, limit);
		notes.push('The section was truncated.');
	}
	return notes.length > 0 ? `${notes.join('\n')}\n\n${slice}` : slice;
}

export function locateOnce(value: string, needle: string): { start: number; end: number } | null {
	const direct = soleIndex(value, needle);
	if ('index' in direct) return { start: direct.index, end: direct.index + needle.length };
	if (!value.includes('\r\n') || needle.includes('\r')) return null;
	const normalized = soleIndex(normalizeNewlines(value), needle);
	if (!('index' in normalized)) return null;
	return { start: rawOffset(value, normalized.index), end: rawOffset(value, normalized.index + needle.length) };
}

function rawOffset(value: string, normalizedIndex: number): number {
	let seen = 0;
	for (let index = 0; index < value.length; index += 1) {
		if (seen === normalizedIndex) return index;
		if (value.charCodeAt(index) === 13 && value.charCodeAt(index + 1) === 10) continue;
		seen += 1;
	}
	return value.length;
}

export function soleIndex(haystack: string, needle: string): { index: number } | { error: 'empty' | 'missing' | 'ambiguous' } {
	if (!needle) return { error: 'empty' };
	const first = haystack.indexOf(needle);
	if (first < 0) return { error: 'missing' };
	if (haystack.indexOf(needle, first + needle.length) >= 0) return { error: 'ambiguous' };
	return { index: first };
}

function isUnknownList(value: unknown): value is readonly unknown[] {
	return Array.isArray(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function readHunkList(value: unknown): EditHunk[] | { error: string } | null {
	if (value === undefined) return null;
	if (!isUnknownList(value)) return { error: 'hunks must be a list of passages.' };
	if (value.length === 0) return { error: 'Pass at least one passage in hunks.' };
	if (value.length > HUNK_LIMIT) return { error: `An edit can hold ${HUNK_LIMIT} passages.` };
	const hunks: EditHunk[] = [];
	for (const item of value) {
		if (!isRecord(item)) return { error: 'Each hunk needs old_string and new_string.' };
		const oldString = ownString(item, 'old_string');
		const newString = ownString(item, 'new_string');
		if (oldString === null || newString === null) return { error: 'Each hunk needs old_string and new_string.' };
		hunks.push({ oldString: normalizeNewlines(oldString), newString: normalizeNewlines(newString) });
	}
	return hunks;
}

interface PlannedHunk extends EditHunk {
	start: number;
	end: number;
	index: number;
}

// Each passage is matched in the original text. Overlapping passages are refused.
export function planHunks(text: string, hunks: readonly EditHunk[], path = 'the note'): { hunks: PlannedHunk[] } | { error: string } {
	if (hunks.length === 0) return { error: 'Pass at least one passage.' };
	if (hunks.length > HUNK_LIMIT) return { error: `An edit can hold ${HUNK_LIMIT} passages.` };
	const several = hunks.length > 1;
	const planned: PlannedHunk[] = [];
	for (let index = 0; index < hunks.length; index += 1) {
		const hunk = hunks[index];
		if (!hunk) return { error: 'A passage is missing.' };
		const label = several ? `Passage ${index + 1}` : 'That passage';
		if (!hunk.oldString) {
			return { error: several ? `${label} is empty. Include the text to replace.` : 'old_string is empty. Include the passage to replace.' };
		}
		if (hunk.oldString === hunk.newString) {
			return { error: several ? `${label} does not change the note.` : 'old_string and new_string are the same.' };
		}
		const found = locateOnce(text, hunk.oldString);
		if (!found) {
			const reason = soleIndex(normalizeNewlines(text), hunk.oldString);
			if ('error' in reason && reason.error === 'ambiguous') {
				return { error: several
					? `${label} appears more than once in ${path}. Include more surrounding text so it matches once.`
					: `That passage appears more than once in ${path}. Include more surrounding text so it matches once.` };
			}
			return { error: several
				? `${label} is not in ${path}. Read the note and pass the exact text.`
				: `That passage is not in ${path}. Read the note and pass the exact text.` };
		}
		planned.push({ oldString: hunk.oldString, newString: hunk.newString, start: found.start, end: found.end, index });
	}
	const ordered = [...planned].sort((left, right) => left.start - right.start);
	for (let index = 1; index < ordered.length; index += 1) {
		const previous = ordered[index - 1];
		const current = ordered[index];
		if (!previous || !current || current.start >= previous.end) continue;
		const left = Math.min(previous.index, current.index) + 1;
		const right = Math.max(previous.index, current.index) + 1;
		return { error: `Passage ${left} and passage ${right} overlap. Give each one its own surrounding text.` };
	}
	return { hunks: planned };
}

export function passagesChanged(count: number): string {
	return count > 1
		? 'The note changed, so those passages are no longer there once.'
		: 'The note changed, so that passage is no longer there once.';
}

// Place every passage. A later passage may use text an earlier one just wrote.
// A passage an earlier edit only moved is applied in its new place.
// `avoid` holds text inserted by an earlier edit, so a copied passage is not the match.
export function settleHunks(value: string, hunks: readonly EditHunk[], path = 'the note', avoid: readonly string[] = []): { text: string } | { error: string } {
	const ready = hunks.map((hunk) => ({ oldString: normalizeNewlines(hunk.oldString), newString: normalizeNewlines(hunk.newString) }));
	const rejected = rejectHunk(ready);
	if (rejected) return { error: rejected };
	const windows = value.includes('\r\n');
	const text = normalizeNewlines(value);
	const strict = planHunks(text, ready, path);
	if (!('error' in strict)) return { text: restyle(applyPlanned(text, strict.hunks), windows) };
	const sequential = applySequentially(text, ready, avoid.map((phrase) => normalizeNewlines(phrase)));
	if (sequential !== null) return { text: restyle(sequential, windows) };
	const longer = ready
		.map((hunk, index) => ({ hunk, index }))
		.sort((left, right) => right.hunk.oldString.length - left.hunk.oldString.length || left.index - right.index)
		.map((item) => item.hunk);
	if (longer.some((hunk, index) => hunk !== ready[index])) {
		const again = applySequentially(text, longer, avoid.map((phrase) => normalizeNewlines(phrase)));
		if (again !== null) return { text: restyle(again, windows) };
	}
	return strict;
}

export function applyHunks(value: string, hunks: readonly EditHunk[], avoid: readonly string[] = []): string {
	const settled = settleHunks(value, hunks, 'the note', avoid);
	if ('error' in settled) throw new Error(passagesChanged(hunks.length));
	return settled.text;
}

export interface TextEdit {
	start: number;
	end: number;
	text: string;
}

// Ranges that turn `before` into `after`. They do not overlap.
export function replacementEdits(before: string, after: string): TextEdit[] {
	if (before === after) return [];
	const ranges = lineEdits(before, after).filter((range) => before.slice(range.start, range.end) !== range.text);
	if (ranges.length > 0 && spliceRanges(before, ranges) === after) return ranges;
	return [{ start: 0, end: before.length, text: after }];
}

function rejectHunk(hunks: readonly EditHunk[]): string | null {
	if (hunks.length === 0) return 'Pass at least one passage.';
	if (hunks.length > HUNK_LIMIT) return `An edit can hold ${HUNK_LIMIT} passages.`;
	const several = hunks.length > 1;
	for (let index = 0; index < hunks.length; index += 1) {
		const hunk = hunks[index];
		if (!hunk) return 'A passage is missing.';
		const label = several ? `Passage ${index + 1}` : 'That passage';
		if (!hunk.oldString) return several ? `${label} is empty. Include the text to replace.` : 'old_string is empty. Include the passage to replace.';
		if (hunk.oldString === hunk.newString) return several ? `${label} does not change the note.` : 'old_string and new_string are the same.';
	}
	return null;
}

function restyle(text: string, windows: boolean): string {
	return windows ? text.replace(/\n/g, '\r\n') : text;
}

function applyPlanned(text: string, hunks: readonly PlannedHunk[]): string {
	const ordered = [...hunks].sort((left, right) => right.start - left.start);
	let next = text;
	for (const hunk of ordered) next = next.slice(0, hunk.start) + hunk.newString + next.slice(hunk.end);
	return next;
}

interface Span {
	start: number;
	end: number;
}

function applySequentially(text: string, hunks: readonly EditHunk[], avoid: readonly string[]): string | null {
	let current = text;
	let blocked = blockPhrases(current, avoid);
	for (const hunk of hunks) {
		const placed = placeHunk(current, hunk, blocked);
		if (placed === 'skip') continue;
		if (!placed) return null;
		current = placed.text;
		blocked = placed.blocked;
	}
	return current;
}

function placeHunk(text: string, hunk: EditHunk, blocked: Span[]): { text: string; blocked: Span[] } | 'skip' | null {
	const exact = uniqueMatch(text, hunk.oldString, blocked);
	if (exact === 'ambiguous') return null;
	if (exact) return spliceSpan(text, exact, hunk.newString, blocked);
	const loose = uniqueLoose(text, hunk.oldString, blocked);
	if (loose === 'ambiguous') return null;
	if (loose) return spliceSpan(text, loose, hunk.newString, blocked);
	return transplant(text, hunk.oldString, hunk.newString, blocked);
}

function transplant(text: string, before: string, after: string, blocked: Span[]): { text: string; blocked: Span[] } | 'skip' | null {
	const oldLines = before.split('\n');
	const newLines = after.split('\n');
	const regions = lineRegions(oldLines, newLines);
	if (regions.length === 0) return 'skip';
	const ranges: TextEdit[] = [];
	for (const region of regions) {
		const located = locateRegion(text, oldLines, newLines, region, blocked);
		if (located === 'skip') continue;
		if (!located) return null;
		ranges.push(located);
	}
	if (ranges.length === 0) return 'skip';
	ranges.sort((left, right) => left.start - right.start);
	for (let index = 1; index < ranges.length; index += 1) {
		const previous = ranges[index - 1];
		const current = ranges[index];
		if (previous && current && current.start < previous.end) return null;
	}
	let next = text;
	let shifted = blocked.map((span) => ({ ...span }));
	const inserted: Span[] = [];
	for (let index = ranges.length - 1; index >= 0; index -= 1) {
		const range = ranges[index];
		if (!range) continue;
		next = next.slice(0, range.start) + range.text + next.slice(range.end);
		const delta = range.text.length - (range.end - range.start);
		shifted = shifted.flatMap((span) => {
			if (span.end <= range.start) return [span];
			if (span.start >= range.end) return [{ start: span.start + delta, end: span.end + delta }];
			return [];
		});
		for (const span of inserted) {
			if (span.start >= range.end) {
				span.start += delta;
				span.end += delta;
			}
		}
		if (range.text.length > 0) inserted.push({ start: range.start, end: range.start + range.text.length });
	}
	return { text: next, blocked: [...shifted, ...inserted] };
}

function locateRegion(text: string, oldLines: string[], newLines: string[], region: LineRegion, blocked: readonly Span[]): TextEdit | 'skip' | null {
	let oldLo = region.oldStart;
	let oldHi = region.oldEnd;
	let newLo = region.newStart;
	let newHi = region.newEnd;
	for (let pad = 0; pad <= 4; pad += 1) {
		if (pad > 0) {
			const canLeft = oldLo > 0 && newLo > 0 && oldLines[oldLo - 1] === newLines[newLo - 1];
			const canRight = oldHi < oldLines.length && newHi < newLines.length && oldLines[oldHi] === newLines[newHi];
			if (!canLeft && !canRight) break;
			if (canLeft) {
				oldLo -= 1;
				newLo -= 1;
			}
			if (canRight) {
				oldHi += 1;
				newHi += 1;
			}
		}
		const needle = regionText(oldLines, oldLo, oldHi);
		const replacement = regionText(newLines, newLo, newHi);
		if (!needle || needle === replacement) continue;
		const exact = uniqueMatch(text, needle, blocked);
		if (exact && exact !== 'ambiguous') return { start: exact.start, end: exact.end, text: replacement };
		if (exact !== 'ambiguous') {
			const loose = uniqueLoose(text, needle, blocked);
			if (loose && loose !== 'ambiguous') return { start: loose.start, end: loose.end, text: replacement };
		}
		if (pad === 0 && replacement) {
			const already = uniqueMatch(text, replacement, blocked);
			if (already && already !== 'ambiguous') return 'skip';
		}
		if (pad === 0 && !replacement && uniqueMatch(text, needle, []) === null) return 'skip';
	}
	return null;
}

interface LineRegion {
	oldStart: number;
	oldEnd: number;
	newStart: number;
	newEnd: number;
}

function lineRegions(before: string[], after: string[]): LineRegion[] {
	const regions: LineRegion[] = [];
	const stack: Array<[number, number, number, number]> = [[0, before.length, 0, after.length]];
	while (stack.length > 0) {
		const frame = stack.pop();
		if (!frame) break;
		let [b0, b1, a0, a1] = frame;
		while (b0 < b1 && a0 < a1 && before[b0] === after[a0]) {
			b0 += 1;
			a0 += 1;
		}
		while (b0 < b1 && a0 < a1 && before[b1 - 1] === after[a1 - 1]) {
			b1 -= 1;
			a1 -= 1;
		}
		if (b0 === b1 && a0 === a1) continue;
		const wide = b1 - b0 > 2500 || a1 - a0 > 2500;
		const split = wide ? null : uniqueAnchor(before, after, b0, b1, a0, a1);
		if (!split) {
			regions.push({ oldStart: b0, oldEnd: b1, newStart: a0, newEnd: a1 });
			continue;
		}
		stack.push([split.before + 1, b1, split.after + 1, a1]);
		stack.push([b0, split.before, a0, split.after]);
	}
	regions.sort((left, right) => left.oldStart - right.oldStart || left.newStart - right.newStart);
	return regions;
}

function uniqueAnchor(before: string[], after: string[], b0: number, b1: number, a0: number, a1: number): { before: number; after: number } | null {
	const beforeCount = new Map<string, number>();
	for (let index = b0; index < b1; index += 1) beforeCount.set(before[index] ?? '', (beforeCount.get(before[index] ?? '') ?? 0) + 1);
	const afterCount = new Map<string, number>();
	for (let index = a0; index < a1; index += 1) afterCount.set(after[index] ?? '', (afterCount.get(after[index] ?? '') ?? 0) + 1);
	const beforeAt = new Map<string, number>();
	for (let index = b0; index < b1; index += 1) {
		const line = before[index] ?? '';
		if (beforeCount.get(line) !== 1 || afterCount.get(line) !== 1 || beforeAt.has(line)) continue;
		beforeAt.set(line, index);
	}
	for (let index = a0; index < a1; index += 1) {
		const at = beforeAt.get(after[index] ?? '');
		if (at !== undefined) return { before: at, after: index };
	}
	return null;
}

function regionText(lines: readonly string[], start: number, end: number): string {
	if (start >= end) return '';
	const core = lines.slice(start, end).join('\n');
	return end < lines.length ? `${core}\n` : core;
}

function lineEdits(before: string, after: string): TextEdit[] {
	const oldLines = before.split('\n');
	const newLines = after.split('\n');
	const starts = lineStarts(before);
	return lineRegions(oldLines, newLines).map((region) => ({
		start: starts[region.oldStart] ?? before.length,
		end: region.oldEnd >= oldLines.length ? before.length : (starts[region.oldEnd] ?? before.length),
		text: regionText(newLines, region.newStart, region.newEnd),
	}));
}

function spliceRanges(text: string, ranges: readonly TextEdit[]): string {
	const ordered = [...ranges].sort((left, right) => right.start - left.start);
	let next = text;
	for (const range of ordered) next = next.slice(0, range.start) + range.text + next.slice(range.end);
	return next;
}

function spliceSpan(text: string, span: Span, inserted: string, blocked: readonly Span[]): { text: string; blocked: Span[] } {
	const next = text.slice(0, span.start) + inserted + text.slice(span.end);
	const delta = inserted.length - (span.end - span.start);
	const shifted: Span[] = [];
	for (const block of blocked) {
		if (block.end <= span.start) shifted.push(block);
		else if (block.start >= span.end) shifted.push({ start: block.start + delta, end: block.end + delta });
	}
	if (inserted.length > 0) shifted.push({ start: span.start, end: span.start + inserted.length });
	return { text: next, blocked: shifted };
}

function blockPhrases(text: string, phrases: readonly string[]): Span[] {
	const spans: Span[] = [];
	for (const phrase of phrases) {
		if (phrase.length < 8) continue;
		let from = 0;
		while (from < text.length) {
			const at = text.indexOf(phrase, from);
			if (at < 0) break;
			spans.push({ start: at, end: at + phrase.length });
			from = at + phrase.length;
		}
	}
	return spans;
}

function uniqueMatch(text: string, needle: string, blocked: readonly Span[]): Span | 'ambiguous' | null {
	const hits = findMatches(text, needle);
	if (hits.length === 0) return null;
	const open = hits.filter((hit) => !covered(hit, blocked));
	const choice = open.length > 0 ? open : hits;
	if (choice.length > 1) return 'ambiguous';
	return choice[0] ?? null;
}

function findMatches(text: string, needle: string): Span[] {
	if (!needle) return [];
	const hits: Span[] = [];
	let from = 0;
	while (from < text.length) {
		const at = text.indexOf(needle, from);
		if (at < 0) break;
		hits.push({ start: at, end: at + needle.length });
		from = at + 1;
	}
	return hits;
}

function covered(match: Span, blocked: readonly Span[]): boolean {
	return blocked.some((span) => match.start >= span.start && match.end <= span.end);
}

function uniqueLoose(text: string, needle: string, blocked: readonly Span[]): Span | 'ambiguous' | null {
	const includeFinalNewline = needle.endsWith('\n');
	const parts = needle.split('\n').map((line) => line.trimEnd());
	const content = includeFinalNewline ? parts.slice(0, -1) : parts;
	if (content.length === 0 || content.every((line) => line.length === 0)) return null;
	const lines = text.split('\n').map((line) => line.trimEnd());
	const starts = lineStarts(text);
	const hits: Span[] = [];
	for (let start = 0; start + content.length <= lines.length; start += 1) {
		let same = true;
		for (let offset = 0; offset < content.length; offset += 1) {
			if (lines[start + offset] !== content[offset]) {
				same = false;
				break;
			}
		}
		if (!same) continue;
		hits.push(looseSpan(text, starts, start, content.length, includeFinalNewline));
	}
	if (hits.length === 0) return null;
	const open = hits.filter((hit) => !covered(hit, blocked));
	const choice = open.length > 0 ? open : hits;
	if (choice.length > 1) return 'ambiguous';
	return choice[0] ?? null;
}

function looseSpan(text: string, starts: readonly number[], startLine: number, lineCount: number, includeFinalNewline: boolean): Span {
	const start = starts[startLine] ?? text.length;
	const afterLine = startLine + lineCount;
	const after = afterLine < starts.length ? (starts[afterLine] ?? text.length) : text.length;
	if (!includeFinalNewline && after > start && text.charCodeAt(after - 1) === 10) return { start, end: after - 1 };
	return { start, end: after };
}

function lineStarts(text: string): number[] {
	const starts = [0];
	for (let index = 0; index < text.length; index += 1) {
		if (text.charCodeAt(index) === 10) starts.push(index + 1);
	}
	return starts;
}

function ownString(item: Record<string, unknown>, key: string): string | null {
	if (!Object.prototype.hasOwnProperty.call(item, key)) return null;
	const found = item[key];
	return typeof found === 'string' ? found : null;
}

export function offsetToPosition(text: string, offset: number): { line: number; ch: number } {
	const clamped = Math.max(0, Math.min(offset, text.length));
	let line = 0;
	let start = 0;
	for (let index = 0; index < clamped; index += 1) {
		if (text.charCodeAt(index) === 10) {
			line += 1;
			start = index + 1;
		}
	}
	return { line, ch: clamped - start };
}

export function lineExcerpt(text: string, index: number): { line: number; text: string } {
	const source = normalizeNewlines(text);
	const at = Math.max(0, Math.min(index, source.length));
	const lineStart = source.lastIndexOf('\n', at - 1) + 1;
	const next = source.indexOf('\n', at);
	const lineEnd = next < 0 ? source.length : next;
	const line = source.slice(0, lineStart).split('\n').length;
	const raw = source.slice(lineStart, lineEnd);
	const trimmedStart = raw.length - raw.trimStart().length;
	let excerpt = raw.trim();
	if (excerpt.length > 200) {
		const local = Math.max(0, at - lineStart - trimmedStart);
		const from = Math.max(0, local - 60);
		const slice = excerpt.slice(from, from + 160);
		excerpt = `${from > 0 ? '…' : ''}${slice}${from + 160 < excerpt.length ? '…' : ''}`;
	}
	return { line, text: excerpt };
}

export function movePath(raw: string, sourceExtension: string, configDir: string): { path: string } | { error: string } {
	const cleaned = cleanNotePath(raw).replace(/\/+$/, '');
	if (!cleaned) return { error: 'Name the new path.' };
	if (path.win32.isAbsolute(cleaned) || path.posix.isAbsolute(cleaned)) return { error: 'Name a path inside the vault.' };
	const parts = cleaned.split('/').filter((part) => part.length > 0);
	if (parts.length === 0 || parts.some((part) => part === '.' || part === '..')) return { error: 'That path is outside the vault.' };
	if (pathInConfigDir(parts.join('/'), configDir)) return { error: CONFIG_PATH_ERROR };
	const name = parts[parts.length - 1] ?? '';
	if (sourceExtension && !name.includes('.')) parts[parts.length - 1] = `${name}.${sourceExtension}`;
	return { path: parts.join('/') };
}

export function incomingLinkCount(notePath: string, links: readonly { source: string; destination: string }[], configDir: string): number {
	const sources = new Set<string>();
	for (const link of links) {
		if (!link.source || link.source === notePath || link.destination !== notePath) continue;
		if (pathInConfigDir(link.source, configDir)) continue;
		sources.add(link.source);
	}
	return sources.size;
}

export function noteCreatePath(raw: string, configDir: string): { path: string } | { error: string } {
	const cleaned = cleanNotePath(raw);
	if (!cleaned) return { error: 'Name a note.' };
	if (path.win32.isAbsolute(cleaned) || path.posix.isAbsolute(cleaned)) return { error: 'Name a path inside the vault.' };
	const parts = cleaned.split('/').filter((part) => part.length > 0);
	if (parts.length === 0 || parts.some((part) => part === '.' || part === '..')) return { error: 'That path is outside the vault.' };
	if (pathInConfigDir(parts.join('/'), configDir)) return { error: CONFIG_PATH_ERROR };
	let note = parts.join('/');
	if (!note.toLowerCase().endsWith('.md')) note += '.md';
	return { path: note };
}

export function baseCreatePath(raw: string, configDir: string): { path: string } | { error: string } {
	const cleaned = cleanNotePath(raw);
	if (!cleaned) return { error: 'Name a base.' };
	if (path.win32.isAbsolute(cleaned) || path.posix.isAbsolute(cleaned)) return { error: 'Name a path inside the vault.' };
	const parts = cleaned.split('/').filter((part) => part.length > 0);
	if (parts.length === 0 || parts.some((part) => part === '.' || part === '..')) return { error: 'That path is outside the vault.' };
	if (pathInConfigDir(parts.join('/'), configDir)) return { error: CONFIG_PATH_ERROR };
	const note = parts.join('/');
	const file = parts[parts.length - 1] ?? '';
	const dot = file.lastIndexOf('.');
	const ext = dot > 0 ? file.slice(dot).toLowerCase() : '';
	if (ext === '.base') return { path: note };
	if (ext) return { error: 'A base path ends in .base.' };
	return { path: `${note}.base` };
}

export function pdfSavePath(raw: string, configDir: string): { path: string } | { error: string } {
	const cleaned = cleanNotePath(raw);
	if (!cleaned) return { error: 'Name a PDF.' };
	if (path.win32.isAbsolute(cleaned) || path.posix.isAbsolute(cleaned)) return { error: 'Name a path inside the vault.' };
	const parts = cleaned.split('/').filter((part) => part.length > 0);
	if (parts.length === 0 || parts.some((part) => part === '.' || part === '..')) return { error: 'That path is outside the vault.' };
	if (pathInConfigDir(parts.join('/'), configDir)) return { error: CONFIG_PATH_ERROR };
	const note = parts.join('/');
	if (!note.toLowerCase().endsWith('.pdf')) return { error: 'The vault path must end in .pdf.' };
	return { path: note };
}

export function tabPlace(value: string | null): TabPlace | { error: string } {
	const text = (value ?? '').trim().toLowerCase();
	if (!text) return 'tab';
	if (text === 'left' || text === 'right' || text === 'tab') return text;
	return { error: 'place is left, right, or tab.' };
}

export function editPreview(edit: NoteEdit, limit = 1500): { before: string; after: string } {
	return {
		before: edit.oldString.length > 0 ? clipMiddle(edit.oldString, limit) : '',
		after: edit.newString.length > 0 ? clipMiddle(edit.newString, limit) : '',
	};
}

export function createPreview(content: string, limit = 1500): string {
	return content.length > 0 ? clipMiddle(content, limit) : '';
}

export function resolveInside(root: string, input: string): string | null {
	const base = path.resolve(root);
	const target = path.isAbsolute(input) ? path.resolve(input) : path.resolve(base, input);
	const relative = path.relative(base, target);
	if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) return null;
	return target;
}

function clipMiddle(text: string, limit: number): string {
	if (text.length <= limit) return text;
	const half = Math.floor(limit / 2);
	return `${text.slice(0, half)}\n…\n${text.slice(text.length - half)}`;
}

function headingLabel(heading: string): string {
	const trimmed = heading.trim();
	if (!trimmed) return '';
	const parsed = parseHeading(trimmed.startsWith('#') ? trimmed : `# ${trimmed}`);
	return (parsed?.text ?? trimmed.replace(/^#+\s*/, '')).trim().toLowerCase();
}

function parseHeading(line: string): { level: number; text: string } | null {
	const match = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line.trim());
	if (!match) return null;
	const marks = match[1];
	const text = (match[2] ?? '').trim();
	if (!marks || !text) return null;
	return { level: marks.length, text };
}
