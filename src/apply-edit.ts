import { MarkdownView, TFile, TFolder, WorkspaceLeaf, type App } from 'obsidian';
import { removeBookmark, type BookmarkRecord } from './bookmarks';
import { isDecafProjectFile, isDecafRootFile } from './chat-files';
import { corePlugin } from './core-plugin';
import { isLiveNoteView, liveNoteView } from './live-note';
import { fetchPublicPdf } from './web-net';
import { applyHunks, CONFIG_PATH_ERROR, normalizeNewlines, offsetToPosition, passagesChanged, pathInConfigDir, planHunks, replacementEdits, settleHunks, type BookmarkEdit, type EditHunk, type ImageSave, type NoteCreate, type NoteEdit, type NoteMove, type NoteTrash, type PdfSave, type TabPlace, type TagPageFile, type TagRenameFile } from './note-text';

// A closed note is saved directly and stays closed. Pass open to show it first.
// An open note is changed through its editor. That does not focus the editor or move its cursor.
export async function applyNoteEdit(app: App, edit: NoteEdit, open = false): Promise<void> {
	const file = app.vault.getAbstractFileByPath(edit.path);
	if (!(file instanceof TFile)) throw new Error('That note is missing.');
	if (file.extension !== 'md') throw new Error('That file is not a Markdown note.');
	const hunks = editHunks(edit);
	const existing = openMarkdownLeafIfPresent(app, file);
	if (existing) {
		if (existing.isDeferred) await existing.loadIfDeferred();
		const view = existing.view;
		if (!(view instanceof MarkdownView) || view.file?.path !== file.path) throw new Error('Open the note to apply this edit.');
		let value: string;
		try {
			value = view.editor.getValue();
		} catch {
			throw new Error('That note has no editor yet.');
		}
		writeEditor(view, value, hunks, edit.path);
		return;
	}
	if (await applyLiveNoteEdit(app, file, hunks, open, false)) return;
	if (!open) {
		const avoid = noteEditAvoid(edit.path);
		await app.vault.process(file, (data) => applyHunks(data, hunks, avoid));
		rememberNoteEdit(edit.path, hunks);
		return;
	}
	const leaf = await openDefaultLeaf(app, file);
	if (leaf.isDeferred) await leaf.loadIfDeferred();
	if (await applyLiveNoteEdit(app, file, hunks, false, true)) return;
	const view = leaf.view;
	if (!(view instanceof MarkdownView) || view.file?.path !== file.path) throw new Error('Open the note to apply this edit.');
	let value: string;
	try {
		value = view.editor.getValue();
	} catch {
		throw new Error('That note has no editor yet.');
	}
	writeEditor(view, value, hunks, edit.path);
}

async function applyLiveNoteEdit(app: App, file: TFile, hunks: readonly EditHunk[], reveal: boolean, wait: boolean): Promise<boolean> {
	const ready = liveNoteView(app, file);
	const live = wait || (ready !== null && ready.liveNoteText() === null) ? await waitForLiveNote(app, file) : ready;
	const current = live?.liveNoteText();
	if (!live || typeof current !== 'string') return false;
	const next = applyHunks(current, hunks, noteEditAvoid(file.path));
	live.setLiveNoteText(next);
	await app.vault.modify(file, next);
	rememberNoteEdit(file.path, hunks);
	if (reveal) await revealLiveLeaf(app, file);
	return true;
}

const recentPhrases = new Map<string, string[]>();

export function forgetNoteEdits(): void {
	recentPhrases.clear();
}

function noteEditAvoid(path: string): string[] {
	return recentPhrases.get(path) ?? [];
}

function rememberNoteEdit(path: string, hunks: readonly EditHunk[]): void {
	const next = [...(recentPhrases.get(path) ?? [])];
	for (const hunk of hunks) {
		const phrase = normalizeNewlines(hunk.newString);
		if (phrase.length < 8 || phrase.length > 2000) continue;
		next.push(phrase);
	}
	if (next.length === 0) return;
	recentPhrases.set(path, next.slice(-20));
}

