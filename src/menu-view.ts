import { existsSync } from 'fs';
import path from 'path';
import { FileView, ItemView, setIcon, TFile, WorkspaceLeaf, type ViewStateResult } from 'obsidian';
import { isDecafChatFile, isDecafRootFile } from './chat-files';
import { VIEW_TYPE_DECAF } from './chat-view';
import { pickDirectory } from './desktop';
import { probeRepo } from './git-repo';
import type DecafPlugin from './main';
import { MACHINE_KEY, machineName } from './machine';
import { recentChats, recentListOpen, rootsListOpen, type RecentChat } from './menu';
import { configFolderName, pathInConfigDir } from './note-text';
import { openDecafHotkeys, openDecafSettings } from './open-settings';
import { createRootFile, rootNoteText, saveRootDocument } from './root-files';
import { readRootNote, suggestRootKind, writeRootFields, type RootType, type RootVersionControl, type RootWrites } from './root-note';
import { inspectRootFolder } from './root-path';
import { listRootNotes } from './root-records';
import { rootIdFor } from './roots';
import { vaultBasePath } from './turn-context';

export const VIEW_TYPE_DECAF_MENU = 'decaf-menu';

export class DecafMenuView extends ItemView {
	private readonly plugin: DecafPlugin;
	private recentOpen = true;
	private rootsOpen = true;
	private refreshTimer: number | null = null;
	private drawn = '';
	private known = new Set<string>();
	private rootPanel: 'add' | null = null;
	private rootConfigPath: string | null = null;
	private rootError = '';
	private rootSaving = false;
	private rootProbeToken = 0;
	private rootFormGeneration = 0;
	private rootDraft: RootDraft = emptyRootDraft();
	private rootConfigDraft: RootConfigDraft | null = null;

	constructor(leaf: WorkspaceLeaf, plugin: DecafPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return VIEW_TYPE_DECAF_MENU;
	}

	getIcon(): string {
		return 'coffee';
	}

	getDisplayText(): string {
		return 'Decaf';
	}

	override getState(): Record<string, unknown> {
		return { ...super.getState(), recentOpen: this.recentOpen, rootsOpen: this.rootsOpen };
	}

	override async setState(state: unknown, result: ViewStateResult): Promise<void> {
		this.recentOpen = recentListOpen(state, this.recentOpen);
		this.rootsOpen = rootsListOpen(state, this.rootsOpen);
		await super.setState(state, result);
		this.render();
	}

	protected override async onOpen(): Promise<void> {
		this.render();
		this.registerEvent(this.app.vault.on('create', (file) => {
			if (file instanceof TFile && file.extension === 'md') this.schedule();
		}));
		this.registerEvent(this.app.vault.on('delete', (file) => {
			if (file instanceof TFile && (file.extension === 'md' || this.known.has(file.path))) this.schedule();
		}));
		this.registerEvent(this.app.vault.on('rename', (file) => {
			if (file instanceof TFile && (file.extension === 'md' || this.known.has(file.path))) this.schedule();
		}));
		this.registerEvent(this.app.vault.on('modify', (file) => {
			if (file instanceof TFile) this.noteChanged(file);
		}));
		this.registerEvent(this.app.metadataCache.on('changed', (file) => {
			this.noteChanged(file);
		}));
		this.registerEvent(this.app.metadataCache.on('resolved', () => {
			this.schedule();
		}));
		this.registerEvent(this.app.workspace.on('active-leaf-change', () => {
			if (this.recentOpen || this.rootsOpen) this.schedule();
		}));
	}

	protected override async onClose(): Promise<void> {
		if (this.refreshTimer !== null) {
			window.clearTimeout(this.refreshTimer);
			this.refreshTimer = null;
		}
		await super.onClose();
	}

	private noteChanged(file: TFile): void {
		if (this.known.has(file.path) || isDecafChatFile(this.app, file) || isDecafRootFile(this.app, file)) this.schedule();
	}

