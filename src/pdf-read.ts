// Obsidian exposes PDFs through loadPdfJs(). Text, outline, annotations, and metadata come from that library.

import { loadPdfJs } from 'obsidian';
import { CONTEXT_LIMIT } from './context';
import { excerptAt, findOutlinePage, formatOutline, formatPdf, quoteFromItems, textFromItems, type PdfDocument, type PdfMark, type PdfOutlineNode, type PdfPageText, type PdfSearchHit, type PdfTextItem } from './pdf-text';

const MARK_KINDS: Record<string, string> = {
	Highlight: 'highlight',
	Underline: 'underline',
	Squiggly: 'squiggle',
	StrikeOut: 'strikeout',
	Text: 'note',
	FreeText: 'text',
};

export async function readPdfBytes(bytes: Uint8Array, heading: string | null, page: number | null): Promise<string> {
	let pdfjs: { getDocument?: (options: Record<string, unknown>) => { promise: Promise<PdfJsDocument> } };
	try {
		pdfjs = await loadPdfJs();
	} catch {
		return 'Obsidian could not load its PDF reader.';
	}
	let doc: PdfJsDocument;
	try {
		const task = pdfjs.getDocument?.({ data: bytes, isEvalSupported: false });
		if (!task) return 'Obsidian could not load its PDF reader.';
		doc = await task.promise;
	} catch (error) {
		return pdfFailure(error);
	}
	try {
		return await renderPdf(doc, heading, page);
	} catch (error) {
		return pdfFailure(error);
	} finally {
		await doc.destroy?.();
	}
}

export async function searchPdfBytes(bytes: Uint8Array, needle: string, pageCap: number): Promise<{ hit: PdfSearchHit | null; partial: boolean } | null> {
	const want = needle.trim();
	if (!want || pageCap < 1) return { hit: null, partial: false };
	let pdfjs: { getDocument?: (options: Record<string, unknown>) => { promise: Promise<PdfJsDocument> } };
	try {
		pdfjs = await loadPdfJs();
	} catch {
		return null;
	}
	let doc: PdfJsDocument;
	try {
		const task = pdfjs.getDocument?.({ data: bytes, isEvalSupported: false });
		if (!task) return null;
		doc = await task.promise;
	} catch {
		return null;
	}
	try {
		const last = Math.min(doc.numPages, pageCap);
		for (let number = 1; number <= last; number += 1) {
			const page = await doc.getPage(number);
			const text = textFromItems(itemsFromContent(await textContent(page)));
			const excerpt = excerptAt(text, want);
			if (excerpt) return { hit: { page: number, excerpt }, partial: false };
		}
		return { hit: null, partial: doc.numPages > last };
	} catch {
		return null;
	} finally {
		await doc.destroy?.();
	}
}

async function renderPdf(doc: PdfJsDocument, heading: string | null, requested: number | null): Promise<string> {
	const pageCount = doc.numPages;
	if (requested && requested > pageCount) return `That PDF has ${pageCount} ${pageCount === 1 ? 'page' : 'pages'}.`;
	const outline = await outlineNodes(doc);
	let page = requested;
	if (!page && heading?.trim()) {
		const found = findOutlinePage(outline, heading);
		if (!found.found) {
			const listed = formatOutline(outline);
			return listed ? `No outline entry "${heading.trim()}".\n\n${listed}` : `No outline entry "${heading.trim()}".\n\nThis PDF has no outline.`;
		}
		if (!found.page) return `The outline entry "${heading.trim()}" has no page.`;
		page = found.page;
	}
	if (page && page > pageCount) return `That PDF has ${pageCount} ${pageCount === 1 ? 'page' : 'pages'}.`;
	const meta = await doc.getMetadata?.().catch(() => null);
	const info = meta && typeof meta === 'object' ? (meta as { info?: unknown }).info : null;
	const labels = await pageLabels(doc);
	const pages: PdfPageText[] = [];
	const marks: PdfMark[] = [];
	let chars = 0;
	const start = page ?? 1;
	const end = page ?? pageCount;
	for (let number = start; number <= end && pages.length < 80; number += 1) {
		const pdfPage = await doc.getPage(number);
		const items = itemsFromContent(await textContent(pdfPage));
		const text = textFromItems(items);
		pages.push({ number, label: labels[number - 1] ?? '', text });
		marks.push(...marksFromPage(number, await pdfPage.getAnnotations?.().catch(() => []) ?? [], items));
		chars += text.length;
		if (page || chars >= CONTEXT_LIMIT) break;
	}
	const document: PdfDocument = {
		pageCount,
		title: infoString(info, 'Title'),
		author: infoString(info, 'Author'),
		outline,
		pages,
		marks,
		focused: page !== null,
	};
	return formatPdf(document, CONTEXT_LIMIT);
}

