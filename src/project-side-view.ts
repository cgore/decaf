import { ItemView, Scope, TFile, WorkspaceLeaf } from 'obsidian';
import { frontmatterAccount, frontmatterModel, frontmatterValue, removeFrontmatterKey, setChatAccount, setChatChoice, type ApprovalMode } from './chat-format';
import { defaultConnection } from './connections';
import { parseContext } from './models';
import { extraRoots, listRootNotes, rootChipText } from './root-records';
import { linksWithoutRoot, missingThisComputerFolder, projectUsesRoot, rootConfigProblem, rootNoteOpen, rootPathsFromRows, thisComputerHasFolder, thisComputerRowLabel } from './note-config';
import { mountRootLinkField, rootVaultNote, type RootLinkSuggest } from './note-suggest';
import { readRoots, writeRootLinks } from './roots';
import { mountRootNoteLink, rootLinkTarget, rootNoteText, saveRootDocument } from './root-files';
import { readRootNote, writeRootNote, type RootNote } from './root-note';
import { inspectRootFolder } from './root-path';
import { pickDirectory } from './desktop';
import { isDecafRootFile } from './chat-files';
import { MACHINE_KEY, machineName } from './machine';
import { vaultBasePath } from './turn-context';
import { askConfirm } from './confirm';
import { chatProjectPath, chatsInProject, createChatInProject, fileChatInProject, isDecafProjectFile, listProjectNotes, loadProjectChain, projectFolderForChat, resolveChatProject, isBadProject, type ResolvedProject } from './project-files';
import { askChatProject } from './project-modal';
import { folderNoteSettings } from './folder-note-host';
import { headingSection, openTodos, storedApproval, toggleTodoLine, writeApproval, writeHeadingSection } from './project-note';
import { PROJECT_SIDE_TAB_KEY, PROJECT_SIDE_TABS, ROOT_SIDE_TAB_KEY, projectSideTab, rootSideTab, rootSideTabs, type ProjectSideTab, type RootSideTab } from './project-side';
import { rootFolderIsRepo } from './git-client';
import { drawGitClientTab, emptyGitClientUi, type GitClientUiState } from './git-client-view';
import { saveSkillDocument, skillNoteText } from './skill-files';
import { mountComposerEditor, type ComposerEditor } from './composer-editor';
import type DecafPlugin from './main';

export const VIEW_TYPE_DECAF_PROJECT_SIDE = 'decaf-project-side';

const SAVE_MS = 400;

interface SectionEditor {
	title: 'Brief' | 'Decisions';
	host: HTMLElement;
	editor: ComposerEditor | null;
	fallback: HTMLTextAreaElement | null;
	saved: string;
	timer: number | null;
}

export class DecafProjectSideView extends ItemView {
	private readonly plugin: DecafPlugin;
	private renderToken = 0;
	private refreshTimer: number | null = null;
	private sectionPath: string | null = null;
	private sections: SectionEditor[] = [];
	private editorFailed = false;
	private savingSection = false;
	private refreshPending = false;
	private hostPath: string | null = null;
	private selectedPath: string | null = null;
	private moveChat = true;
	private rootSuggest: RootLinkSuggest | null = null;
	private rootDraft: RootNote | null = null;
	private rootRows: { machine: string; folder: string }[] = [];
	private rootSaved = '';
	private rootError = '';
	private thisComputerEdit = false;
	private rootSaving = false;
	private gitUi: GitClientUiState = emptyGitClientUi();
	private gitRepo = false;
	private gitFolder = '';

	constructor(leaf: WorkspaceLeaf, plugin: DecafPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return VIEW_TYPE_DECAF_PROJECT_SIDE;
	}

	getIcon(): string {
		return 'coffee';
	}

	getDisplayText(): string {
		return this.plugin.projectSideHost()?.kind === 'root' ? 'Decaf Root' : 'Decaf Project';
	}

	protected override async onOpen(): Promise<void> {
		this.registerEvent(this.app.vault.on('modify', (file) => {
			if (file instanceof TFile) this.schedule();
		}));
		this.registerEvent(this.app.metadataCache.on('changed', () => {
			this.schedule();
		}));
		this.registerEvent(this.app.vault.on('rename', () => {
			this.schedule();
		}));
		this.registerEvent(this.app.vault.on('delete', () => {
			this.schedule();
		}));
		await this.refresh();
	}

	protected override async onClose(): Promise<void> {
		if (this.refreshTimer !== null) {
			window.clearTimeout(this.refreshTimer);
			this.refreshTimer = null;
		}
		await this.flushSections();
		this.destroySections();
		this.closeRootSuggest();
		this.plugin.projectSideLeafClosed();
		await super.onClose();
	}