function writeEditor(view: MarkdownView, value: string, hunks: readonly EditHunk[], path: string): void {
	const planned = planHunks(value, hunks);
	if (!('error' in planned)) {
		const windows = value.includes('\r\n');
		const changes = [...planned.hunks]
			.sort((left, right) => left.start - right.start)
			.map((hunk) => ({
				from: offsetToPosition(value, hunk.start),
				to: offsetToPosition(value, hunk.end),
				text: windows ? hunk.newString.replace(/\n/g, '\r\n') : hunk.newString,
			}));
		view.editor.transaction({ changes });
		rememberNoteEdit(path, hunks);
		return;
	}
	const settled = settleHunks(value, hunks, path, noteEditAvoid(path));
	if ('error' in settled) throw new Error(passagesChanged(hunks.length));
	if (settled.text !== value) {
		const changes = replacementEdits(value, settled.text).map((range) => ({
			from: offsetToPosition(value, range.start),
			to: offsetToPosition(value, range.end),
			text: range.text,
		}));
		if (changes.length > 0) view.editor.transaction({ changes });
	}
	rememberNoteEdit(path, hunks);
}

function editHunks(edit: NoteEdit): EditHunk[] {
	return edit.hunks && edit.hunks.length > 0 ? edit.hunks : [{ oldString: edit.oldString, newString: edit.newString }];
}

function replaceOnce(value: string, oldString: string, newString: string): string {
	return applyHunks(value, [{ oldString: normalizeNewlines(oldString), newString: normalizeNewlines(newString) }]);
}

export async function applyTagRename(app: App, files: readonly TagRenameFile[]): Promise<void> {
	const skipped: string[] = [];
	for (const edit of files) {
		const file = app.vault.getAbstractFileByPath(edit.path);
		if (!(file instanceof TFile)) {
			skipped.push(edit.path);
			continue;
		}
		if (normalizeNewlines(edit.before) === normalizeNewlines(edit.after)) continue;
		const open = openMarkdownLeafIfPresent(app, file);
		if (open || liveNoteView(app, file)) {
			if (open?.isDeferred) await open.loadIfDeferred();
			try {
				await applyNoteEdit(app, { path: edit.path, oldString: edit.before, newString: edit.after }, false);
			} catch {
				skipped.push(edit.path);
			}
			continue;
		}
		try {
			await app.vault.process(file, (data) => applyHunks(data, [{
				oldString: normalizeNewlines(edit.before),
				newString: normalizeNewlines(edit.after),
			}], noteEditAvoid(edit.path)));
			rememberNoteEdit(edit.path, [{ oldString: edit.before, newString: edit.after }]);
		} catch {
			skipped.push(edit.path);
		}
	}
	if (skipped.length > 0) {
		const listed = skipped.slice(0, 8).join(', ');
		throw new Error(`Some notes changed and were left as they were: ${listed}${skipped.length > 8 ? '…' : ''}`);
	}
}

export async function applyBookmark(app: App, edit: BookmarkEdit): Promise<void> {
	const plugin = corePlugin(app, 'bookmarks');
	if (!plugin.enabled) throw new Error('Bookmarks is off.');
	const instance = plugin.instance as {
		items?: BookmarkRecord[];
		saveData?: (data: unknown) => Promise<void>;
		onChanged?: () => void;
		trigger?: (name: string) => void;
	} | undefined;
	if (!instance || !Array.isArray(instance.items)) throw new Error('Bookmarks is enabled and has not loaded.');
	if (edit.action === 'add') {
		instance.items.push({ type: edit.bookmarkType, ctime: Date.now(), path: edit.path });
	} else if (!removeBookmark(instance.items, edit.path)) {
		throw new Error(`${edit.path} is not bookmarked.`);
	}
	if (typeof instance.saveData === 'function') await instance.saveData({ items: instance.items });
	if (typeof instance.onChanged === 'function') instance.onChanged();
	else if (typeof instance.trigger === 'function') instance.trigger('changed');
}

export async function applyNoteMove(app: App, move: NoteMove): Promise<void> {
	const file = app.vault.getAbstractFileByPath(move.path);
	if (!(file instanceof TFile)) throw new Error('That file is missing.');
	if (file.path === move.destination) throw new Error('That file is already at that path.');
	if (app.vault.getAbstractFileByPath(move.destination)) throw new Error('That path already exists.');
	await ensureFolders(app, move.destination);
	await app.fileManager.renameFile(file, move.destination);
}

export async function applyNoteTrash(app: App, trash: NoteTrash): Promise<void> {
	const file = app.vault.getAbstractFileByPath(trash.path);
	if (!(file instanceof TFile)) throw new Error('That file is missing.');
	if (pathInConfigDir(file.path, app.vault.configDir)) throw new Error(CONFIG_PATH_ERROR);
	await app.fileManager.trashFile(file);
}

