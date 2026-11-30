import { MarkdownView, TFile, TFolder, WorkspaceLeaf, type App } from 'obsidian';
import { normalizeNewlines, offsetToPosition, soleIndex, type NoteCreate, type NoteEdit, type TabPlace } from './note-text';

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

export async function applyNoteCreate(app: App, create: NoteCreate, anchor: WorkspaceLeaf): Promise<void> {
	if (app.vault.getAbstractFileByPath(create.path)) throw new Error('That note already exists.');
	await ensureFolders(app, create.path);
	const file = await app.vault.create(create.path, create.content);
	await openVaultFile(app, anchor, file, create.place);
}

export async function openVaultFile(app: App, anchor: WorkspaceLeaf, file: TFile, place: TabPlace): Promise<'opened' | 'already'> {
	if (findLeaf(app, file)) return 'already';
	const leaf = place === 'tab' ? app.workspace.getLeaf('tab') : app.workspace.createLeafBySplit(anchor, 'vertical', place === 'left');
	await leaf.openFile(file, { active: false });
	return 'opened';
}

async function ensureFolders(app: App, notePath: string): Promise<void> {
	const parent = notePath.includes('/') ? notePath.slice(0, notePath.lastIndexOf('/')) : '';
	if (!parent) return;
	const parts = parent.split('/');
	let current = '';
	for (const part of parts) {
		current = current ? `${current}/${part}` : part;
		const existing = app.vault.getAbstractFileByPath(current);
		if (!existing) await app.vault.createFolder(current);
		else if (!(existing instanceof TFolder)) throw new Error(`${current} is not a folder.`);
	}
}

function findLeaf(app: App, file: TFile): WorkspaceLeaf | null {
	let found: WorkspaceLeaf | null = null;
	app.workspace.iterateAllLeaves((leaf) => {
		if (found) return;
		if (leafPath(leaf) === file.path) found = leaf;
	});
	return found;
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