	async refresh(force = false): Promise<void> {
		const host = this.plugin.projectSideHost();
		const path = hostProjectPath(host);
		if (path !== this.hostPath) {
			this.hostPath = path;
			this.selectedPath = path;
			this.moveChat = true;
			this.rootDraft = null;
			this.rootRows = [];
			this.rootSaved = '';
			this.rootError = '';
			this.gitUi = emptyGitClientUi();
			this.gitRepo = false;
			this.gitFolder = '';
		}
		if (!force && this.sectionsBusy() && path !== null && this.selectedPath === this.sectionPath) {
			this.refreshPending = true;
			return;
		}
		if (!force && host?.kind === 'root' && this.rootFormBusy()) {
			this.refreshPending = true;
			return;
		}
		if (this.sections.length > 0) await this.flushSections();
		this.refreshPending = false;
		const token = ++this.renderToken;
		this.destroySections();
		this.closeRootSuggest();
		this.contentEl.empty();
		this.paintTitle();
		const side = this.contentEl.createDiv({ cls: 'decaf-project-side' });
		if (!host) {
			side.createDiv({ cls: 'decaf-empty', text: 'Open a project, a filed chat, or a root to see it here.' });
			return;
		}
		if (host.kind === 'root') {
			const file = this.app.vault.getAbstractFileByPath(host.path);
			if (!(file instanceof TFile) || !isDecafRootFile(this.app, file)) {
				side.createDiv({ cls: 'decaf-empty', text: 'This root note is missing.' });
				return;
			}
			await this.renderRoot(side, file, token);
			return;
		}
		if (host.kind === 'project') {
			const file = this.app.vault.getAbstractFileByPath(host.path);
			if (!(file instanceof TFile) || !isDecafProjectFile(this.app, file)) {
				side.createDiv({ cls: 'decaf-empty', text: 'This project note is missing.' });
				return;
			}
			const chain = await loadProjectChain(this.app, file.path);
			if (token !== this.renderToken) return;
			this.renderProject(side, chain);
			return;
		}
		const chat = this.app.vault.getAbstractFileByPath(host.chatPath);
		const project = this.app.vault.getAbstractFileByPath(host.projectPath);
		if (!(chat instanceof TFile) || !(project instanceof TFile)) {
			side.createDiv({ cls: 'decaf-empty', text: 'This project note is missing.' });
			return;
		}
		const chatMarkdown = await skillNoteText(this.app, chat);
		const resolved = await resolveChatProject(this.app, chatMarkdown, chat.path);
		if (token !== this.renderToken) return;
		if (!resolved || isBadProject(resolved)) {
			side.createDiv({ cls: 'decaf-empty', text: 'This chat is not filed in a project.' });
			return;
		}
		const chain = await loadProjectChain(this.app, resolved.path);
		if (token !== this.renderToken) return;
		this.renderChat(side, chat, chain);
	}

	private paintTitle(): void {
		const title = this.containerEl.querySelector('.view-header-title');
		if (title) title.setText(this.getDisplayText());
	}

	private async renderRoot(side: HTMLElement, file: TFile, token: number): Promise<void> {
		const parsed = readRootNote(await rootNoteText(this.app, file));
		if (token !== this.renderToken) return;
		const head = side.createDiv({ cls: 'decaf-project-head' });
		const heading = head.createEl('h2', { cls: 'decaf-project-path' });
		const link = heading.createEl('a', {
			cls: 'internal-link',
			text: file.basename,
			href: file.path,
			attr: { 'data-href': file.path, title: file.path },
		});
		link.addEventListener('click', (event) => {
			event.preventDefault();
			event.stopPropagation();
			void this.plugin.openRoot(file);
		});
		if ('error' in parsed) {
			side.createDiv({ cls: 'decaf-project-error', text: parsed.error });
			return;
		}
		if (!this.rootDraft || !this.rootFormBusy()) {
			this.rootDraft = { ...parsed.note, paths: { ...parsed.note.paths } };
			const machine = machineName(this.app.loadLocalStorage(MACHINE_KEY));
			const others = Object.keys(parsed.note.paths).filter((name) => name !== machine);
			this.rootRows = [
				{ machine, folder: parsed.note.paths[machine] ?? '' },
				...others.map((name) => ({ machine: name, folder: parsed.note.paths[name] ?? '' })),
			];
			this.rootSaved = rootFormKey(this.rootDraft, this.rootRows);
			this.thisComputerEdit = false;
		}
		const machine = machineName(this.app.loadLocalStorage(MACHINE_KEY));
		const folder = (parsed.note.paths[machine] ?? '').trim();
		this.gitFolder = folder;
		this.gitRepo = folder ? await rootFolderIsRepo(folder) : false;
		if (token !== this.renderToken) return;
		const tab = this.activeRootTab();
		this.renderRootTabs(side, tab);
		const panel = side.createDiv({
			cls: 'decaf-project-panel',
			attr: { role: 'tabpanel', 'aria-labelledby': `decaf-root-tab-${tab}` },
		});
		if (tab === 'version') await this.renderRootGit(panel, token);
		else if (tab === 'projects') await this.renderRootProjects(panel, file, parsed.note.name, token);
		else this.drawRootForm(panel, file);
	}

	private renderRootTabs(side: HTMLElement, active: RootSideTab): void {
		const tabs = side.createDiv({
			cls: 'decaf-project-tabs',
			attr: { role: 'tablist', 'aria-label': 'Decaf root' },
		});
		for (const tab of rootSideTabs(this.gitRepo)) {
			const selected = tab.id === active;
			const button = tabs.createEl('button', {
				cls: selected ? 'decaf-project-tab is-active' : 'decaf-project-tab',
				text: tab.label,
				attr: {
					type: 'button',
					role: 'tab',
					id: `decaf-root-tab-${tab.id}`,
					'aria-selected': selected ? 'true' : 'false',
				},
			});
			button.addEventListener('click', () => {
				if (this.activeRootTab() === tab.id) return;
				void this.chooseRootTab(tab.id);
			});
		}
	}

	private activeRootTab(): RootSideTab {
		return rootSideTab(this.app.loadLocalStorage(ROOT_SIDE_TAB_KEY), this.gitRepo);
	}

	private async renderRootGit(panel: HTMLElement, token: number): Promise<void> {
		if (!this.gitFolder || !this.gitRepo) {
			panel.createDiv({ cls: 'decaf-empty', text: 'This computer has no Git repository for this root.' });
			return;
		}
		await drawGitClientTab(this.app, panel, this.gitFolder, this.plugin.settings.permissions, this.gitUi, async () => {
			if (token !== this.renderToken) return;
			await this.refresh(true);
		});
	}

