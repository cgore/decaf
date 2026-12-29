import { readFile } from 'fs/promises';
import path from 'path';
import { FileSystemAdapter, MarkdownView, normalizePath, TFile, WorkspaceLeaf, type App } from 'obsidian';
import { systemPieces, type ContextRoot, type ContextTab, type InstructionFile, type SystemPieces } from './context';
import { DECAF_SYSTEM_PROMPT } from './client';
import { isDecafChatFile, isDecafProjectFile } from './chat-files';
import { MACHINE_KEY, machineName } from './machine';
import { isBadProject, loadProjectChain, resolveChatProject } from './project-files';
import { projectChainTurnContext } from './project-note';
import { extraRootsForChat } from './root-records';
import { excalidrawEnabled } from './excalidraw-host';
import { templaterEnabled } from './templater-host';
import { skillCatalog } from './skill-vault';
import { activeTools } from './tools';

export async function collectSystem(app: App, neighborFile: string | null, chatMarkdown: string, chatPath: string | null = null, pluginVersion = '', services: readonly string[] = []): Promise<SystemPieces> {
	const machine = machineName(app.loadLocalStorage(MACHINE_KEY));
	const vaultPath = vaultBasePath(app);
	const resolved = chatPath ? await resolveChatProject(app, chatMarkdown, chatPath) : null;
	const chain = resolved && !isBadProject(resolved) ? await loadProjectChain(app, resolved.path) : [];
	const projectMarkdowns = chain.map((row) => row.markdown);
	const roots = contextRoots(app, chatMarkdown, projectMarkdowns.length > 0 ? projectMarkdowns : null, chatPath ?? '', machine, vaultPath);
	const open = await openTabs(app, neighborFile);
	const instructions = await instructionFiles(app, open.currentFile, roots);
	const slice = chain.length > 0 ? projectChainTurnContext(chain) : null;
	return systemPieces({
		intro: DECAF_SYSTEM_PROMPT,
		machine,
		vaultPath,
		roots,
		tabs: open.tabs,
		instructions,
		skills: skillCatalog(app, pluginVersion),
		chatPath,
		tools: activeTools(excalidrawEnabled(app), templaterEnabled(app)),
		services,
		project: resolved && !isBadProject(resolved) && slice?.text
			? { path: resolved.path, text: slice.text, paths: chain.map((row) => row.path) }
			: null,
	});
}

export async function headingForNote(app: App, notePath: string): Promise<string | null> {
	const open = await openTabs(app, notePath);
	return open.tabs.find((tab) => tab.path === notePath)?.heading ?? null;
}

export function vaultBasePath(app: App): string {
	const adapter = app.vault.adapter;
	if (adapter instanceof FileSystemAdapter) return adapter.getBasePath();
	return '';
}

function contextRoots(app: App, markdown: string, projectMarkdown: string | readonly string[] | null, sourcePath: string, machine: string, vaultPath: string): ContextRoot[] {
	const extra = extraRootsForChat(app, markdown, projectMarkdown, sourcePath, machine, vaultPath);
	if ('error' in extra) return [];
	return extra.roots.filter((root) => root.id.length > 0 && root.id !== 'vault').map((root) => ({
		id: root.id,
		path: root.problem ? null : root.folder,
	}));
}

async function openTabs(app: App, currentPath: string | null): Promise<{ tabs: ContextTab[]; currentFile: TFile | null }> {
	const tabs: ContextTab[] = [];
	let currentFile: TFile | null = null;
	const leaves: WorkspaceLeaf[] = [];
	app.workspace.iterateAllLeaves((leaf) => {
		leaves.push(leaf);
	});
	for (const leaf of leaves) {
		const located = leafFile(app, leaf);
		if (!located) continue;
		const { file } = located;
		const current = file.path === currentPath;
		if (current && leaf.isDeferred && located.markdown) {
			try {
				await leaf.loadIfDeferred();
			} catch {
				// The tab stays listed from its saved path.
			}
		}
		const view = leaf.view;
		const tab = view instanceof MarkdownView && view.file?.path === file.path
			? noteTab(app, file, view, current)
			: located.markdown
				? cachedNoteTab(app, file, leaf, current)
				: fileTab(file.path);
		const existing = tabs.findIndex((item) => item.path === file.path);
		if (existing < 0) tabs.push(tab);
		else if (tab.current || (tab.heading && !tabs[existing]?.heading)) tabs[existing] = tab;
		if (current && located.markdown) currentFile = file;
	}
	tabs.sort((left, right) => Number(right.current) - Number(left.current));
	return { tabs, currentFile };
}