	private schedule(): void {
		if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
		this.refreshTimer = window.setTimeout(() => {
			this.refreshTimer = null;
			this.render();
		}, 200);
	}

	private render(): void {
		const found = collectChats(this.app);
		const roots = collectRoots(this.app);
		const listed = this.recentOpen ? recentChats(found) : [];
		const rootListed = this.rootsOpen ? recentChats(roots) : [];
		const open = this.recentOpen ? openChatPaths(this.app) : [];
		const active = this.app.workspace.getActiveFile()?.path ?? '';
		if (this.rootConfigPath && !roots.some((root) => root.path === this.rootConfigPath)) {
			this.rootConfigPath = null;
			this.rootConfigDraft = null;
		}
		const signature = [
			this.recentOpen ? 'open' : 'closed',
			this.rootsOpen ? 'roots-open' : 'roots-closed',
			this.rootPanel ?? '',
			this.rootConfigPath ?? '',
			this.rootError,
			String(this.rootFormGeneration),
			String(found.length),
			String(roots.length),
			...listed.map((chat) => `${chat.mtime}\t${chat.path}\t${chat.name}`),
			...rootListed.map((root) => `${root.mtime}\t${root.path}\t${root.name}`),
			...open,
			active,
		].join('\n');
		this.known = new Set([...found, ...roots].map((item) => item.path));
		if (signature === this.drawn && this.contentEl.querySelector('.decaf-menu')) return;
		this.drawn = signature;
		const list = this.contentEl.querySelector('.decaf-menu-chats');
		const scroll = list?.instanceOf(HTMLElement) ? list.scrollTop : 0;
		this.contentEl.empty();
		const root = this.contentEl.createDiv({ cls: 'decaf-menu' });
		const bar = root.createDiv({ cls: 'decaf-menu-bar' });
		this.action(bar, 'settings', 'Config', 'Decaf settings', () => {
			openDecafSettings(this.app, this.plugin.manifest.id);
		});
		this.action(bar, 'lucide-keyboard', 'Hotkeys', 'Decaf hotkeys', () => {
			openDecafHotkeys(this.app, this.plugin.manifest.id);
		});
		this.action(bar, 'coffee', 'New chat', 'New chat', () => {
			void this.plugin.newChat();
		});

		this.fold(root, 'Recent chats', found.length, this.recentOpen, () => {
			this.recentOpen = !this.recentOpen;
		});
		if (this.recentOpen) {
			const chats = root.createDiv({ cls: 'decaf-menu-list decaf-menu-chats' });
			if (listed.length === 0) chats.createDiv({ cls: 'decaf-menu-empty', text: 'No chats yet.' });
			const openSet = new Set(open);
			for (const chat of listed) {
				const button = chats.createEl('button', {
					cls: openSet.has(chat.path) ? 'decaf-menu-chat is-open' : 'decaf-menu-chat',
					attr: { type: 'button', title: chat.path },
				});
				button.createSpan({ cls: 'decaf-menu-chat-name', text: chat.name });
				button.addEventListener('click', () => {
					const file = this.app.vault.getAbstractFileByPath(chat.path);
					if (file instanceof TFile) void this.plugin.openChat(file);
				});
			}
			if (found.length > listed.length) {
				chats.createDiv({ cls: 'decaf-menu-more', text: `${listed.length} most recent of ${found.length}` });
			}
			chats.scrollTop = scroll;
		}

		const rootsBar = root.createDiv({ cls: 'decaf-menu-roots-bar' });
		const addFolder = this.action(rootsBar, 'folder-plus', 'Add folder', 'Add an existing folder as a root', () => {
			this.toggleAddRoot();
		});
		if (this.rootPanel === 'add') addFolder.classList.add('is-open');
		if (this.rootPanel === 'add') this.renderAddRoot(root);
		else if (this.rootError && !this.rootConfigPath) root.createDiv({ cls: 'decaf-menu-empty', text: this.rootError });

		this.fold(root, 'Roots', roots.length, this.rootsOpen, () => {
			this.rootsOpen = !this.rootsOpen;
		});
		if (this.rootsOpen) {
			const notes = root.createDiv({ cls: 'decaf-menu-list decaf-menu-roots' });
			if (rootListed.length === 0) notes.createDiv({ cls: 'decaf-menu-empty', text: 'No roots yet.' });
			for (const item of rootListed) {
				const row = notes.createDiv({ cls: 'decaf-menu-root' });
				const button = row.createEl('button', {
					cls: item.path === active ? 'decaf-menu-chat is-open' : 'decaf-menu-chat',
					attr: { type: 'button', title: item.path },
				});
				button.createSpan({ cls: 'decaf-menu-chat-name', text: item.name });
				button.addEventListener('click', () => {
					void this.openRootNote(item.path);
				});
				const configuring = item.path === this.rootConfigPath;
				const configure = row.createEl('button', {
					cls: configuring ? 'decaf-menu-root-config is-open' : 'decaf-menu-root-config',
					attr: { type: 'button', 'aria-label': `Configure ${item.name}`, 'aria-expanded': configuring ? 'true' : 'false', title: 'Configure' },
				});
				configure.createSpan({ text: 'Configure' });
				configure.addEventListener('click', () => {
					void this.toggleRootConfig(item.path);
				});
				if (configuring) this.renderRootConfig(notes, item.name);
			}
			if (roots.length > rootListed.length) {
				notes.createDiv({ cls: 'decaf-menu-more', text: `${rootListed.length} most recent of ${roots.length}` });
			}
		}
	}