	private async chooseRootTab(tab: RootSideTab): Promise<void> {
		this.app.saveLocalStorage(ROOT_SIDE_TAB_KEY, tab);
		await this.refresh(true);
	}

	private async renderRootProjects(panel: HTMLElement, file: TFile, rootName: string, token: number): Promise<void> {
		const root = { path: file.path, name: file.basename, id: rootName };
		const using: { path: string; name: string }[] = [];
		for (const row of listProjectNotes(this.app)) {
			const project = this.app.vault.getAbstractFileByPath(row.path);
			if (!(project instanceof TFile)) continue;
			const markdown = await skillNoteText(this.app, project);
			if (token !== this.renderToken) return;
			const links = readRoots(markdown).links ?? [];
			if (projectUsesRoot(links, root, (link) => this.rootLinkDest(link, project.path))) using.push({ path: row.path, name: row.name });
		}
		using.sort((left, right) => left.name.localeCompare(right.name) || left.path.localeCompare(right.path));
		if (using.length === 0) panel.createDiv({ cls: 'decaf-menu-empty', text: 'No projects use this root.' });
		for (const row of using) {
			const line = panel.createDiv({ cls: 'decaf-root' });
			const project = this.app.vault.getAbstractFileByPath(row.path);
			const link = line.createEl('a', {
				cls: 'internal-link',
				text: row.name,
				href: row.path,
				attr: { 'data-href': row.path, title: row.path },
			});
			link.addEventListener('click', (event) => {
				event.preventDefault();
				event.stopPropagation();
				if (project instanceof TFile) void this.plugin.openProject(project);
			});
			line.createEl('button', { text: 'Remove', attr: { type: 'button' } }).addEventListener('click', () => {
				void this.removeRootProject(file, row.path);
			});
		}
		const taken = new Set(using.map((row) => row.path));
		this.rootSuggest = mountRootLinkField(this.app, panel, () => {
			return listProjectNotes(this.app).filter((row) => !taken.has(row.path)).map((row) => {
				const slash = row.path.replace(/\\/g, '/').lastIndexOf('/');
				return { path: row.path, name: row.name, parent: slash >= 0 ? row.path.slice(0, slash) : '', aliases: [] };
			});
		}, (path) => {
			void this.addRootProject(file, path);
		}, 'Add a project');
	}

	private rootLinkDest(link: string, sourcePath: string): string | null {
		const dest = this.app.metadataCache.getFirstLinkpathDest(link, sourcePath);
		return dest instanceof TFile ? dest.path : null;
	}

	private async addRootProject(rootFile: TFile, projectPath: string): Promise<void> {
		const project = this.app.vault.getAbstractFileByPath(projectPath);
		if (!(project instanceof TFile) || !isDecafProjectFile(this.app, project)) return;
		const markdown = await skillNoteText(this.app, project);
		const current = readRoots(markdown);
		if (current.error) return;
		const links = current.links ?? [];
		const root = { path: rootFile.path, name: rootFile.basename, id: this.rootDraft?.name ?? '' };
		if (projectUsesRoot(links, root, (link) => this.rootLinkDest(link, project.path))) {
			await this.refresh(true);
			return;
		}
		await saveSkillDocument(this.app, project, writeRootLinks(markdown, [...links, rootLinkTarget(rootFile)]));
		this.plugin.refreshOpenChats();
		await this.refresh(true);
	}

	private async removeRootProject(rootFile: TFile, projectPath: string): Promise<void> {
		const project = this.app.vault.getAbstractFileByPath(projectPath);
		if (!(project instanceof TFile)) return;
		if (!await askConfirm(this.app, 'Remove project', 'Remove this root from that project? The project note stays.', 'Remove')) return;
		const markdown = await skillNoteText(this.app, project);
		const current = readRoots(markdown);
		if (current.error || current.links === null) return;
		const root = { path: rootFile.path, name: rootFile.basename, id: this.rootDraft?.name ?? '' };
		await saveSkillDocument(this.app, project, writeRootLinks(markdown, linksWithoutRoot(current.links, root, (link) => this.rootLinkDest(link, project.path))));
		this.plugin.refreshOpenChats();
		await this.refresh(true);
	}

	private drawRootForm(side: HTMLElement, file: TFile): void {
		const draft = this.rootDraft;
		if (!draft) return;
		const form = side.createDiv({ cls: 'decaf-note-config' });
		rootField(form, 'Name', draft.name, 'Root name', (value) => {
			draft.name = value;
		});
		rootSelect(form, 'Type', [
			{ value: 'vault', label: 'Vault' },
			{ value: 'code', label: 'Code' },
			{ value: 'folder', label: 'Folder' },
		], draft.type, (value) => {
			if (value === 'vault' || value === 'code' || value === 'folder') draft.type = value;
		});
		rootSelect(form, 'Version control', [
			{ value: 'none', label: 'None' },
			{ value: 'git', label: 'Git' },
		], draft.versionControl, (value) => {
			if (value === 'none' || value === 'git') draft.versionControl = value;
		});
		rootSelect(form, 'Writes', [
			{ value: 'allow', label: 'Allow' },
			{ value: 'refuse', label: 'Refuse' },
		], draft.writes, (value) => {
			if (value === 'allow' || value === 'refuse') draft.writes = value;
		});
		form.createDiv({ cls: 'decaf-project-label', text: 'Folders' });
		const paths = form.createDiv({ cls: 'decaf-note-config-list' });
		const machine = machineName(this.app.loadLocalStorage(MACHINE_KEY));
		const here = this.rootRows[0];
		const hereSet = thisComputerHasFolder(this.rootRows, machine) || this.thisComputerEdit;
		if (here && here.machine === machine && hereSet) {
			this.drawThisComputerFolder(paths, here);
		} else {
			paths.createDiv({ cls: 'decaf-project-error', text: missingThisComputerFolder(machine) });
			paths.createEl('button', { text: 'Add for this computer', attr: { type: 'button' } }).addEventListener('click', () => {
				void this.addThisComputerFolder();
			});
		}
		this.rootRows.forEach((row, index) => {
			if (index === 0 && row.machine === machine) return;
			const line = paths.createDiv({ cls: 'decaf-note-config-row' });
			const name = line.createEl('input', { attr: { type: 'text', placeholder: 'Computer' } });
			name.value = row.machine;
			name.addEventListener('input', () => {
				row.machine = name.value;
			});
			const folder = line.createEl('input', { attr: { type: 'text', placeholder: 'Folder' } });
			folder.value = row.folder;
			folder.addEventListener('input', () => {
				row.folder = folder.value;
			});
			line.createEl('button', { text: 'Remove', attr: { type: 'button' } }).addEventListener('click', () => {
				this.rootRows = this.rootRows.filter((_, at) => at !== index);
				void this.refresh(true);
			});
		});
		form.createEl('button', { text: 'Add computer', attr: { type: 'button' } }).addEventListener('click', () => {
			this.rootRows = [...this.rootRows, { machine: '', folder: '' }];
			void this.refresh(true);
		});
		if (this.rootError) form.createDiv({ cls: 'decaf-project-error', text: this.rootError });
		form.createEl('button', { text: 'Save', cls: 'mod-cta', attr: { type: 'button' } }).addEventListener('click', () => {
			void this.saveRootForm(file);
		});
	}

