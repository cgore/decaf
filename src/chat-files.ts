import { normalizePath, TFile, type App } from 'obsidian';
import { chatBaseName, newChatDocument, type ApprovalMode } from './chat-format';

export async function createChatFile(app: App, accountId: string | null, now = new Date(), approval: ApprovalMode = 'ask'): Promise<TFile> {
	const directory = folderForNewChat(app);
	const path = uniqueChatPath(app, directory, chatBaseName(now));
	return app.vault.create(path, newChatDocument(accountId, approval));
}

function folderForNewChat(app: App): string {
	const parent = app.workspace.getActiveFile()?.parent;
	if (!parent || parent.isRoot()) return '';
	return parent.path;
}

function uniqueChatPath(app: App, directory: string, base: string): string {
	const candidate = (suffix: string) => normalizePath(directory ? `${directory}/${base}${suffix}.md` : `${base}${suffix}.md`);
	if (!app.vault.getAbstractFileByPath(candidate(''))) return candidate('');
	for (let n = 2; n < 1000; n += 1) {
		const path = candidate(` ${n}`);
		if (!app.vault.getAbstractFileByPath(path)) return path;
	}
	throw new Error('No free name for a new Decaf chat.');
}

export function isDecafChatFile(app: App, file: TFile): boolean {
	if (file.extension !== 'md') return false;
	return app.metadataCache.getFileCache(file)?.frontmatter?.decaf === 'chat';
}

export function isDecafRootFile(app: App, file: TFile): boolean {
	if (file.extension !== 'md') return false;
	return app.metadataCache.getFileCache(file)?.frontmatter?.decaf === 'root';
}

export function isDecafProjectFile(app: App, file: TFile): boolean {
	if (file.extension !== 'md') return false;
	return app.metadataCache.getFileCache(file)?.frontmatter?.decaf === 'project';
}

export function leaveNoteReason(app: App, file: TFile, chatPath = ''): string | null {
	if (file.path === chatPath || isDecafChatFile(app, file)) return 'That file is a Decaf chat. Leave the chat note unchanged.';
	if (isDecafRootFile(app, file)) return 'That file is a Decaf root. Leave the root note unchanged.';
	return null;
}

export function projectStayReason(app: App, file: TFile): string | null {
	if (isDecafProjectFile(app, file)) return 'That file is a Decaf project. Leave the project note in place.';
	return null;
}