	private toggleAddRoot(): void {
		this.rootProbeToken += 1;
		if (this.rootPanel === 'add') {
			this.rootPanel = null;
			this.rootError = '';
			this.render();
			return;
		}
		this.rootPanel = 'add';
		this.rootConfigPath = null;
		this.rootConfigDraft = null;
		this.rootDraft = emptyRootDraft();
		this.rootError = '';
		this.render();
	}

	private renderAddRoot(root: HTMLElement): void {
		const panel = root.createDiv({ cls: 'decaf-picker decaf-menu-root-form' });
		panel.createDiv({ cls: 'decaf-picker-title', text: 'Add folder' });
		const actions = panel.createDiv({ cls: 'decaf-picker-actions' });
		const name = actions.createEl('input', { attr: { type: 'text', placeholder: 'Name' } });
		name.value = this.rootDraft.name;
		name.addEventListener('input', () => {
			this.rootDraft.name = name.value;
		});
		this.folderField(actions, this.rootDraft.folder, 'Folder path', (value) => {
			this.rootDraft.folder = value;
		}, () => {
			void this.suggestRootDraft(this.rootDraft.folder);
		});
		this.kindFields(actions, this.rootDraft, () => {
			this.rootDraft.touchedKind = true;
		});
		const browse = actions.createEl('button', { text: 'Browse', attr: { type: 'button' } });
		browse.addEventListener('click', () => {
			void this.browseRootFolder('add');
		});
		const add = actions.createEl('button', { text: 'Add', cls: 'mod-cta', attr: { type: 'button' } });
		add.addEventListener('click', () => {
			void this.addRootFolder();
		});
		const cancel = actions.createEl('button', { text: 'Cancel', attr: { type: 'button' } });
		cancel.addEventListener('click', () => {
			this.rootProbeToken += 1;
			this.rootPanel = null;
			this.rootError = '';
			this.render();
		});
		if (this.rootError) panel.createDiv({ cls: 'decaf-picker-desc', text: this.rootError });
	}