	private drawThisComputerFolder(paths: HTMLElement, row: { machine: string; folder: string }): void {
		const line = paths.createDiv({ cls: 'decaf-note-config-row' });
		line.createSpan({ cls: 'decaf-root-id', text: thisComputerRowLabel(row.machine) });
		const folder = line.createEl('input', { attr: { type: 'text', placeholder: 'Folder' } });
		folder.value = row.folder;
		folder.addEventListener('input', () => {
			row.folder = folder.value;
		});
		line.createEl('button', { text: 'Browse', attr: { type: 'button' } }).addEventListener('click', () => {
			void this.browseRootFolder(row);
		});
	}

	private async addThisComputerFolder(): Promise<void> {
		const machine = machineName(this.app.loadLocalStorage(MACHINE_KEY));
		let row = this.rootRows[0];
		if (!row || row.machine !== machine) {
			row = { machine, folder: '' };
			this.rootRows = [row, ...this.rootRows];
		}
		await this.browseRootFolder(row);
	}

	private async browseRootFolder(row: { machine: string; folder: string }): Promise<void> {
		const chosen = await pickDirectory(row.folder);
		if (!chosen.path) {
			if (chosen.unavailable) {
				this.rootError = 'The folder dialog is not available. Type the folder path.';
				this.thisComputerEdit = true;
				await this.refresh(true);
			}
			return;
		}
		row.folder = chosen.path;
		this.thisComputerEdit = false;
		this.rootError = '';
		await this.refresh(true);
	}

	private async saveRootForm(file: TFile): Promise<void> {
		const draft = this.rootDraft;
		if (!draft || this.rootSaving) return;
		const machine = machineName(this.app.loadLocalStorage(MACHINE_KEY));
		const packed = rootPathsFromRows(this.rootRows.filter((row) => row.machine.trim() !== machine || row.folder.trim()));
		if ('error' in packed) {
			this.rootError = packed.error;
			await this.refresh(true);
			return;
		}
		const here = packed.paths[machine];
		if (here) {
			const checked = inspectRootFolder(here, vaultBasePath(this.app));
			if ('error' in checked) {
				this.rootError = checked.error;
				await this.refresh(true);
				return;
			}
			packed.paths[machine] = checked.path;
		}
		const note: RootNote = {
			name: draft.name.trim(),
			type: draft.type,
			versionControl: draft.versionControl,
			writes: draft.writes,
			paths: packed.paths,
		};
		const taken = listRootNotes(this.app).filter((row) => row.path !== file.path).map((row) => row.id);
		const problem = rootConfigProblem(note, taken);
		if (problem) {
			this.rootError = problem;
			await this.refresh(true);
			return;
		}
		this.rootSaving = true;
		try {
			const text = await rootNoteText(this.app, file);
			const parsed = readRootNote(text);
			if ('error' in parsed) {
				this.rootError = parsed.error;
				return;
			}
			await saveRootDocument(this.app, file, writeRootNote(text, note));
			this.rootDraft = null;
			this.rootSaved = '';
			this.rootError = '';
			this.thisComputerEdit = false;
			this.plugin.refreshOpenChats();
		} catch (error) {
			this.rootError = error instanceof Error ? error.message : 'That root could not be saved.';
		} finally {
			this.rootSaving = false;
		}
		await this.refresh(true);
	}

	private rootFormBusy(): boolean {
		if (this.rootSaving) return true;
		if (!this.rootDraft) return false;
		if (rootFormKey(this.rootDraft, this.rootRows) !== this.rootSaved) return true;
		const active = this.contentEl.ownerDocument.activeElement;
		return active !== null && this.contentEl.contains(active);
	}

	private schedule(): void {
		if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
		this.refreshTimer = window.setTimeout(() => {
			this.refreshTimer = null;
			void this.refresh();
		}, 80);
	}

	private renderProject(side: HTMLElement, chain: ResolvedProject[]): void {
		this.renderSide(side, chain, null);
	}

	private renderChat(side: HTMLElement, chat: TFile, chain: ResolvedProject[]): void {
		this.renderSide(side, chain, chat.path);
	}

