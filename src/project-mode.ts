export type ProjectNoteMode = 'preview' | 'source';

export interface ProjectNoteView {
	mode: ProjectNoteMode;
	source: boolean;
}

export function projectPageKeepsFile(extension: string, project: boolean): boolean {
	return extension === 'md' && project;
}

export function defaultProjectNoteView(defaultViewMode: unknown, livePreview: unknown): ProjectNoteView {
	return {
		mode: defaultViewMode === 'preview' ? 'preview' : 'source',
		source: livePreview === false,
	};
}

export function readProjectNoteView(state: unknown, fallback: ProjectNoteView): ProjectNoteView {
	if (!state || typeof state !== 'object') return fallback;
	const record = state as Record<string, unknown>;
	return {
		mode: record.mode === 'preview' || record.mode === 'source' ? record.mode : fallback.mode,
		source: typeof record.source === 'boolean' ? record.source : fallback.source,
	};
}

export function projectNoteBody(markdown: string): string {
	const source = markdown.replace(/^\uFEFF/, '');
	const open = source.startsWith('---\r\n') ? 5 : source.startsWith('---\n') ? 4 : -1;
	if (open < 0) return markdown;
	const close = source.indexOf('\n---', open);
	if (close < 0) return markdown;
	let end = close + 4;
	if (source[end] === '\r') end += 1;
	if (source[end] === '\n') end += 1;
	return source.slice(end);
}

export function toggleProjectTask(markdown: string, index: number): string | null {
	const newline = markdown.includes('\r\n') ? '\r\n' : '\n';
	const lines = markdown.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').split('\n');
	let seen = 0;
	for (let i = 0; i < lines.length; i += 1) {
		const line = lines[i] ?? '';
		const match = /^(\s*(?:[-+*]|\d+[.)])\s+)\[([^\]])\](.*)$/.exec(line);
		if (!match) continue;
		if (seen !== index) {
			seen += 1;
			continue;
		}
		const mark = match[2] === ' ' ? 'x' : ' ';
		lines[i] = `${match[1]}[${mark}]${match[3] ?? ''}`;
		return lines.join(newline);
	}
	return null;
}