	private renderRootConfig(parent: HTMLElement, name: string): void {
		const draft = this.rootConfigDraft;
		if (!draft) return;
		const panel = parent.createDiv({ cls: 'decaf-picker decaf-menu-root-form' });
		panel.createDiv({ cls: 'decaf-picker-title', text: name });
		panel.createDiv({ cls: 'decaf-picker-desc', text: draft.path });
		const actions = panel.createDiv({ cls: 'decaf-picker-actions' });
		this.kindFields(actions, draft);
		this.folderField(actions, draft.folder, 'Folder on this computer', (value) => {
			draft.folder = value;
		}, () => undefined);
		const browse = actions.createEl('button', { text: 'Browse', attr: { type: 'button' } });
		browse.addEventListener('click', () => {
			void this.browseRootFolder('config');
		});
		const save = actions.createEl('button', { text: 'Save', cls: 'mod-cta', attr: { type: 'button' } });
		save.addEventListener('click', () => {
			void this.saveRootConfig();
		});
		const open = actions.createEl('button', { text: 'Open note', attr: { type: 'button' } });
		open.addEventListener('click', () => {
			void this.openRootNote(draft.path);
		});
		const cancel = actions.createEl('button', { text: 'Cancel', attr: { type: 'button' } });
		cancel.addEventListener('click', () => {
			this.rootConfigPath = null;
			this.rootConfigDraft = null;
			this.rootError = '';
			this.render();
		});
		if (this.rootError) panel.createDiv({ cls: 'decaf-picker-desc', text: this.rootError });
	}

	private folderField(parent: HTMLElement, value: string, placeholder: string, onInput: (value: string) => void, onBlur: () => void): void {
		const folder = parent.createEl('input', { attr: { type: 'text', placeholder } });
		folder.value = value;
		folder.addEventListener('input', () => onInput(folder.value));
		folder.addEventListener('blur', onBlur);
	}

	private kindFields(parent: HTMLElement, draft: RootKindDraft, onEdit?: () => void): void {
		this.labeledSelect(parent, 'Type', ROOT_TYPES, draft.type, (value) => {
			const next = rootType(value);
			if (!next) return;
			draft.type = next;
			onEdit?.();
		});
		this.labeledSelect(parent, 'Version control', ROOT_VERSIONS, draft.versionControl, (value) => {
			const next = rootVersion(value);
			if (!next) return;
			draft.versionControl = next;
			onEdit?.();
		});
		this.labeledSelect(parent, 'Writes', ROOT_WRITES, draft.writes, (value) => {
			const next = rootWrites(value);
			if (!next) return;
			draft.writes = next;
		});
	}