	private renderSide(side: HTMLElement, chain: ResolvedProject[], currentChat: string | null): void {
		const selected = this.selectedProject(chain);
		if (!selected) {
			side.createDiv({ cls: 'decaf-empty', text: 'This project note is missing.' });
			return;
		}
		const file = this.app.vault.getAbstractFileByPath(selected.path);
		if (!(file instanceof TFile)) {
			side.createDiv({ cls: 'decaf-empty', text: 'This project note is missing.' });
			return;
		}
		this.selectedPath = selected.path;
		this.renderPath(side, chain);
		if (chain.length > 1) this.renderLevels(side, chain, selected.path);
		const tab = this.activeTab();
		this.renderTabs(side, tab);
		const editor = tab === 'brief' || tab === 'decisions';
		const panel = side.createDiv({
			cls: editor ? 'decaf-project-panel is-editor' : 'decaf-project-panel',
			attr: { role: 'tabpanel', 'aria-labelledby': `decaf-project-tab-${tab}` },
		});
		const markdown = selected.markdown;
		if (tab === 'brief') this.renderSection(panel, file, 'Brief', headingSection(markdown, 'Brief') ?? '');
		else if (tab === 'decisions') this.renderSection(panel, file, 'Decisions', headingSection(markdown, 'Decisions') ?? '');
		else if (tab === 'todos') this.renderTodos(panel, file, markdown);
		else if (tab === 'chats') this.renderChats(panel, file, currentChat);
		else this.renderConfig(panel, file, markdown, chain, currentChat);
	}

	private selectedProject(chain: ResolvedProject[]): ResolvedProject | null {
		if (chain.length === 0) return null;
		return chain.find((row) => row.path === this.selectedPath) ?? chain[chain.length - 1] ?? null;
	}

	private renderPath(side: HTMLElement, chain: ResolvedProject[]): void {
		const head = side.createDiv({ cls: 'decaf-project-head' });
		const heading = head.createEl('h2', { cls: 'decaf-project-path' });
		chain.forEach((row, index) => {
			if (index > 0) heading.createSpan({ cls: 'decaf-project-path-sep', text: ' / ' });
			const file = this.app.vault.getAbstractFileByPath(row.path);
			const link = heading.createEl('a', {
				cls: 'internal-link',
				text: row.name,
				href: row.path,
				attr: { 'data-href': row.path, title: row.path },
			});
			link.addEventListener('click', (event) => {
				event.preventDefault();
				event.stopPropagation();
				if (file instanceof TFile) void this.plugin.openProject(file);
			});
		});
	}

	private renderLevels(side: HTMLElement, chain: ResolvedProject[], selectedPath: string): void {
		const tabs = side.createDiv({
			cls: 'decaf-project-levels',
			attr: { role: 'tablist', 'aria-label': 'Project level' },
		});
		for (const row of chain) {
			const selected = row.path === selectedPath;
			const button = tabs.createEl('button', {
				cls: selected ? 'decaf-project-level is-active' : 'decaf-project-level',
				text: row.name,
				attr: {
					type: 'button',
					role: 'tab',
					'aria-selected': selected ? 'true' : 'false',
					title: row.path,
				},
			});
			button.addEventListener('click', () => {
				if (this.selectedPath === row.path) return;
				void this.chooseLevel(row.path);
			});
		}
	}

	private async chooseLevel(path: string): Promise<void> {
		await this.flushSections();
		this.selectedPath = path;
		await this.refresh(true);
	}

	private renderTabs(side: HTMLElement, active: ProjectSideTab): void {
		const tabs = side.createDiv({
			cls: 'decaf-project-tabs',
			attr: { role: 'tablist', 'aria-label': 'Decaf project' },
		});
		for (const tab of PROJECT_SIDE_TABS) {
			const selected = tab.id === active;
			const button = tabs.createEl('button', {
				cls: selected ? 'decaf-project-tab is-active' : 'decaf-project-tab',
				text: tab.label,
				attr: {
					type: 'button',
					role: 'tab',
					id: `decaf-project-tab-${tab.id}`,
					'aria-selected': selected ? 'true' : 'false',
				},
			});
			button.addEventListener('click', () => {
				if (this.activeTab() === tab.id) return;
				void this.chooseTab(tab.id);
			});
		}
	}

	private activeTab(): ProjectSideTab {
		return projectSideTab(this.app.loadLocalStorage(PROJECT_SIDE_TAB_KEY));
	}

	private async chooseTab(tab: ProjectSideTab): Promise<void> {
		await this.flushSections();
		this.app.saveLocalStorage(PROJECT_SIDE_TAB_KEY, tab);
		await this.refresh(true);
	}

	private renderSection(side: HTMLElement, file: TFile, title: 'Brief' | 'Decisions', body: string): void {
		this.sectionPath = file.path;
		const host = side.createDiv({ cls: 'decaf-project-section' });
		const section: SectionEditor = { title, host, editor: null, fallback: null, saved: body, timer: null };
		this.sections.push(section);
		if (!this.editorFailed) {
			const mounted = mountComposerEditor(this.app, host, this.leaf, this.ensureScope(), () => file, body, {
				placeholder: title === 'Brief' ? 'Brief' : 'Decisions',
				onChange: () => this.sectionChanged(section, file),
				sourceMode: sectionSourceMode(this.app),
				getMode: () => 'source',
			});
			if (mounted) {
				section.editor = mounted;
				mounted.setSourceMode(sectionSourceMode(this.app));
				host.addEventListener('focusout', () => {
					window.setTimeout(() => {
						void this.leaveSection(section, file);
					}, 0);
				});
				return;
			}
			this.editorFailed = true;
		}
		const input = host.createEl('textarea', { cls: 'decaf-project-fallback', attr: { spellcheck: 'true' } });
		input.value = body;
		input.addEventListener('input', () => this.sectionChanged(section, file));
		input.addEventListener('blur', () => {
			void this.leaveSection(section, file);
		});
		section.fallback = input;
	}

