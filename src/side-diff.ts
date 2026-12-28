// Side-by-side line diff for an Accept preview. Rows stay paired so the
// old text and the new text line up, including a blank cell where one
// side has no matching line.

export type DiffKind = 'same' | 'remove' | 'add' | 'change' | 'empty' | 'gap';

export interface DiffSpan {
	text: string;
	kind: 'same' | 'remove' | 'add';
}

export interface DiffCell {
	text: string;
	kind: DiffKind;
	line: number | null;
	spans: DiffSpan[];
}

export interface DiffRow {
	left: DiffCell;
	right: DiffCell;
}

const CELL_LIMIT = 250_000;
const CONTEXT = 2;
const SHORT_VIEW = 48;
const ROW_LIMIT = 240;
const WORD_LIMIT = 400;

export function sideBySideDiff(before: string, after: string): DiffRow[] {
	const left = splitLines(before);
	const right = splitLines(after);
	const rows = alignLines(left, right);
	return clipRows(rows);
}

function splitLines(text: string): string[] {
	if (!text) return [];
	return text.replace(/\r\n/g, '\n').split('\n');
}

function alignLines(left: readonly string[], right: readonly string[]): DiffRow[] {
	let start = 0;
	while (start < left.length && start < right.length && left[start] === right[start]) start += 1;
	let leftEnd = left.length;
	let rightEnd = right.length;
	while (leftEnd > start && rightEnd > start && left[leftEnd - 1] === right[rightEnd - 1]) {
		leftEnd -= 1;
		rightEnd -= 1;
	}
	const rows: DiffRow[] = [];
	for (let index = 0; index < start; index += 1) rows.push(sameRow(left[index] ?? '', index + 1, index + 1));
	const leftMid = left.slice(start, leftEnd);
	const rightMid = right.slice(start, rightEnd);
	const paired = leftMid.length * rightMid.length > CELL_LIMIT
		? coarseRows(leftMid, rightMid, start)
		: lcsRows(leftMid, rightMid, start);
	rows.push(...paired);
	for (let index = 0; index < left.length - leftEnd; index += 1) {
		const leftLine = leftEnd + index;
		const rightLine = rightEnd + index;
		rows.push(sameRow(left[leftLine] ?? '', leftLine + 1, rightLine + 1));
	}
	return rows;
}

function lcsRows(left: readonly string[], right: readonly string[], offset: number): DiffRow[] {
	const width = right.length + 1;
	const table = new Uint32Array((left.length + 1) * width);
	for (let i = left.length - 1; i >= 0; i -= 1) {
		for (let j = right.length - 1; j >= 0; j -= 1) {
			const here = i * width + j;
			table[here] = left[i] === right[j]
				? (table[(i + 1) * width + (j + 1)] ?? 0) + 1
				: Math.max(table[(i + 1) * width + j] ?? 0, table[i * width + (j + 1)] ?? 0);
		}
	}
	const rows: DiffRow[] = [];
	let i = 0;
	let j = 0;
	let pendingLeft: { text: string; line: number }[] = [];
	let pendingRight: { text: string; line: number }[] = [];
	const flush = (): void => {
		rows.push(...pairChanges(pendingLeft, pendingRight));
		pendingLeft = [];
		pendingRight = [];
	};
	while (i < left.length && j < right.length) {
		if (left[i] === right[j]) {
			flush();
			rows.push(sameRow(left[i] ?? '', offset + i + 1, offset + j + 1));
			i += 1;
			j += 1;
			continue;
		}
		const dropLeft = table[(i + 1) * width + j] ?? 0;
		const dropRight = table[i * width + (j + 1)] ?? 0;
		if (dropLeft >= dropRight) {
			pendingLeft.push({ text: left[i] ?? '', line: offset + i + 1 });
			i += 1;
		} else {
			pendingRight.push({ text: right[j] ?? '', line: offset + j + 1 });
			j += 1;
		}
	}
	while (i < left.length) {
		pendingLeft.push({ text: left[i] ?? '', line: offset + i + 1 });
		i += 1;
	}
	while (j < right.length) {
		pendingRight.push({ text: right[j] ?? '', line: offset + j + 1 });
		j += 1;
	}
	flush();
	return rows;
}

function coarseRows(left: readonly string[], right: readonly string[], offset: number): DiffRow[] {
	return pairChanges(
		left.map((text, index) => ({ text, line: offset + index + 1 })),
		right.map((text, index) => ({ text, line: offset + index + 1 })),
	);
}

function pairChanges(left: readonly { text: string; line: number }[], right: readonly { text: string; line: number }[]): DiffRow[] {
	const rows: DiffRow[] = [];
	const shared = Math.min(left.length, right.length);
	for (let index = 0; index < shared; index += 1) {
		const oldLine = left[index];
		const newLine = right[index];
		if (!oldLine || !newLine) continue;
		rows.push(changeRow(oldLine.text, newLine.text, oldLine.line, newLine.line));
	}
	for (let index = shared; index < left.length; index += 1) {
		const oldLine = left[index];
		if (!oldLine) continue;
		rows.push({
			left: cell(oldLine.text, 'remove', oldLine.line),
			right: cell('', 'empty', null),
		});
	}
	for (let index = shared; index < right.length; index += 1) {
		const newLine = right[index];
		if (!newLine) continue;
		rows.push({
			left: cell('', 'empty', null),
			right: cell(newLine.text, 'add', newLine.line),
		});
	}
	return rows;
}