	private labeledSelect(parent: HTMLElement, label: string, choices: readonly { value: string; label: string }[], current: string, onChange: (value: string) => void): void {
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

	private async browseRootFolder(target: 'add' | 'config'): Promise<void> {
		const typed = target === 'config' ? this.rootConfigDraft?.folder ?? '' : this.rootDraft.folder;
		const chosen = await pickDirectory(typed);
		if (!chosen.path) {
			if (chosen.unavailable) {
				this.rootError = 'The folder dialog is not available. Type the folder path.';
				this.render();
			}
			return;
		}
		if (target === 'config' && this.rootConfigDraft) {
			this.rootConfigDraft.folder = chosen.path;
			this.rootFormGeneration += 1;
			this.render();
			return;
		}
		this.rootDraft.folder = chosen.path;
		this.rootFormGeneration += 1;
		this.render();
		await this.suggestRootDraft(chosen.path);
	}

	private async suggestRootDraft(folder: string): Promise<void> {
		const trimmed = folder.trim();
		if (!trimmed || this.rootDraft.touchedKind || this.rootPanel !== 'add') return;
		const token = ++this.rootProbeToken;
		const marker = configFolderName(this.app.vault.configDir);
		const hasVaultConfig = marker !== '' && existsSync(path.join(trimmed, marker));
		const probe = await probeRepo(trimmed);
		if (token !== this.rootProbeToken || this.rootDraft.touchedKind || this.rootPanel !== 'add' || !this.contentEl.isConnected) return;
		const suggestion = suggestRootKind(hasVaultConfig, probe.kind === 'repo');
		if (this.rootDraft.type === suggestion.type && this.rootDraft.versionControl === suggestion.versionControl) return;
		this.rootDraft.folder = trimmed;
		this.rootDraft.type = suggestion.type;
		this.rootDraft.versionControl = suggestion.versionControl;
		this.rootFormGeneration += 1;
		this.render();
	}

	private async addRootFolder(): Promise<void> {
		if (this.rootSaving) return;
		this.rootProbeToken += 1;
		const name = this.rootDraft.name.trim();
		if (!name) {
			this.rootError = 'Enter a name.';
			this.render();
			return;
		}
		const id = rootIdFor(name, []);
		if (id === 'vault') {
			this.rootError = 'The name vault is the running vault.';
			this.render();
			return;
		}
		if (listRootNotes(this.app).some((row) => row.id === id)) {
			this.rootError = 'That root name is already used.';
			this.render();
			return;
		}
		const checked = inspectRootFolder(this.rootDraft.folder, vaultBasePath(this.app));
		if ('error' in checked) {
			this.rootError = checked.error;
			this.render();
			return;
		}
		this.rootSaving = true;
		try {
			await createRootFile(this.app, {
				name: id,
				type: this.rootDraft.type,
				versionControl: this.rootDraft.versionControl,
				writes: this.rootDraft.writes,
				paths: { [this.machineLabel()]: checked.path },
			}, name, '');
		} catch (error) {
			this.rootError = error instanceof Error ? error.message : 'That root could not be created.';
			this.render();
			return;
		} finally {
			this.rootSaving = false;
		}
		this.rootDraft = emptyRootDraft();
		this.rootPanel = null;
		this.rootError = '';
		this.render();
	}

	private async toggleRootConfig(notePath: string): Promise<void> {
		this.rootProbeToken += 1;
		if (this.rootConfigPath === notePath) {
			this.rootConfigPath = null;
			this.rootConfigDraft = null;
			this.rootError = '';
			this.render();
			return;
		}
		const file = this.app.vault.getAbstractFileByPath(notePath);
		if (!(file instanceof TFile)) {
			this.rootError = 'That root note is missing.';
			this.render();
			return;
		}
		const parsed = readRootNote(await rootNoteText(this.app, file));
		if ('error' in parsed) {
			this.rootError = parsed.error;
			this.render();
			return;
		}
		this.rootPanel = null;
		this.rootsOpen = true;
		this.rootConfigPath = file.path;
		this.rootConfigDraft = {
			path: file.path,
			type: parsed.note.type,
			versionControl: parsed.note.versionControl,
			writes: parsed.note.writes,
			folder: parsed.note.paths[this.machineLabel()] ?? '',
		};
		this.rootError = '';
		this.render();
	}

	private async saveRootConfig(): Promise<void> {
		const draft = this.rootConfigDraft;
		const file = draft ? this.app.vault.getAbstractFileByPath(draft.path) : null;
		if (!draft || !(file instanceof TFile) || this.rootSaving) return;
		const text = await rootNoteText(this.app, file);
		const parsed = readRootNote(text);
		if ('error' in parsed) {
			this.rootError = parsed.error;
			this.render();
			return;
		}
		const paths = { ...parsed.note.paths };
		const machine = this.machineLabel();
		const folder = draft.folder.trim();
		if (!folder) delete paths[machine];
		else {
			const checked = inspectRootFolder(folder, vaultBasePath(this.app));
			if ('error' in checked) {
				this.rootError = checked.error;
				this.render();
				return;
			}
			paths[machine] = checked.path;
		}
		this.rootSaving = true;
		try {
			await saveRootDocument(this.app, file, writeRootFields(text, {
				type: draft.type,
				versionControl: draft.versionControl,
				writes: draft.writes,
				paths,
			}));
		} catch (error) {
			this.rootError = error instanceof Error ? error.message : 'That root could not be saved.';
			this.render();
			return;
		} finally {
			this.rootSaving = false;
		}
		this.rootError = '';
		this.rootFormGeneration += 1;
		this.render();
	}

	private async openRootNote(notePath: string): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(notePath);
		if (!(file instanceof TFile)) return;
		await this.app.workspace.getLeaf('tab').openFile(file);
	}