async function outlineNodes(doc: PdfJsDocument): Promise<PdfOutlineNode[]> {
	const raw = await doc.getOutline?.().catch(() => null);
	const budget = { left: 80 };
	return walkOutline(doc, raw, budget);
}

async function walkOutline(doc: PdfJsDocument, raw: unknown, budget: { left: number }): Promise<PdfOutlineNode[]> {
	if (!Array.isArray(raw)) return [];
	const nodes: PdfOutlineNode[] = [];
	for (const item of raw) {
		if (budget.left <= 0) break;
		if (!item || typeof item !== 'object') continue;
		budget.left -= 1;
		const record = item as { title?: unknown; dest?: unknown; items?: unknown };
		const title = typeof record.title === 'string' ? record.title.trim() : '';
		const children = await walkOutline(doc, record.items, budget);
		if (!title) {
			nodes.push(...children);
			continue;
		}
		nodes.push({ title, page: await destPage(doc, record.dest), children });
	}
	return nodes;
}

async function destPage(doc: PdfJsDocument, dest: unknown): Promise<number | null> {
	if (!dest) return null;
	try {
		const resolved = typeof dest === 'string' ? await doc.getDestination?.(dest) : dest;
		if (!Array.isArray(resolved) || !resolved[0]) return null;
		const index = await doc.getPageIndex?.(resolved[0]);
		return typeof index === 'number' && index >= 0 ? index + 1 : null;
	} catch {
		return null;
	}
}

async function textContent(page: PdfJsPage): Promise<unknown> {
	try {
		return await page.getTextContent({ includeChars: true });
	} catch {
		return page.getTextContent();
	}
}

function itemsFromContent(content: unknown): PdfTextItem[] {
	const items = content && typeof content === 'object' ? (content as { items?: unknown }).items : null;
	if (!Array.isArray(items)) return [];
	const parsed: PdfTextItem[] = [];
	for (const raw of items) {
		if (!raw || typeof raw !== 'object') continue;
		const item = raw as { str?: unknown; transform?: unknown; width?: unknown; height?: unknown; hasEOL?: unknown };
		if (typeof item.str !== 'string' || !item.str) continue;
		const transform = Array.isArray(item.transform) ? item.transform : [];
		parsed.push({
			str: item.str,
			x: typeof transform[4] === 'number' ? transform[4] : 0,
			y: typeof transform[5] === 'number' ? transform[5] : 0,
			width: typeof item.width === 'number' ? item.width : 0,
			height: typeof item.height === 'number' ? item.height : 0,
			hasEOL: item.hasEOL === true,
		});
	}
	return parsed;
}

function marksFromPage(page: number, annots: unknown, items: PdfTextItem[]): PdfMark[] {
	if (!Array.isArray(annots)) return [];
	const marks: PdfMark[] = [];
	for (const raw of annots) {
		if (!raw || typeof raw !== 'object') continue;
		const annot = raw as { subtype?: unknown; contents?: unknown; quadPoints?: unknown };
		const kind = typeof annot.subtype === 'string' ? MARK_KINDS[annot.subtype] : undefined;
		if (!kind) continue;
		const note = annotText(annot.contents);
		const quads = Array.isArray(annot.quadPoints) ? annot.quadPoints.filter((value): value is number => typeof value === 'number') : [];
		const quote = quads.length >= 8 ? quoteFromItems(items, quads) : '';
		if (!quote && !note) continue;
		marks.push({ page, kind, quote, note });
	}
	return marks;
}

function annotText(value: unknown): string {
	if (typeof value === 'string') return value.trim();
	if (value && typeof value === 'object' && typeof (value as { str?: unknown }).str === 'string') return (value as { str: string }).str.trim();
	return '';
}

async function pageLabels(doc: PdfJsDocument): Promise<string[]> {
	try {
		const labels = await doc.getPageLabels?.();
		if (!Array.isArray(labels)) return [];
		return labels.map((label) => typeof label === 'string' ? label : '');
	} catch {
		return [];
	}
}

function infoString(info: unknown, key: string): string {
	if (!info || typeof info !== 'object') return '';
	const value = (info as Record<string, unknown>)[key];
	return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

function pdfFailure(error: unknown): string {
	const name = error && typeof error === 'object' && 'name' in error ? String((error as { name: unknown }).name) : '';
	if (name === 'PasswordException') return 'That PDF is password protected.';
	return 'That PDF could not be read.';
}

interface PdfJsPage {
	getTextContent(options?: { includeChars?: boolean }): Promise<unknown>;
	getAnnotations?(): Promise<unknown>;
}

interface PdfJsDocument {
	numPages: number;
	getPage(number: number): Promise<PdfJsPage>;
	getOutline?(): Promise<unknown>;
	getMetadata?(): Promise<unknown>;
	getPageLabels?(): Promise<unknown>;
	getDestination?(dest: string): Promise<unknown>;
	getPageIndex?(ref: unknown): Promise<number>;
	destroy?(): Promise<void> | void;
}
