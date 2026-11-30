// Turns PDF.js text, outline, and annotation data into a reply. No Obsidian imports.

export const PDF_SAVE_LIMIT = 8_000_000;
export const PDF_SEARCH_PAGES = 30;
export const PDF_SEARCH_FILES = 20;

const OUTLINE_CAP = 80;
const MARK_CAP = 40;
const Y_BAND = 2;

export interface PdfTextItem {
	str: string;
	x: number;
	y: number;
	width: number;
	height: number;
	hasEOL: boolean;
}

export interface PdfOutlineNode {
	title: string;
	page: number | null;
	children: PdfOutlineNode[];
}

export interface PdfPageText {
	number: number;
	label: string;
	text: string;
}

export interface PdfMark {
	page: number;
	kind: string;
	quote: string;
	note: string;
}

export interface PdfDocument {
	pageCount: number;
	title: string;
	author: string;
	outline: PdfOutlineNode[];
	pages: PdfPageText[];
	marks: PdfMark[];
	focused: boolean;
}

export interface PdfSearchHit {
	page: number;
	excerpt: string;
}

export function isPdfBytes(bytes: Uint8Array): boolean {
	return bytes.length >= 5 && bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46 && bytes[4] === 0x2d;
}

export function parsePdfPage(value: unknown): number | null | 'bad' {
	if (value === undefined || value === null || value === '') return null;
	const number = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) : Number.NaN;
	if (!Number.isInteger(number) || number < 1) return 'bad';
	return number;
}

export function textFromItems(items: readonly PdfTextItem[]): string {
	const visible = items.filter((item) => item.str.length > 0);
	const sorted = visible.slice().sort((left, right) => right.y - left.y || left.x - right.x);
	const lines: string[] = [];
	let lineY = 0;
	let parts: PdfTextItem[] = [];
	const flush = () => {
		if (parts.length === 0) return;
		let text = '';
		let end = 0;
		for (const part of parts) {
			const gap = text.length > 0 && part.x > end + 1 && !text.endsWith(' ') && !part.str.startsWith(' ');
			if (gap) text += ' ';
			text += part.str;
			end = Math.max(end, part.x + Math.max(part.width, 0));
		}
		const trimmed = text.replace(/[ \t]+$/u, '');
		if (trimmed.length > 0) lines.push(trimmed);
		parts = [];
	};
	for (const item of sorted) {
		if (parts.length > 0 && Math.abs(item.y - lineY) > Y_BAND) flush();
		if (parts.length === 0) lineY = item.y;
		parts.push(item);
		if (item.hasEOL) flush();
	}
	flush();
	return lines.join('\n').trim();
}

export function quoteFromItems(items: readonly PdfTextItem[], quads: readonly number[]): string {
	const boxes = quadBoxes(quads);
	if (boxes.length === 0) return '';
	const matched = items.filter((item) => item.str.trim() && boxes.some((box) => overlaps(itemBox(item), box)));
	return textFromItems(matched).replace(/\s+/g, ' ').trim();
}

