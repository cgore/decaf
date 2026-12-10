// Creates and saves a root note through Obsidian. An open note is written in the editor.

import { MarkdownView, normalizePath, TFile, type App } from 'obsidian';
import { newRootDocument, type RootNote } from './root-note';

export async function createRootFile(app: App, note: RootNote, title: string): Promise<TFile> {
	const directory = folderForNewRoot(app);
	const path = uniqueRootPath(app, directory, rootBaseName(title));
	return app.vault.create(path, newRootDocument(note));
}

export function rootLinkTarget(file: TFile): string {
	return file.path.replace(/\.md$/i, '');
}

export async function rootNoteText(app: App, file: TFile): Promise<string> {
	let value: string | null = null;
	app.workspace.iterateAllLeaves((leaf) => {
		if (value !== null || leaf.isDeferred) return;
		const view = leaf.view;
		if (view instanceof MarkdownView && view.file?.path === file.path) {
			try {
				value = view.editor.getValue();
			} catch {
				value = null;
			}
		}
	});
	if (value !== null) return value;
	return app.vault.read(file);
}

export async function saveRootDocument(app: App, file: TFile, markdown: string): Promise<void> {
	let wrote = false;
	app.workspace.iterateAllLeaves((leaf) => {
		if (leaf.isDeferred) return;
		const view = leaf.view;
		if (!(view instanceof MarkdownView) || view.file?.path !== file.path) return;
		view.editor.setValue(markdown);
		wrote = true;
	});
	if (!wrote) await app.vault.modify(file, markdown);
}

function folderForNewRoot(app: App): string {
	const parent = app.workspace.getActiveFile()?.parent;
	if (!parent || parent.isRoot()) return '';
	return parent.path;
}

function rootBaseName(title: string): string {
	const cleaned = title.trim().replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim();
	return cleaned || 'Root';
}

function uniqueRootPath(app: App, directory: string, base: string): string {
	const candidate = (suffix: string) => normalizePath(directory ? `${directory}/${base}${suffix}.md` : `${base}${suffix}.md`);
	if (!app.vault.getAbstractFileByPath(candidate(''))) return candidate('');
	for (let n = 2; n < 1000; n += 1) {
		const path = candidate(` ${n}`);
		if (!app.vault.getAbstractFileByPath(path)) return path;
	}
	throw new Error('No free name for a new Decaf root.');
}
