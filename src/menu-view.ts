import { FileView, ItemView, setIcon, TFile, WorkspaceLeaf, type ViewStateResult } from 'obsidian';
import { isDecafChatFile } from './chat-files';
import { VIEW_TYPE_DECAF } from './chat-view';
import type DecafPlugin from './main';
import { recentChats, recentListOpen, type RecentChat } from './menu';
import { pathInConfigDir } from './note-text';
import { openDecafHotkeys, openDecafSettings } from './open-settings';

export const VIEW_TYPE_DECAF_MENU = 'decaf-menu';

export class DecafMenuView extends ItemView {
	private readonly plugin: DecafPlugin;
	private recentOpen = true;
	private refreshTimer: number | null = null;
	private drawn = '';
	private known = new Set<string>();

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
		return { ...super.getState(), recentOpen: this.recentOpen };
	}

	override async setState(state: unknown, result: ViewStateResult): Promise<void> {
		this.recentOpen = recentListOpen(state, this.recentOpen);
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
			if (this.recentOpen) this.schedule();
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
		if (this.known.has(file.path) || isDecafChatFile(this.app, file)) this.schedule();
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
		const listed = this.recentOpen ? recentChats(found) : [];
		const open = this.recentOpen ? openChatPaths(this.app) : [];
		const signature = [
			this.recentOpen ? 'open' : 'closed',
			String(found.length),
			...listed.map((chat) => `${chat.mtime}\t${chat.path}\t${chat.name}`),
			...open,
		].join('\n');
		this.known = new Set(found.map((chat) => chat.path));
		if (signature === this.drawn && this.contentEl.querySelector('.decaf-menu')) return;
		this.drawn = signature;
		const list = this.contentEl.querySelector('.decaf-menu-list');
		const scroll = list instanceof HTMLElement ? list.scrollTop : 0;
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

		const fold = root.createEl('button', {
			cls: 'decaf-menu-fold',
			attr: { type: 'button', 'aria-expanded': this.recentOpen ? 'true' : 'false' },
		});
		const chevron = fold.createSpan({ cls: 'decaf-menu-fold-icon', attr: { 'aria-hidden': 'true' } });
		setIcon(chevron, this.recentOpen ? 'chevron-down' : 'chevron-right');
		fold.createSpan({ text: 'Recent chats' });
		if (found.length > 0) fold.createSpan({ cls: 'decaf-menu-count', text: String(found.length) });
		fold.addEventListener('click', () => {
			this.recentOpen = !this.recentOpen;
			this.render();
			void this.app.workspace.requestSaveLayout();
		});

		if (!this.recentOpen) return;
		const chats = root.createDiv({ cls: 'decaf-menu-list' });
		if (listed.length === 0) {
			chats.createDiv({ cls: 'decaf-menu-empty', text: 'No chats yet.' });
		}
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

	private action(bar: HTMLElement, icon: string, label: string, tooltip: string, onClick: () => void): void {
		const button = bar.createEl('button', {
			cls: 'decaf-menu-action',
			attr: { type: 'button', 'aria-label': tooltip, title: tooltip },
		});
		const glyph = button.createSpan({ cls: 'decaf-menu-action-icon', attr: { 'aria-hidden': 'true' } });
		setIcon(glyph, icon);
		button.createSpan({ cls: 'decaf-menu-action-label', text: label });
		button.addEventListener('click', onClick);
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