function sameRow(text: string, leftLine: number, rightLine: number): DiffRow {
	return {
		left: cell(text, 'same', leftLine),
		right: cell(text, 'same', rightLine),
	};
}

function changeRow(before: string, after: string, leftLine: number, rightLine: number): DiffRow {
	const spans = before.length <= WORD_LIMIT && after.length <= WORD_LIMIT ? wordSpans(before, after) : null;
	return {
		left: { text: before, kind: 'change', line: leftLine, spans: spans?.left ?? [{ text: before, kind: 'remove' }] },
		right: { text: after, kind: 'change', line: rightLine, spans: spans?.right ?? [{ text: after, kind: 'add' }] },
	};
}

function cell(text: string, kind: DiffKind, line: number | null): DiffCell {
	const spanKind = kind === 'remove' || kind === 'change' ? 'remove' : kind === 'add' ? 'add' : 'same';
	return { text, kind, line, spans: text ? [{ text, kind: spanKind }] : [] };
}

function wordSpans(before: string, after: string): { left: DiffSpan[]; right: DiffSpan[] } {
	const left = tokens(before);
	const right = tokens(after);
	const width = right.length + 1;
	const table = new Uint32Array((left.length + 1) * width);
	for (let i = left.length - 1; i >= 0; i -= 1) {
		for (let j = right.length - 1; j >= 0; j -= 1) {
			table[i * width + j] = left[i] === right[j]
				? (table[(i + 1) * width + (j + 1)] ?? 0) + 1
				: Math.max(table[(i + 1) * width + j] ?? 0, table[i * width + (j + 1)] ?? 0);
		}
	}
	const leftSpans: DiffSpan[] = [];
	const rightSpans: DiffSpan[] = [];
	let i = 0;
	let j = 0;
	while (i < left.length && j < right.length) {
		if (left[i] === right[j]) {
			pushSpan(leftSpans, left[i] ?? '', 'same');
			pushSpan(rightSpans, right[j] ?? '', 'same');
			i += 1;
			j += 1;
			continue;
		}
		const dropLeft = table[(i + 1) * width + j] ?? 0;
		const dropRight = table[i * width + (j + 1)] ?? 0;
		if (dropLeft >= dropRight) {
			pushSpan(leftSpans, left[i] ?? '', 'remove');
			i += 1;
		} else {
			pushSpan(rightSpans, right[j] ?? '', 'add');
			j += 1;
		}
	}
	while (i < left.length) {
		pushSpan(leftSpans, left[i] ?? '', 'remove');
		i += 1;
	}
	while (j < right.length) {
		pushSpan(rightSpans, right[j] ?? '', 'add');
		j += 1;
	}
	return { left: leftSpans, right: rightSpans };
}

function tokens(line: string): string[] {
	return line.match(/\s+|[^\s]+/g) ?? [];
}

function pushSpan(spans: DiffSpan[], text: string, kind: DiffSpan['kind']): void {
	const last = spans[spans.length - 1];
	if (last && last.kind === kind) last.text += text;
	else spans.push({ text, kind });
}

function clipRows(rows: readonly DiffRow[]): DiffRow[] {
	if (rows.length <= SHORT_VIEW) return [...rows];
	const keep = new Set<number>();
	for (let index = 0; index < rows.length; index += 1) {
		if (rows[index]?.left.kind === 'same' && rows[index]?.right.kind === 'same') continue;
		for (let near = index - CONTEXT; near <= index + CONTEXT; near += 1) {
			if (near >= 0 && near < rows.length) keep.add(near);
		}
	}
	if (keep.size === 0) return rows.slice(0, SHORT_VIEW);
	const clipped: DiffRow[] = [];
	let hidden = 0;
	const flushHidden = (): void => {
		if (hidden <= 0) return;
		clipped.push(gapRow(hidden));
		hidden = 0;
	};
	for (let index = 0; index < rows.length; index += 1) {
		const row = rows[index];
		if (!row) continue;
		if (!keep.has(index)) {
			hidden += 1;
			continue;
		}
		flushHidden();
		clipped.push(row);
		if (clipped.length >= ROW_LIMIT) {
			const left = rows.length - index - 1;
			if (left > 0) clipped.push(gapRow(left));
			break;
		}
	}
	flushHidden();
	return clipped;
}

function gapRow(hidden: number): DiffRow {
	const text = hidden === 1 ? '1 unchanged line' : `${hidden} unchanged lines`;
	return {
		left: { text, kind: 'gap', line: null, spans: [{ text, kind: 'same' }] },
		right: { text: '', kind: 'gap', line: null, spans: [] },
	};
}
