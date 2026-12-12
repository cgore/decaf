// Turns checker output into file, line, and message lines.

export interface CodeDiagnostic {
	file: string;
	line: number;
	column: number | null;
	message: string;
}

const DIAGNOSTIC_LIMIT = 40;
const PAREN = /^(.*)\((\d+),(\d+)\):\s+(.+)$/;
const COLUMN = /^(.+?):(\d+):(\d+):\s+(.+)$/;
const LINE = /^(.+?):(\d+):\s+(.+)$/;

export function parseDiagnostics(text: string): CodeDiagnostic[] {
	const items: CodeDiagnostic[] = [];
	for (const raw of stripAnsi(text).split(/\r?\n/)) {
		const item = parseDiagnosticLine(raw.trim());
		if (item) items.push(item);
	}
	return items;
}

export function formatDiagnostics(items: readonly CodeDiagnostic[]): string {
	if (items.length === 0) return 'No problems.';
	const shown = items.slice(0, DIAGNOSTIC_LIMIT);
	const lines = shown.map((item) => {
		const column = item.column === null ? '' : `:${item.column}`;
		return `${item.file}:${item.line}${column}: ${item.message}`;
	});
	if (items.length > DIAGNOSTIC_LIMIT) lines.push('More problems were left out.');
	return lines.join('\n');
}

export function codePath(file: string): string {
	return file.replace(/\\/g, '/').replace(/^\.\//, '');
}

export function sameCodePath(file: string, filter: string, ignoreCase = false): boolean {
	const left = fold(codePath(file), ignoreCase);
	const right = fold(codePath(filter), ignoreCase);
	return left === right || left.startsWith(`${right}/`);
}

export function diagnosticFile(file: string, root: string): string {
	const normalized = codePath(file);
	const base = codePath(root).replace(/\/$/, '');
	if (!base || !(normalized.startsWith('/') || /^[A-Za-z]:\//.test(normalized))) return normalized;
	if (!normalized.toLowerCase().startsWith(base.toLowerCase())) return normalized;
	const rest = normalized.slice(base.length).replace(/^\//, '');
	return rest || normalized;
}

function parseDiagnosticLine(line: string): CodeDiagnostic | null {
	if (!line) return null;
	const paren = PAREN.exec(line);
	if (paren) return diagnostic(paren[1] ?? '', paren[2] ?? '', paren[3] ?? '', paren[4] ?? '');
	const column = COLUMN.exec(line);
	if (column) return diagnostic(column[1] ?? '', column[2] ?? '', column[3] ?? '', column[4] ?? '');
	const plain = LINE.exec(line);
	if (plain) return diagnostic(plain[1] ?? '', plain[2] ?? '', '', plain[3] ?? '');
	return null;
}

function diagnostic(file: string, line: string, column: string, message: string): CodeDiagnostic | null {
	const cleaned = codePath(file.trim());
	const text = message.trim();
	const row = Number(line);
	const col = column ? Number(column) : null;
	if (!cleaned || cleaned.includes('://') || !text || !Number.isInteger(row) || row < 1) return null;
	if (col !== null && (!Number.isInteger(col) || col < 0)) return null;
	return { file: cleaned, line: row, column: col, message: text };
}

function fold(value: string, ignoreCase: boolean): string {
	return ignoreCase ? value.toLowerCase() : value;
}

const ANSI_COLOR = new RegExp(`${String.fromCharCode(0x1b)}\\[[0-9;]*m`, 'g');

function stripAnsi(text: string): string {
	return text.replace(ANSI_COLOR, '');
}
