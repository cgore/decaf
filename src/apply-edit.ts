import { MarkdownView, TFile, WorkspaceLeaf, type App } from 'obsidian';
import { normalizeNewlines, offsetToPosition, soleIndex, type NoteEdit } from './note-text';

// Accept applies one replacement through the open editor so Obsidian undo still works.
// This does not focus the editor or move its cursor.
export async function applyNoteEdit(app: App, edit: NoteEdit): Promise<void> {
	const file = app.vault.getAbstractFileByPath(edit.path);
	if (!(file instanceof TFile)) throw new Error('That note is missing.');
	if (file.extension !== 'md') throw new Error('That file is not a Markdown note.');
	const leaf = await openMarkdownLeaf(app, file);
	const view = leaf.view;
	if (!(view instanceof MarkdownView) || view.file?.path !== file.path) throw new Error('Open the note to apply this edit.');
	let value: string;
	try {
		value = view.editor.getValue();
	} catch {
		throw new Error('That note has no editor yet.');
	}
	const match = matchOnce(value, edit.oldString);
	if (!match) throw new Error('The note changed, so that passage is no longer there once.');
	const from = offsetToPosition(value, match.start);
	const to = offsetToPosition(value, match.end);
	view.editor.transaction({ changes: [{ from, to, text: edit.newString }] });
}

async function openMarkdownLeaf(app: App, file: TFile): Promise<WorkspaceLeaf> {
	const matches: WorkspaceLeaf[] = [];
	app.workspace.iterateAllLeaves((leaf) => {
		if (leaf.getViewState().type === 'markdown' && leafPath(leaf) === file.path) matches.push(leaf);
	});
	const ready = matches.find((leaf) => !leaf.isDeferred && leaf.view instanceof MarkdownView);
	const existing = ready ?? matches[0];
	if (existing) {
		if (existing.isDeferred) await existing.loadIfDeferred();
		return existing;
	}
	const created = app.workspace.getLeaf(true);
	await created.openFile(file, { active: false });
	return created;
}

function leafPath(leaf: WorkspaceLeaf): string {
	const state = leaf.getViewState().state;
	if (state && typeof state === 'object' && typeof (state as { file?: unknown }).file === 'string') return (state as { file: string }).file;
	if (!leaf.isDeferred && leaf.view instanceof MarkdownView && leaf.view.file) return leaf.view.file.path;
	return '';
}

function matchOnce(value: string, needle: string): { start: number; end: number } | null {
	const direct = soleIndex(value, needle);
	if ('index' in direct) return { start: direct.index, end: direct.index + needle.length };
	if (!value.includes('\r\n') || needle.includes('\r')) return null;
	const normalized = soleIndex(normalizeNewlines(value), needle);
	if (!('index' in normalized)) return null;
	const start = rawOffset(value, normalized.index);
	const end = rawOffset(value, normalized.index + needle.length);
	return { start, end };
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
