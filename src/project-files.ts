import { MarkdownView, normalizePath, TFile, TFolder, type App } from 'obsidian';
import { liveNoteText, liveNoteView } from './live-note';
import { chatBaseName } from './chat-format';
import { isDecafProjectFile } from './chat-files';
import { pathInConfigDir } from './note-text';
import { folderNoteFolder, folderNotePath } from './folder-note';
import { folderNoteSettings } from './folder-note-host';
import { ancestorChain } from './project-tree';
import { adoptProjectDocument, alreadyMarkedReason, chatProjectLink, isDecafProjectMarkdown, newProjectDocument, setChatProject, unwrapLink } from './project-note';

export interface ProjectRow {
	path: string;
	name: string;
	mtime: number;
}

export interface ResolvedProject {
	path: string;
	name: string;
	markdown: string;
}

export interface BadProject {
	error: string;
	link: string;
}

export { isDecafProjectFile } from './chat-files';

export function listProjectNotes(app: App): ProjectRow[] {
	const rows: ProjectRow[] = [];
	for (const file of app.vault.getMarkdownFiles()) {
		if (pathInConfigDir(file.path, app.vault.configDir)) continue;
		if (!isDecafProjectFile(app, file)) continue;
		rows.push({ path: file.path, name: file.basename, mtime: file.stat.mtime });
	}
	rows.sort((left, right) => right.mtime - left.mtime || left.path.localeCompare(right.path));
	return rows;
}

export function chatsInProject(app: App, projectPath: string): ProjectRow[] {
	const rows: ProjectRow[] = [];
	const project = app.vault.getAbstractFileByPath(projectPath);
	if (!(project instanceof TFile)) return rows;
	for (const file of app.vault.getMarkdownFiles()) {
		if (pathInConfigDir(file.path, app.vault.configDir)) continue;
		if (app.metadataCache.getFileCache(file)?.frontmatter?.decaf !== 'chat') continue;
		const link = chatProjectLinkFromCache(app, file);
		if (!link) continue;
		const dest = app.metadataCache.getFirstLinkpathDest(link, file.path);
		if (dest?.path === project.path) rows.push({ path: file.path, name: file.basename, mtime: file.stat.mtime });
	}
	rows.sort((left, right) => right.mtime - left.mtime || left.path.localeCompare(right.path));
	return rows;
}

export async function resolveChatProject(app: App, chatMarkdown: string, chatPath: string): Promise<ResolvedProject | BadProject | null> {
	const link = chatProjectLink(chatMarkdown);
	if (!link) return null;
	const dest = app.metadataCache.getFirstLinkpathDest(link, chatPath);
	if (!(dest instanceof TFile)) return { error: 'That project note is missing.', link };
	if (pathInConfigDir(dest.path, app.vault.configDir)) return { error: 'That project is inside the configuration folder.', link };
	const markdown = await noteText(app, dest);
	if (!isDecafProjectMarkdown(markdown) && !isDecafProjectFile(app, dest)) return { error: 'That note is not a Decaf project.', link };
	return { path: dest.path, name: dest.basename, markdown };
}

export function isBadProject(value: ResolvedProject | BadProject | null): value is BadProject {
	return !!value && 'error' in value;
}

export async function projectMarkdownForChat(app: App, chatMarkdown: string, chatPath: string): Promise<string | null> {
	const resolved = await resolveChatProject(app, chatMarkdown, chatPath);
	if (!resolved || isBadProject(resolved)) return null;
	return resolved.markdown;
}

export function projectChainPaths(app: App, projectPath: string): string[] {
	const listed = listProjectNotes(app).map((row) => row.path);
	if (!listed.includes(projectPath)) listed.push(projectPath);
	return ancestorChain(projectPath, listed, folderNoteSettings(app));
}

export async function loadProjectChain(app: App, projectPath: string): Promise<ResolvedProject[]> {
	const rows: ResolvedProject[] = [];
	for (const path of projectChainPaths(app, projectPath)) {
		const file = app.vault.getAbstractFileByPath(path);
		if (!(file instanceof TFile)) continue;
		rows.push({ path, name: file.basename, markdown: await noteText(app, file) });
	}
	return rows;
}

export async function projectMarkdownsForChat(app: App, chatMarkdown: string, chatPath: string): Promise<string[] | null> {
	const resolved = await resolveChatProject(app, chatMarkdown, chatPath);
	if (!resolved || isBadProject(resolved)) return null;
	const chain = await loadProjectChain(app, resolved.path);
	return chain.map((row) => row.markdown);
}

export function planProjectCreate(app: App, name: string): { path: string; folder: string | null } {
	const cleaned = cleanName(name);
	if (!cleaned) throw new Error('Enter a project name.');
	const settings = folderNoteSettings(app);
	const parent = folderForNewProject(app);
	if (settings) {
		const folder = uniqueFolderPath(app, parent, cleaned);
		return { path: folderNotePath(folder, settings), folder };
	}
	return { path: uniqueNotePath(app, parent, cleaned), folder: null };
}

export async function createProjectFile(app: App, name: string, body = ''): Promise<TFile> {
	const plan = planProjectCreate(app, name);
	if (plan.folder) await app.vault.createFolder(plan.folder);
	return app.vault.create(plan.path, newProjectDocument(body));
}

export async function createPlannedProject(app: App, path: string, folder: string | null, body = ''): Promise<TFile> {
	if (app.vault.getAbstractFileByPath(path)) throw new Error('That path already exists.');
	if (folder) {
		if (!app.vault.getAbstractFileByPath(folder)) await app.vault.createFolder(folder);
	}
	return app.vault.create(path, newProjectDocument(body));
}