	private renderChats(side: HTMLElement, file: TFile, currentChat: string | null): void {
		const create = side.createEl('button', { text: 'New chat', attr: { type: 'button' } });
		create.addClass('decaf-project-new-chat');
		create.addEventListener('click', () => {
			void this.newChat(file);
		});
		const chats = chatsInProject(this.app, file.path);
		if (chats.length === 0) side.createDiv({ cls: 'decaf-menu-empty', text: 'No chats yet.' });
		for (const chat of chats) {
			const current = chat.path === currentChat;
			const button = side.createEl('button', {
				cls: current ? 'decaf-menu-chat is-open' : 'decaf-menu-chat',
				attr: { type: 'button', title: chat.path },
			});
			button.createSpan({ cls: 'decaf-menu-chat-name', text: chat.name });
			button.addEventListener('click', () => {
				const open = this.app.vault.getAbstractFileByPath(chat.path);
				if (open instanceof TFile) void this.plugin.openChat(open);
			});
		}
	}

	private renderConfig(side: HTMLElement, file: TFile, markdown: string, chain: ResolvedProject[], currentChat: string | null): void {
		if (currentChat) this.renderChatProject(side, currentChat);
		const index = chain.findIndex((row) => row.path === file.path);
		const ancestors = index > 0 ? chain.slice(0, index) : [];
		side.createDiv({ cls: 'decaf-project-label', text: 'Roots' });
		this.renderInheritedRoots(side, ancestors);
		this.renderRoots(side, file, markdown, ancestors);
		side.createDiv({ cls: 'decaf-project-label', text: 'Defaults' });
		this.renderInheritedDefaults(side, markdown, ancestors);
		this.renderDefaults(side, file, markdown);
	}

	private renderChatProject(side: HTMLElement, chatPath: string): void {
		const chat = this.app.vault.getAbstractFileByPath(chatPath);
		if (!(chat instanceof TFile)) return;
		side.createDiv({ cls: 'decaf-project-label', text: 'Project' });
		const filed = chatProjectPath(this.app, chat);
		const project = filed ? this.app.vault.getAbstractFileByPath(filed) : null;
		const row = side.createDiv({ cls: 'decaf-root' });
		row.createSpan({
			cls: 'decaf-root-id',
			text: project instanceof TFile ? project.basename : 'No project',
			attr: { title: filed ?? '' },
		});
		const change = row.createEl('button', { text: 'Change', attr: { type: 'button' } });
		change.addEventListener('click', () => {
			void this.chooseChatProject(chat);
		});
		if (!folderNoteSettings(this.app)) return;
		const move = side.createEl('label', { cls: 'decaf-project-todo' });
		const box = move.createEl('input', { attr: { type: 'checkbox' } });
		box.checked = this.moveChat;
		move.createSpan({ text: 'Move into the project folder' });
		box.addEventListener('change', () => {
			this.moveChat = box.checked;
		});
	}

	private async chooseChatProject(chat: TFile): Promise<void> {
		const projects = listProjectNotes(this.app);
		const current = chatProjectPath(this.app, chat);
		const chosen = await askChatProject(this.app, projects, current);
		if (chosen === undefined || chosen === current) return;
		if (!chosen) {
			await fileChatInProject(this.app, chat, null, false);
			this.plugin.refreshOpenChats();
			await this.plugin.syncProjectSide(false);
			return;
		}
		const project = this.app.vault.getAbstractFileByPath(chosen);
		if (!(project instanceof TFile)) return;
		const move = this.moveChat && projectFolderForChat(this.app, project) !== null;
		await fileChatInProject(this.app, chat, project, move);
		this.plugin.refreshOpenChats();
		await this.plugin.syncProjectSide(true);
	}

	private renderInheritedRoots(side: HTMLElement, ancestors: ResolvedProject[]): void {
		if (ancestors.length === 0) return;
		const machine = machineName(this.app.loadLocalStorage(MACHINE_KEY));
		const seen = new Set<string>();
		let shown = false;
		for (const ancestor of ancestors) {
			const extra = extraRoots(this.app, ancestor.markdown, ancestor.path, machine, vaultBasePath(this.app));
			if ('error' in extra) {
				side.createDiv({ cls: 'decaf-project-error', text: extra.error });
				return;
			}
			for (const root of extra.roots) {
				const key = (root.link || root.id).toLowerCase();
				if (key && seen.has(key)) continue;
				if (key) seen.add(key);
				if (!shown) {
					side.createDiv({ cls: 'decaf-picker-desc', text: 'Inherited roots stay on this project.' });
					shown = true;
				}
				const row = side.createDiv({ cls: 'decaf-root' });
				mountRootNoteLink(this.app, row, root.link, ancestor.path, root.id || root.link);
				row.createSpan({ cls: 'decaf-root-path', text: rootChipText(root, machine) });
			}
		}
	}

