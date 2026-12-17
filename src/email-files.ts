// Creates and saves an email note. An open note is written through the editor.

import { MarkdownView, normalizePath, TFile, type App } from 'obsidian';
import { emailFileBase, newEmailDocument, type EmailStatus } from './email-note';

export async function createEmailFile(app: App, markdown = newEmailDocument(''), base = '', now = new Date()): Promise<TFile> {
	const directory = folderForNewEmail(app);
	const path = uniqueEmailPath(app, directory, emailFileBase(base, now));
	return app.vault.create(path, markdown);
}

export function isDecafEmailFile(app: App, file: TFile): boolean {
	if (file.extension !== 'md') return false;
	return frontmatterField(app, file, 'decaf') === 'email';
}

export function emailFileStatus(app: App, file: TFile): EmailStatus {
	const status = frontmatterField(app, file, 'decaf-email-status');
	if (status === 'draft' || status === 'sent' || status === 'local') return status;
	return 'local';
}

export function emailFileSent(app: App, file: TFile): boolean {
	if (emailFileStatus(app, file) === 'sent') return true;
	const id = frontmatterField(app, file, 'decaf-email-id');
	return typeof id === 'string' && id.trim().length > 0;
}

export async function emailNoteText(app: App, file: TFile): Promise<string> {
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

export async function saveEmailDocument(app: App, file: TFile, markdown: string): Promise<void> {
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

export async function openEmailFile(app: App, file: TFile): Promise<void> {
	const leaf = app.workspace.getLeaf('tab');
	await leaf.openFile(file);
}

function frontmatterField(app: App, file: TFile, key: string): unknown {
	const frontmatter = app.metadataCache.getFileCache(file)?.frontmatter;
	if (!frontmatter || !Object.prototype.hasOwnProperty.call(frontmatter, key)) return undefined;
	return (frontmatter as Record<string, unknown>)[key];
}

function folderForNewEmail(app: App): string {
	const parent = app.workspace.getActiveFile()?.parent;
	if (!parent || parent.isRoot()) return '';
	return parent.path;
}

function uniqueEmailPath(app: App, directory: string, base: string): string {
	const candidate = (suffix: string) => normalizePath(directory ? `${directory}/${base}${suffix}.md` : `${base}${suffix}.md`);
	if (!app.vault.getAbstractFileByPath(candidate(''))) return candidate('');
	for (let n = 2; n < 1000; n += 1) {
		const path = candidate(` ${n}`);
		if (!app.vault.getAbstractFileByPath(path)) return path;
	}
	throw new Error('No free name for a new email.');
}