export async function adoptProjectFile(app: App, path: string): Promise<TFile> {
	const file = app.vault.getAbstractFileByPath(path);
	if (!(file instanceof TFile)) throw new Error('That note is missing.');
	const markdown = await noteText(app, file);
	const marked = alreadyMarkedReason(markdown);
	if (marked) throw new Error(marked);
	const adopted = adoptProjectDocument(markdown);
	if ('error' in adopted) throw new Error(adopted.error);
	const settings = folderNoteSettings(app);
	if (!settings) {
		await saveNote(app, file, adopted.text);
		return file;
	}
	if (folderNoteFolder(file.path, settings)) {
		await saveNote(app, file, adopted.text);
		return file;
	}
	const parent = file.parent && !file.parent.isRoot() ? file.parent.path : '';
	const folder = uniqueFolderPath(app, parent, file.basename);
	await app.vault.createFolder(folder);
	const destination = folderNotePath(folder, settings);
	await app.fileManager.renameFile(file, destination);
	const moved = app.vault.getAbstractFileByPath(destination);
	if (!(moved instanceof TFile)) throw new Error('The folder note could not be created.');
	await saveNote(app, moved, adopted.text);
	return moved;
}

export async function createChatInProject(app: App, project: TFile): Promise<TFile> {
	const settings = folderNoteSettings(app);
	const folder = settings ? folderNoteFolder(project.path, settings) : null;
	const directory = folder ?? (project.parent && !project.parent.isRoot() ? project.parent.path : '');
	const path = uniqueChatPath(app, directory, chatBaseName(new Date()));
	const link = app.metadataCache.fileToLinktext(project, path);
	return app.vault.create(path, setChatProject('---\ndecaf: chat\n---\n', link || project.basename));
}

export async function fileChatInProject(app: App, chat: TFile, project: TFile | null, move: boolean): Promise<TFile> {
	if (!project) {
		const markdown = await noteText(app, chat);
		await saveNote(app, chat, setChatProject(markdown, null));
		return chat;
	}
	let file = chat;
	if (move) {
		const settings = folderNoteSettings(app);
		const folder = settings ? folderNoteFolder(project.path, settings) : null;
		if (folder) {
			const destination = uniqueChatPath(app, folder, chat.basename);
			if (destination !== chat.path) {
				await app.fileManager.renameFile(chat, destination);
				const moved = app.vault.getAbstractFileByPath(destination);
				if (moved instanceof TFile) file = moved;
			}
		}
	}
	const markdown = await noteText(app, file);
	const link = app.metadataCache.fileToLinktext(project, file.path);
	await saveNote(app, file, setChatProject(markdown, link || project.basename));
	return file;
}

export function projectFolderForChat(app: App, project: TFile): string | null {
	const settings = folderNoteSettings(app);
	if (!settings) return null;
	return folderNoteFolder(project.path, settings);
}

function chatProjectLinkFromCache(app: App, file: TFile): string | null {
	const frontmatter = app.metadataCache.getFileCache(file)?.frontmatter;
	if (!frontmatter || !Object.prototype.hasOwnProperty.call(frontmatter, 'decaf-project')) return null;
	const raw: unknown = (frontmatter as Record<string, unknown>)['decaf-project'];
	if (typeof raw !== 'string' || !raw.trim()) return null;
	return unwrapLink(raw);
}

export function chatProjectPath(app: App, file: TFile | null): string | null {
	if (!file) return null;
	const link = chatProjectLinkFromCache(app, file);
	if (!link) return null;
	const dest = app.metadataCache.getFirstLinkpathDest(link, file.path);
	if (!(dest instanceof TFile) || pathInConfigDir(dest.path, app.vault.configDir)) return null;
	if (!isDecafProjectFile(app, dest)) return null;
	return dest.path;
}

function folderForNewProject(app: App): string {
	const parent = app.workspace.getActiveFile()?.parent;
	if (!parent || parent.isRoot()) return '';
	return parent.path;
}

function uniqueNotePath(app: App, directory: string, base: string): string {
	const candidate = (suffix: string) => normalizePath(directory ? `${directory}/${base}${suffix}.md` : `${base}${suffix}.md`);
	if (!app.vault.getAbstractFileByPath(candidate(''))) return candidate('');
	for (let n = 2; n < 1000; n += 1) {
		const path = candidate(` ${n}`);
		if (!app.vault.getAbstractFileByPath(path)) return path;
	}
	throw new Error('No free name for a new Decaf project.');
}

function uniqueFolderPath(app: App, directory: string, base: string): string {
	const candidate = (suffix: string) => normalizePath(directory ? `${directory}/${base}${suffix}` : `${base}${suffix}`);
	if (!app.vault.getAbstractFileByPath(candidate(''))) return candidate('');
	for (let n = 2; n < 1000; n += 1) {
		const path = candidate(` ${n}`);
		if (!app.vault.getAbstractFileByPath(path)) return path;
	}
	throw new Error('No free name for a new Decaf project folder.');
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

function cleanName(name: string): string {
	return name.trim().replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim();
}

async function noteText(app: App, file: TFile): Promise<string> {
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

async function saveNote(app: App, file: TFile, markdown: string): Promise<void> {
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

export function folderExists(app: App, path: string): boolean {
	return app.vault.getAbstractFileByPath(path) instanceof TFolder;
}