	private renderInheritedDefaults(side: HTMLElement, markdown: string, ancestors: ResolvedProject[]): void {
		if (ancestors.length === 0) return;
		const lines: string[] = [];
		if (!frontmatterAccount(markdown)) {
			const found = nearestAncestor(ancestors, (row) => frontmatterAccount(row.markdown));
			if (found) lines.push(`Account ${found.value} from ${found.name}.`);
		}
		if (!frontmatterModel(markdown)) {
			const found = nearestAncestor(ancestors, (row) => frontmatterModel(row.markdown));
			if (found) lines.push(`Model ${found.value} from ${found.name}.`);
		}
		if (!frontmatterValue(markdown, 'context')) {
			const found = nearestAncestor(ancestors, (row) => frontmatterValue(row.markdown, 'context'));
			if (found) lines.push(`Context ${found.value} from ${found.name}.`);
		}
		if (!frontmatterValue(markdown, 'effort')) {
			const found = nearestAncestor(ancestors, (row) => frontmatterValue(row.markdown, 'effort'));
			if (found) lines.push(`Effort ${found.value} from ${found.name}.`);
		}
		if (!storedApproval(markdown)) {
			const found = nearestAncestor(ancestors, (row) => storedApproval(row.markdown));
			if (found) lines.push(`Approval ${found.value} from ${found.name}.`);
		}
		for (const line of lines) side.createDiv({ cls: 'decaf-picker-desc', text: line });
	}

	private sectionChanged(section: SectionEditor, file: TFile): void {
		if (section.timer !== null) window.clearTimeout(section.timer);
		section.timer = window.setTimeout(() => {
			section.timer = null;
			void this.flushSection(section, file);
		}, SAVE_MS);
	}

	private async flushSection(section: SectionEditor, file: TFile): Promise<void> {
		if (section.timer !== null) {
			window.clearTimeout(section.timer);
			section.timer = null;
		}
		const text = sectionValue(section);
		if (text === section.saved) return;
		this.savingSection = true;
		try {
			const markdown = await skillNoteText(this.app, file);
			const next = writeHeadingSection(markdown, section.title, text);
			await saveSkillDocument(this.app, file, next);
			section.saved = text;
		} finally {
			this.savingSection = false;
		}
	}

	private async leaveSection(section: SectionEditor, file: TFile): Promise<void> {
		if (this.sectionHasFocus(section)) return;
		await this.flushSection(section, file);
		if (this.refreshPending && !this.sectionsBusy()) await this.refresh();
	}

	private async flushSections(): Promise<void> {
		const path = this.sectionPath;
		const file = path ? this.app.vault.getAbstractFileByPath(path) : null;
		if (!(file instanceof TFile)) return;
		for (const section of this.sections) await this.flushSection(section, file);
	}

	private ensureScope(): Scope {
		if (!this.scope) this.scope = new Scope(this.app.scope);
		return this.scope;
	}

	private sectionsBusy(): boolean {
		if (this.savingSection) return true;
		return this.sections.some((section) => this.sectionHasFocus(section) || sectionValue(section) !== section.saved || section.timer !== null);
	}

	private sectionHasFocus(section: SectionEditor): boolean {
		if (section.editor?.hasFocus()) return true;
		return section.fallback !== null && section.fallback.ownerDocument.activeElement === section.fallback;
	}

	private destroySections(): void {
		for (const section of this.sections) {
			if (section.timer !== null) window.clearTimeout(section.timer);
			section.editor?.destroy();
		}
		this.sections = [];
		this.sectionPath = null;
	}

	private renderTodos(side: HTMLElement, file: TFile, markdown: string): void {
		const todos = openTodos(markdown);
		if (todos.length === 0) side.createDiv({ cls: 'decaf-menu-empty', text: 'No open to-dos.' });
		for (const todo of todos) {
			const row = side.createEl('label', { cls: 'decaf-project-todo' });
			const box = row.createEl('input', { attr: { type: 'checkbox' } });
			row.createSpan({ text: todo.text || todo.raw });
			box.addEventListener('change', () => {
				void this.checkTodo(file, todo.line);
			});
		}
	}

	private renderRoots(side: HTMLElement, file: TFile, markdown: string, ancestors: ResolvedProject[]): void {
		const machine = machineName(this.app.loadLocalStorage(MACHINE_KEY));
		const extra = extraRoots(this.app, markdown, file.path, machine, vaultBasePath(this.app));
		if ('error' in extra) {
			side.createDiv({ cls: 'decaf-project-error', text: extra.error });
			return;
		}
		if (extra.roots.length === 0 && ancestors.length === 0) side.createDiv({ cls: 'decaf-menu-empty', text: 'This project uses the vault only.' });
		for (const root of extra.roots) {
			const row = side.createDiv({ cls: 'decaf-root' });
			mountRootNoteLink(this.app, row, root.link, file.path, root.id || root.link);
			row.createSpan({ cls: 'decaf-root-path', text: rootChipText(root, machine) });
			const remove = row.createEl('button', { text: 'Remove', attr: { type: 'button' } });
			remove.addEventListener('click', () => {
				void this.removeRoot(file, root.link);
			});
		}
		const linked = [...(readRoots(markdown).links ?? [])];
		for (const ancestor of ancestors) {
			for (const link of readRoots(ancestor.markdown).links ?? []) linked.push(link);
		}
		this.rootSuggest = mountRootLinkField(this.app, side, () => {
			return listRootNotes(this.app).filter((row) => rootNoteOpen(row, linked)).map(rootVaultNote);
		}, (path) => {
			void this.addRoot(file, path);
		});
	}

	private closeRootSuggest(): void {
		this.rootSuggest?.close();
		this.rootSuggest = null;
	}