export async function applyTagPages(app: App, pages: readonly TagPageFile[], anchor: WorkspaceLeaf, open: boolean): Promise<void> {
	for (const page of pages) {
		await applyNoteCreate(app, { path: page.path, content: page.content, place: 'tab' }, anchor, open);
	}
}

export async function applyNoteCreate(app: App, create: NoteCreate, anchor: WorkspaceLeaf, open = true): Promise<void> {
	if (app.vault.getAbstractFileByPath(create.path)) throw new Error('That note already exists.');
	await ensureFolders(app, create.path);
	const file = await app.vault.create(create.path, create.content);
	if (open) await openVaultFile(app, anchor, file, create.place);
}

export async function applyBaseEdit(app: App, edit: NoteEdit, open: boolean, anchor: WorkspaceLeaf): Promise<void> {
	const file = app.vault.getAbstractFileByPath(edit.path);
	if (!(file instanceof TFile)) throw new Error('That base is missing.');
	if (file.extension !== 'base') throw new Error('That file is not a base.');
	await app.vault.process(file, (data) => replaceOnce(data, edit.oldString, edit.newString));
	if (open) await openVaultFile(app, anchor, file, 'tab');
}

export async function applyImageSave(app: App, save: ImageSave, anchor: WorkspaceLeaf): Promise<void> {
	if (app.vault.getAbstractFileByPath(save.path)) throw new Error('That file already exists.');
	const copy = new ArrayBuffer(save.bytes.byteLength);
	new Uint8Array(copy).set(save.bytes);
	await ensureFolders(app, save.path);
	const file = await app.vault.createBinary(save.path, copy);
	await openVaultFile(app, anchor, file, 'tab');
}

export async function applyPdfSave(app: App, save: PdfSave, anchor: WorkspaceLeaf): Promise<void> {
	if (app.vault.getAbstractFileByPath(save.path)) throw new Error('That file already exists.');
	const downloaded = await fetchPublicPdf(save.url);
	if (typeof downloaded === 'string') throw new Error(downloaded);
	const copy = new ArrayBuffer(downloaded.byteLength);
	new Uint8Array(copy).set(downloaded);
	await ensureFolders(app, save.path);
	const file = await app.vault.createBinary(save.path, copy);
	await openVaultFile(app, anchor, file, 'tab');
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

function openMarkdownLeafIfPresent(app: App, file: TFile): WorkspaceLeaf | null {
	const matches: WorkspaceLeaf[] = [];
	app.workspace.iterateAllLeaves((leaf) => {
		if (leaf.getViewState().type === 'markdown' && leafPath(leaf) === file.path) matches.push(leaf);
	});
	return matches.find((leaf) => !leaf.isDeferred && leaf.view instanceof MarkdownView) ?? matches[0] ?? null;
}

async function openDefaultLeaf(app: App, file: TFile): Promise<WorkspaceLeaf> {
	const created = app.workspace.getLeaf(true);
	if (isDecafProjectFile(app, file)) {
		await created.setViewState({ type: 'decaf-project', active: false, state: { file: file.path } });
		return created;
	}
	if (isDecafRootFile(app, file)) {
		await created.setViewState({ type: 'decaf-root', active: false, state: { file: file.path } });
		return created;
	}
	await created.openFile(file, { active: false });
	return created;
}

async function waitForLiveNote(app: App, file: TFile): Promise<ReturnType<typeof liveNoteView>> {
	for (let tries = 0; tries < 20; tries += 1) {
		const live = liveNoteView(app, file);
		if (live && typeof live.liveNoteText() === 'string') return live;
		await delay(25);
	}
	return liveNoteView(app, file);
}

async function revealLiveLeaf(app: App, file: TFile): Promise<void> {
	let found: WorkspaceLeaf | null = null;
	app.workspace.iterateAllLeaves((leaf) => {
		if (found || leaf.isDeferred) return;
		const view = leaf.view;
		if (!isLiveNoteView(view) || view.file?.path !== file.path) return;
		found = leaf;
	});
	if (found) await app.workspace.revealLeaf(found);
}

function delay(ms: number): Promise<void> {
	return new Promise((resolve) => {
		window.setTimeout(resolve, ms);
	});
}

function leafPath(leaf: WorkspaceLeaf): string {
	const state = leaf.getViewState().state;
	if (state && typeof state === 'object' && typeof (state as { file?: unknown }).file === 'string') return (state as { file: string }).file;
	if (!leaf.isDeferred && leaf.view instanceof MarkdownView && leaf.view.file) return leaf.view.file.path;
	return '';
}