export function findOutlinePage(nodes: readonly PdfOutlineNode[], heading: string): { found: boolean; page: number | null } {
	const want = heading.trim().replace(/^#+\s*/u, '').toLowerCase();
	if (!want) return { found: false, page: null };
	const walk = (list: readonly PdfOutlineNode[]): { found: boolean; page: number | null } | null => {
		for (const node of list) {
			if (node.title.trim().toLowerCase() === want) return { found: true, page: node.page };
			const child = walk(node.children);
			if (child) return child;
		}
		return null;
	};
	return walk(nodes) ?? { found: false, page: null };
}

export function formatOutline(nodes: readonly PdfOutlineNode[]): string {
	const lines: string[] = [];
	let hidden = 0;
	const walk = (list: readonly PdfOutlineNode[], depth: number) => {
		for (const node of list) {
			const title = node.title.trim();
			if (!title) {
				walk(node.children, depth);
				continue;
			}
			if (lines.length >= OUTLINE_CAP) {
				hidden += 1;
				walk(node.children, depth + 1);
				continue;
			}
			const page = node.page ? ` (page ${node.page})` : '';
			lines.push(`${'  '.repeat(depth)}- ${title}${page}`);
			walk(node.children, depth + 1);
		}
	};
	walk(nodes, 0);
	if (lines.length === 0) return '';
	const body = lines.join('\n');
	return hidden > 0 ? `Outline:\n${body}\nThe outline was cut.` : `Outline:\n${body}`;
}

export function formatPdf(doc: PdfDocument, limit = 100_000): string {
	const header = [`Pages: ${doc.pageCount}`];
	if (doc.title) header.push(`Title: ${oneLine(doc.title, 200)}`);
	if (doc.author) header.push(`Author: ${oneLine(doc.author, 200)}`);
	const outline = formatOutline(doc.outline);
	if (outline) header.push(outline);
	const chunks = [header.join('\n')];
	let size = chunks[0]?.length ?? 0;
	const included: number[] = [];
	let cutThisPage = false;
	let stopped = false;
	const markedPages = new Set(doc.marks.map((mark) => mark.page));
	const anyText = doc.pages.some((page) => page.text.trim().length > 0);
	for (const page of doc.pages) {
		const text = page.text.trim();
		if (!text && !markedPages.has(page.number)) continue;
		const label = pageLabel(page);
		const block = text ? `${label}\n${text}` : label;
		if (size + 2 + block.length > limit) {
			const room = limit - size - label.length - 4;
			if (included.length === 0 && room > 0) {
				chunks.push(`${label}\n${text.slice(0, room).trimEnd()}`);
				included.push(page.number);
				cutThisPage = true;
			}
			stopped = true;
			break;
		}
		chunks.push(block);
		size += 2 + block.length;
		included.push(page.number);
	}
	const marks = doc.marks.filter((mark) => included.includes(mark.page) && (mark.quote || mark.note));
	const shown = marks.slice(0, MARK_CAP);
	if (shown.length > 0) {
		const lines = shown.map((mark) => markLine(mark));
		if (marks.length > shown.length) lines.push(`Showing ${MARK_CAP} annotations.`);
		chunks.push(`Annotations:\n${lines.join('\n')}`);
	}
	if (!anyText) chunks.push('This PDF has no text layer.');
	if (cutThisPage) chunks.push('This page was truncated.');
	const covered = doc.pages[doc.pages.length - 1]?.number ?? 0;
	const end = included[included.length - 1] ?? covered;
	if (!doc.focused && end > 0 && end < doc.pageCount && (stopped || covered < doc.pageCount)) {
		chunks.push(`Stopped at page ${end} of ${doc.pageCount}. Pass page to read further.`);
	}
	return chunks.join('\n\n');
}

export function excerptAt(text: string, needle: string): string {
	const haystack = text.toLowerCase();
	const want = needle.toLowerCase();
	const index = want ? haystack.indexOf(want) : -1;
	if (index < 0) return '';
	const start = text.lastIndexOf('\n', index) + 1;
	const end = text.indexOf('\n', index);
	const line = text.slice(start, end < 0 ? text.length : end).trim();
	if (line.length <= 200) return line;
	const local = Math.max(0, index - start);
	const from = Math.max(0, local - 80);
	const slice = line.slice(from, from + 180).trim();
	const prefix = from > 0 ? '…' : '';
	const suffix = from + 180 < line.length ? '…' : '';
	return `${prefix}${slice}${suffix}`;
}

export function pdfSearchNote(partial: boolean): string {
	return partial ? `PDF search read the first ${PDF_SEARCH_PAGES} pages of each file.` : '';
}

function pageLabel(page: PdfPageText): string {
	const label = page.label.trim();
	if (!label || label === String(page.number)) return `Page ${page.number}`;
	return `Page ${page.number} (${label})`;
}

function markLine(mark: PdfMark): string {
	const quote = oneLine(mark.quote, 240);
	const note = oneLine(mark.note, 240);
	let line = `Page ${mark.page} ${mark.kind}`;
	if (quote) line += `: "${quote}"`;
	if (note && note !== quote) line += `. Note: ${note}`;
	return `- ${line}`;
}

function oneLine(text: string, max: number): string {
	const flat = text.replace(/\s+/g, ' ').trim();
	if (flat.length <= max) return flat;
	return `${flat.slice(0, max - 1)}…`;
}

interface Box {
	x0: number;
	y0: number;
	x1: number;
	y1: number;
}

function quadBoxes(quads: readonly number[]): Box[] {
	const boxes: Box[] = [];
	for (let index = 0; index + 7 < quads.length; index += 8) {
		const xs = [quads[index] ?? 0, quads[index + 2] ?? 0, quads[index + 4] ?? 0, quads[index + 6] ?? 0];
		const ys = [quads[index + 1] ?? 0, quads[index + 3] ?? 0, quads[index + 5] ?? 0, quads[index + 7] ?? 0];
		const x0 = Math.min(...xs);
		const y0 = Math.min(...ys);
		const x1 = Math.max(...xs);
		const y1 = Math.max(...ys);
		if (x1 > x0 && y1 > y0) boxes.push({ x0, y0, x1, y1 });
	}
	return boxes;
}

function itemBox(item: PdfTextItem): Box {
	const height = item.height > 0 ? item.height : 1;
	const width = item.width > 0 ? item.width : 1;
	return { x0: item.x, y0: item.y, x1: item.x + width, y1: item.y + height };
}

function overlaps(left: Box, right: Box): boolean {
	return left.x0 < right.x1 && left.x1 > right.x0 && left.y0 < right.y1 && left.y1 > right.y0;
}