function leafFile(app: App, leaf: WorkspaceLeaf): { file: TFile; markdown: boolean } | null {
	const state = leaf.getViewState();
	if (state.type === 'decaf-chat' || state.type === 'decaf-project') return null;
	const raw = state.state;
	let filePath = raw && typeof raw === 'object' && typeof (raw as { file?: unknown }).file === 'string' ? (raw as { file: string }).file : '';
	if (!filePath && leaf.view instanceof MarkdownView && leaf.view.file) filePath = leaf.view.file.path;
	if (!filePath) return null;
	const file = app.vault.getAbstractFileByPath(filePath);
	if (!(file instanceof TFile) || isDecafChatFile(app, file) || isDecafProjectFile(app, file)) return null;
	return { file, markdown: state.type === 'markdown' || file.extension === 'md' };
}

function cachedNoteTab(app: App, file: TFile, leaf: WorkspaceLeaf, current: boolean): ContextTab {
	const cache = app.metadataCache.getFileCache(file);
	const ephemeral = leaf.getEphemeralState() as { subpath?: unknown };
	const subpath = typeof ephemeral?.subpath === 'string' ? ephemeral.subpath : '';
	const heading = subpath.startsWith('#') ? decodeHeading(subpath) : null;
	return {
		path: file.path,
		kind: 'note',
		current,
		heading,
		frontmatter: frontmatterRecord(cache?.frontmatter),
		selection: null,
		cursorLine: null,
	};
}

function decodeHeading(subpath: string): string | null {
	const last = subpath.split('#').filter((part) => part.length > 0).pop();
	if (!last) return null;
	try {
		const text = decodeURIComponent(last).trim();
		return text ? `# ${text}` : null;
	} catch {
		return null;
	}
}

function noteTab(app: App, file: TFile, view: MarkdownView, current: boolean): ContextTab {
	const cache = app.metadataCache.getFileCache(file);
	const frontmatter = frontmatterRecord(cache?.frontmatter);
	try {
		const cursor = view.editor.getCursor();
		const selected = current ? view.editor.getSelection() : '';
		let heading: string | null = null;
		for (const item of cache?.headings ?? []) {
			if (item.position.start.line <= cursor.line) heading = `${'#'.repeat(item.level)} ${item.heading}`;
		}
		return {
			path: file.path,
			kind: 'note',
			current,
			heading,
			frontmatter,
			selection: selected.length > 0 ? selected : null,
			cursorLine: selected.length > 0 || !current ? null : view.editor.getLine(cursor.line),
		};
	} catch {
		return { path: file.path, kind: 'note', current, heading: null, frontmatter, selection: null, cursorLine: null };
	}
}

function fileTab(path: string): ContextTab {
	return { path, kind: 'file', current: false, heading: null, frontmatter: null, selection: null, cursorLine: null };
}

async function instructionFiles(app: App, file: TFile | null, roots: ContextRoot[]): Promise<InstructionFile[]> {
	const instructions: InstructionFile[] = [];
	if (file) {
		for (const folder of ancestorFolders(file)) {
			const relative = folder ? `${folder}/AGENTS.md` : 'AGENTS.md';
			const agents = app.vault.getAbstractFileByPath(normalizePath(relative));
			if (!(agents instanceof TFile)) continue;
			instructions.push({ label: `Vault / ${relative}`, text: await app.vault.cachedRead(agents) });
		}
	}
	for (const root of roots) {
		if (!root.path) continue;
		const text = await readAgents(root.path);
		if (text === null) continue;
		instructions.push({ label: `${root.id} / AGENTS.md`, text });
	}
	return instructions;
}

function ancestorFolders(file: TFile): string[] {
	const folders: string[] = [];
	let folder = file.parent;
	while (folder) {
		folders.push(folder.isRoot() ? '' : folder.path);
		if (folder.isRoot()) break;
		folder = folder.parent;
	}
	return folders.reverse();
}

function frontmatterRecord(source: object | undefined): Record<string, unknown> | null {
	if (!source) return null;
	const record: Record<string, unknown> = {};
	for (const key of Object.keys(source)) record[key] = ownField(source, key);
	return record;
}

function ownField(source: object, key: string): unknown {
	if (!Object.prototype.hasOwnProperty.call(source, key)) return undefined;
	return (source as Record<string, unknown>)[key];
}

async function readAgents(root: string): Promise<string | null> {
	try {
		return await readFile(path.join(root, 'AGENTS.md'), 'utf8');
	} catch {
		return null;
	}
}
