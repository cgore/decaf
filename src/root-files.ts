// Creates and saves a root note through Obsidian. An open note is written in the editor.

import { Keymap, MarkdownView, normalizePath, TFile, type App } from 'obsidian';
import { liveNoteText, liveNoteView } from './live-note';
import { newRootDocument, type RootNote } from './root-note';

export async function createRootFile(app: App, note: RootNote, title: string, directory = folderForNewRoot(app)): Promise<TFile> {
	const path = uniqueRootPath(app, directory, rootBaseName(title));
	return app.vault.create(path, newRootDocument(note));
}

export function rootLinkTarget(file: TFile): string {
	return file.path.replace(/\.md$/i, '');
}

export function linkedRootFile(app: App, link: string, sourcePath: string): TFile | null {
	const dest = app.metadataCache.getFirstLinkpathDest(link, sourcePath);
	return dest instanceof TFile ? dest : null;
}

export function mountRootNoteLink(app: App, parent: HTMLElement, link: string, sourcePath: string, label: string): void {
	const file = linkedRootFile(app, link, sourcePath);
	if (!file) {
		parent.createSpan({ cls: 'decaf-root-id', text: label });
		return;
	}
	const anchor = parent.createEl('a', {
		cls: 'internal-link',
		text: label,
		href: file.path,
		attr: { 'data-href': file.path, title: file.path },
	});
	anchor.addEventListener('click', (event) => {
		event.preventDefault();
		event.stopPropagation();
		void app.workspace.openLinkText(file.path, sourcePath, Keymap.isModEvent(event));
	});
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
	const live = liveNoteText(app, file);
	if (live !== null) return live;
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
	if (!wrote) {
		liveNoteView(app, file)?.setLiveNoteText(markdown);
		await app.vault.modify(file, markdown);
		return;
	}
	liveNoteView(app, file)?.setLiveNoteText(markdown);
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