	private machineLabel(): string {
		return machineName(this.app.loadLocalStorage(MACHINE_KEY));
	}

	private fold(root: HTMLElement, label: string, count: number, open: boolean, toggle: () => void): void {
		const fold = root.createEl('button', {
			cls: 'decaf-menu-fold',
			attr: { type: 'button', 'aria-expanded': open ? 'true' : 'false' },
		});
		const chevron = fold.createSpan({ cls: 'decaf-menu-fold-icon', attr: { 'aria-hidden': 'true' } });
		setIcon(chevron, open ? 'chevron-down' : 'chevron-right');
		fold.createSpan({ text: label });
		if (count > 0) fold.createSpan({ cls: 'decaf-menu-count', text: String(count) });
		fold.addEventListener('click', () => {
			toggle();
			this.render();
			void this.app.workspace.requestSaveLayout();
		});
	}

	private action(bar: HTMLElement, icon: string, label: string, tooltip: string, onClick: () => void): HTMLButtonElement {
		const button = bar.createEl('button', {
			cls: 'decaf-menu-action',
			attr: { type: 'button', 'aria-label': tooltip, title: tooltip },
		});
		const glyph = button.createSpan({ cls: 'decaf-menu-action-icon', attr: { 'aria-hidden': 'true' } });
		setIcon(glyph, icon);
		button.createSpan({ cls: 'decaf-menu-action-label', text: label });
		button.addEventListener('click', onClick);
		return button;
	}
}

function collectChats(app: DecafMenuView['app']): RecentChat[] {
	const chats: RecentChat[] = [];
	for (const file of app.vault.getMarkdownFiles()) {
		if (pathInConfigDir(file.path, app.vault.configDir)) continue;
		if (!isDecafChatFile(app, file)) continue;
		chats.push({ path: file.path, name: file.basename, mtime: file.stat.mtime });
	}
	return chats;
}

function collectRoots(app: DecafMenuView['app']): RecentChat[] {
	return listRootNotes(app).map((root) => ({ path: root.path, name: root.name, mtime: root.mtime }));
}

interface RootKindDraft {
	type: RootType;
	versionControl: RootVersionControl;
	writes: RootWrites;
}

interface RootDraft extends RootKindDraft {
	name: string;
	folder: string;
	touchedKind: boolean;
}

interface RootConfigDraft extends RootKindDraft {
	path: string;
	folder: string;
}

const ROOT_TYPES = [
	{ value: 'vault', label: 'Vault' },
	{ value: 'code', label: 'Code' },
	{ value: 'folder', label: 'Folder' },
];

const ROOT_VERSIONS = [
	{ value: 'none', label: 'None' },
	{ value: 'git', label: 'Git' },
];

const ROOT_WRITES = [
	{ value: 'allow', label: 'Allow' },
	{ value: 'refuse', label: 'Refuse' },
];

function emptyRootDraft(): RootDraft {
	return { name: '', folder: '', type: 'folder', versionControl: 'none', writes: 'allow', touchedKind: false };
}

function rootType(value: string): RootType | null {
	if (value === 'vault' || value === 'code' || value === 'folder') return value;
	return null;
}

function rootVersion(value: string): RootVersionControl | null {
	if (value === 'none' || value === 'git') return value;
	return null;
}

function rootWrites(value: string): RootWrites | null {
	if (value === 'allow' || value === 'refuse') return value;
	return null;
}

function openChatPaths(app: DecafMenuView['app']): string[] {
	const paths: string[] = [];
	for (const leaf of app.workspace.getLeavesOfType(VIEW_TYPE_DECAF)) {
		const view = leaf.view;
		if (!(view instanceof FileView) || !view.file || paths.includes(view.file.path)) continue;
		paths.push(view.file.path);
	}
	paths.sort();
	return paths;
}
