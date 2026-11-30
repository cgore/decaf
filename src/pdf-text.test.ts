import assert from 'node:assert/strict';
import { test } from 'node:test';
import { excerptAt, findOutlinePage, formatPdf, isPdfBytes, parsePdfPage, quoteFromItems, textFromItems, type PdfOutlineNode, type PdfTextItem } from './pdf-text';

const line: PdfTextItem[] = [
	{ str: 'Hello', x: 10, y: 100, width: 30, height: 10, hasEOL: false },
	{ str: 'world', x: 50, y: 100, width: 30, height: 10, hasEOL: false },
	{ str: 'Next', x: 10, y: 80, width: 24, height: 10, hasEOL: false },
];

test('pdf text keeps lines and a highlight quotes the covered words', () => {
	assert.equal(textFromItems(line), 'Hello world\nNext');
	assert.equal(quoteFromItems(line, [10, 100, 40, 100, 40, 110, 10, 110]), 'Hello');
	assert.equal(isPdfBytes(Uint8Array.from([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31])), true);
	assert.equal(isPdfBytes(Uint8Array.from([0x3c, 0x68, 0x74, 0x6d, 0x6c])), false);
	assert.equal(parsePdfPage(undefined), null);
	assert.equal(parsePdfPage('2'), 2);
	assert.equal(parsePdfPage(0), 'bad');
	assert.equal(parsePdfPage('page'), 'bad');
});

test('a pdf read lists the outline, one labeled page, and a highlight', () => {
	const outline: PdfOutlineNode[] = [
		{ title: 'Intro', page: 1, children: [{ title: 'Scope', page: 2, children: [] }] },
	];
	const text = formatPdf({
		pageCount: 2,
		title: 'Notes',
		author: 'Ada',
		outline,
		pages: [
			{ number: 1, label: '1', text: 'Hello' },
			{ number: 2, label: 'ii', text: 'Body' },
		],
		marks: [{ page: 1, kind: 'highlight', quote: 'Hello', note: 'check' }],
		focused: false,
	});
	assert.match(text, /^Pages: 2\nTitle: Notes\nAuthor: Ada\nOutline:\n- Intro \(page 1\)\n {2}- Scope \(page 2\)/);
	assert.match(text, /Page 1\nHello/);
	assert.match(text, /Page 2 \(ii\)\nBody/);
	assert.match(text, /Page 1 highlight: "Hello"\. Note: check/);
	assert.deepEqual(findOutlinePage(outline, '# Scope'), { found: true, page: 2 });
	assert.deepEqual(findOutlinePage(outline, 'Missing'), { found: false, page: null });
});

test('a pdf with no text layer says so, and a long read stops on a page', () => {
	const empty = formatPdf({
		pageCount: 1,
		title: '',
		author: '',
		outline: [],
		pages: [{ number: 1, label: '', text: '   ' }],
		marks: [],
		focused: false,
	});
	assert.match(empty, /This PDF has no text layer/);
	const cut = formatPdf({
		pageCount: 3,
		title: '',
		author: '',
		outline: [],
		pages: [
			{ number: 1, label: '', text: 'one two three four' },
			{ number: 2, label: '', text: 'five six seven eight' },
		],
		marks: [],
		focused: false,
	}, 40);
	assert.match(cut, /Pass page to read further/);
	assert.equal(excerptAt('alpha\nbeta target line\ngamma', 'Target'), 'beta target line');
});
