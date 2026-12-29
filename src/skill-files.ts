import { MarkdownView, normalizePath, TFile, type App } from 'obsidian';
import { liveNoteText, liveNoteView } from './live-note';
import { newSkillDocument, skillBaseName } from './skill-format';

export async function createSkillFile(app: App, now = new Date(), markdown = newSkillDocument(), base?: string): Promise<TFile> {
	const directory = folderForNewSkill(app);
	const path = uniqueSkillPath(app, directory, skillFileBase(base ?? '', now));
	return app.vault.create(path, markdown);
}

export function isDecafSkillFile(app: App, file: TFile): boolean {
	if (file.extension !== 'md') return false;
	return app.metadataCache.getFileCache(file)?.frontmatter?.decaf === 'skill';
}

export async function skillNoteText(app: App, file: TFile): Promise<string> {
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

export async function saveSkillDocument(app: App, file: TFile, markdown: string): Promise<void> {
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

function skillFileBase(name: string, now: Date): string {
	const cleaned = name.trim().replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim();
	return cleaned || skillBaseName(now);
}

function folderForNewSkill(app: App): string {
	const parent = app.workspace.getActiveFile()?.parent;
	if (!parent || parent.isRoot()) return '';
	return parent.path;
}

function uniqueSkillPath(app: App, directory: string, base: string): string {
	const candidate = (suffix: string) => normalizePath(directory ? `${directory}/${base}${suffix}.md` : `${base}${suffix}.md`);
	if (!app.vault.getAbstractFileByPath(candidate(''))) return candidate('');
	for (let n = 2; n < 1000; n += 1) {
		const path = candidate(` ${n}`);
		if (!app.vault.getAbstractFileByPath(path)) return path;
	}
	throw new Error('No free name for a new Decaf skill.');
}