	private renderDefaults(side: HTMLElement, file: TFile, markdown: string): void {
		const account = side.createEl('select');
		account.createEl('option', { text: 'Decaf default', attr: { value: '' } });
		for (const connection of this.plugin.settings.connections) {
			account.createEl('option', { text: connection.name, attr: { value: connection.id } });
		}
		account.value = frontmatterAccount(markdown) ?? '';
		account.addEventListener('change', () => {
			void this.saveAccount(file, account.value);
		});

		const model = side.createEl('input', { attr: { type: 'text', placeholder: 'Model' } });
		model.value = frontmatterModel(markdown) ?? '';
		model.addEventListener('change', () => {
			void this.saveModel(file, model.value);
		});

		const approval = side.createEl('select');
		approval.createEl('option', { text: 'Decaf default', attr: { value: '' } });
		for (const mode of ['ask', 'smart', 'always'] as ApprovalMode[]) {
			approval.createEl('option', { text: mode === 'ask' ? 'Ask' : mode === 'smart' ? 'Smart' : 'Always', attr: { value: mode } });
		}
		approval.value = storedApproval(markdown) ?? '';
		approval.addEventListener('change', () => {
			void this.saveApproval(file, approval.value);
		});

		const context = frontmatterValue(markdown, 'context');
		if (context) side.createDiv({ cls: 'decaf-picker-desc', text: `Context ${context}` });
		const effort = frontmatterValue(markdown, 'effort');
		if (effort) side.createDiv({ cls: 'decaf-picker-desc', text: `Effort ${effort}` });
		const fallback = defaultConnection(this.plugin.settings);
		if (fallback) side.createDiv({ cls: 'decaf-picker-desc', text: `Unset values use ${fallback.name}.` });
	}

	private async newChat(project: TFile): Promise<void> {
		const chat = await createChatInProject(this.app, project);
		await this.plugin.openChat(chat, true);
	}

	private async checkTodo(file: TFile, line: number): Promise<void> {
		const markdown = await skillNoteText(this.app, file);
		const next = toggleTodoLine(markdown, line, true);
		if ('error' in next) return;
		await saveSkillDocument(this.app, file, next.text);
		await this.refresh();
	}

	private async removeRoot(file: TFile, link: string): Promise<void> {
		if (!await askConfirm(this.app, 'Remove root', 'Remove this root from this project? The root note stays.', 'Remove')) return;
		const markdown = await skillNoteText(this.app, file);
		const current = readRoots(markdown);
		if (current.error || current.links === null) return;
		await saveSkillDocument(this.app, file, writeRootLinks(markdown, current.links.filter((item) => item !== link)));
		await this.refresh();
	}

	private async addRoot(file: TFile, notePath: string): Promise<void> {
		const match = this.app.vault.getAbstractFileByPath(notePath);
		if (!(match instanceof TFile)) return;
		const markdown = await skillNoteText(this.app, file);
		const current = readRoots(markdown);
		const links = current.links ?? [];
		const target = rootLinkTarget(match);
		if (!links.includes(target)) await saveSkillDocument(this.app, file, writeRootLinks(markdown, [...links, target]));
		await this.refresh();
	}

	private async saveAccount(file: TFile, accountId: string): Promise<void> {
		const markdown = await skillNoteText(this.app, file);
		await saveSkillDocument(this.app, file, accountId ? setChatAccount(markdown, accountId) : removeFrontmatterKey(markdown, 'decaf-account'));
		await this.refresh();
	}

	private async saveModel(file: TFile, model: string): Promise<void> {
		const markdown = await skillNoteText(this.app, file);
		const trimmed = model.trim();
		const next = trimmed
			? setChatChoice(markdown, { model: trimmed, context: parseContext(frontmatterValue(markdown, 'context')), effort: frontmatterValue(markdown, 'effort') })
			: removeFrontmatterKey(removeFrontmatterKey(removeFrontmatterKey(markdown, 'model'), 'context'), 'effort');
		await saveSkillDocument(this.app, file, next);
		await this.refresh();
	}

	private async saveApproval(file: TFile, value: string): Promise<void> {
		const markdown = await skillNoteText(this.app, file);
		const mode = value === 'smart' || value === 'always' || value === 'ask' ? value : null;
		await saveSkillDocument(this.app, file, writeApproval(markdown, mode));
		await this.refresh();
	}
}

function nearestAncestor(ancestors: ResolvedProject[], read: (row: ResolvedProject) => string | null): { name: string; value: string } | null {
	for (let i = ancestors.length - 1; i >= 0; i -= 1) {
		const row = ancestors[i];
		if (!row) continue;
		const value = read(row);
		if (value) return { name: row.name, value };
	}
	return null;
}

function hostProjectPath(host: { kind: 'project'; path: string } | { kind: 'chat'; chatPath: string; projectPath: string } | { kind: 'root'; path: string } | null): string | null {
	if (!host) return null;
	if (host.kind === 'chat') return host.projectPath;
	return host.path;
}

function rootFormKey(note: RootNote, rows: readonly { machine: string; folder: string }[]): string {
	return JSON.stringify({
		name: note.name,
		type: note.type,
		versionControl: note.versionControl,
		writes: note.writes,
		rows,
	});
}

function rootField(parent: HTMLElement, label: string, value: string, placeholder: string, onInput: (value: string) => void): void {
	const field = parent.createDiv({ cls: 'decaf-menu-field' });
	field.createSpan({ text: label });
	const input = field.createEl('input', { attr: { type: 'text', placeholder } });
	input.value = value;
	input.addEventListener('input', () => onInput(input.value));
}

function rootSelect(parent: HTMLElement, label: string, choices: readonly { value: string; label: string }[], current: string, onChange: (value: string) => void): void {
	const field = parent.createDiv({ cls: 'decaf-menu-field' });
	field.createSpan({ text: label });
	const select = field.createEl('select');
	for (const choice of choices) {
		const option = select.createEl('option', { text: choice.label });
		option.value = choice.value;
	}
	select.value = current;
	select.addEventListener('change', () => onChange(select.value));
}

function sectionValue(section: SectionEditor): string {
	if (section.editor) return section.editor.value;
	return section.fallback?.value ?? section.saved;
}

function sectionSourceMode(app: DecafProjectSideView['app']): boolean {
	const vault = app.vault as { getConfig?: (key: string) => unknown };
	return vault.getConfig?.('livePreview') === false;
}
