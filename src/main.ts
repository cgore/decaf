import { MarkdownView, Plugin, TFile, type WorkspaceLeaf } from 'obsidian';
import { createChatFile, isDecafChatFile } from './chat-files';
import { createSkillFile } from './skill-files';
import { DecafChatView, VIEW_TYPE_DECAF } from './chat-view';
import { DecafMenuView, VIEW_TYPE_DECAF_MENU } from './menu-view';
import { defaultConnection, EMPTY_SETTINGS, normalizeSettings, type DecafSettings } from './connections';
import { focusedLeaf } from './leaf-focus';
import { DecafSettingTab } from './settings';

export default class DecafPlugin extends Plugin {
	settings: DecafSettings = { ...EMPTY_SETTINGS, connections: [] };
	neighborFile: string | null = null;
	private settingsTab: DecafSettingTab | null = null;

	override async onload(): Promise<void> {
		await this.loadSettings();
		this.registerView(VIEW_TYPE_DECAF, (leaf) => new DecafChatView(leaf, this));
		this.registerView(VIEW_TYPE_DECAF_MENU, (leaf) => new DecafMenuView(leaf, this));
		this.settingsTab = new DecafSettingTab(this.app, this);
		this.addSettingTab(this.settingsTab);

		this.addRibbonIcon('coffee', 'Decaf', () => {
			void this.openMenu();
		});
		this.addCommand({
			id: 'open-menu',
			name: 'Open menu',
			callback: () => {
				void this.openMenu();
			},
		});
		this.addCommand({
			id: 'new-chat',
			name: 'New chat',
			callback: () => {
				void this.newChat();
			},
		});
		this.addCommand({
			id: 'new-skill',
			name: 'New skill',
			callback: () => {
				void this.newSkill();
			},
		});
		this.addCommand({
			id: 'open-chat',
			name: 'Open current note as chat',
			checkCallback: (checking) => {
				const file = this.app.workspace.getActiveFile();
				if (!file || !isDecafChatFile(this.app, file)) return false;
				if (!checking) void this.openChat(file);
				return true;
			},
		});
		this.rememberNeighbor(focusedLeaf(this.app));
		this.registerEvent(this.app.workspace.on('active-leaf-change', (leaf) => {
			if (!this.rememberNeighbor(leaf)) return;
			for (const open of this.app.workspace.getLeavesOfType(VIEW_TYPE_DECAF)) {
				if (open.view instanceof DecafChatView) void open.view.refreshContext();
			}
		}));
		this.registerEvent(this.app.workspace.on('file-menu', (menu, file) => {
			if (!(file instanceof TFile) || !isDecafChatFile(this.app, file)) return;
			menu.addItem((item) => {
				item.setTitle('Open in Decaf').setIcon('coffee').onClick(() => {
					void this.openChat(file);
				});
			});
		}));
		this.registerEvent(this.app.workspace.on('layout-change', () => {
			this.syncOpenAsChat();
		}));
		this.registerEvent(this.app.workspace.on('file-open', () => {
			this.syncOpenAsChat();
		}));
		this.registerEvent(this.app.metadataCache.on('changed', () => {
			this.syncOpenAsChat();
		}));
		this.registerEvent(this.app.metadataCache.on('resolved', () => {
			this.syncOpenAsChat();
		}));
		this.syncOpenAsChat();
	}

	override onunload(): void {
		this.app.workspace.detachLeavesOfType(VIEW_TYPE_DECAF_MENU);
		this.settingsTab?.cancelSignIns();
		this.app.workspace.iterateAllLeaves((leaf) => {
			if (!(leaf.view instanceof MarkdownView)) return;
			for (const button of Array.from(leaf.view.containerEl.querySelectorAll('.decaf-open-chat'))) button.remove();
		});
	}

	async loadSettings(): Promise<void> {
		const saved = await this.loadData() as unknown;
		this.settings = normalizeSettings(saved);
		const legacy = !!saved && typeof saved === 'object' && !Array.isArray((saved as { connections?: unknown }).connections);
		if (legacy) await this.saveSettings();
	}

	refreshOpenChats(): void {
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_DECAF)) {
			if (leaf.view instanceof DecafChatView) leaf.view.refresh();
		}
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	private rememberNeighbor(leaf: WorkspaceLeaf | null): boolean {
		const view = leaf?.view;
		if (!(view instanceof MarkdownView) || !view.file || isDecafChatFile(this.app, view.file)) return false;
		if (this.neighborFile === view.file.path) return false;
		this.neighborFile = view.file.path;
		return true;
	}

	private async newSkill(): Promise<void> {
		const file = await createSkillFile(this.app);
		const leaf = this.app.workspace.getLeaf('tab');
		await leaf.openFile(file);
	}

	async openMenu(): Promise<void> {
		await this.app.workspace.ensureSideLeaf(VIEW_TYPE_DECAF_MENU, 'left', {
			active: true,
			reveal: true,
		});
	}

	async newChat(): Promise<void> {
		const file = await createChatFile(this.app, defaultConnection(this.settings)?.id ?? null);
		await this.openChat(file, true);
	}

	private syncOpenAsChat(): void {
		this.app.workspace.iterateAllLeaves((leaf) => {
			const view = leaf.view;
			if (!(view instanceof MarkdownView)) return;
			if (!view.containerEl.querySelector('.view-actions')) return;
			const buttons = Array.from(view.containerEl.querySelectorAll('.decaf-open-chat'));
			const file = view.file;
			const show = file instanceof TFile && isDecafChatFile(this.app, file);
			if (!show) {
				for (const button of buttons) button.remove();
				return;
			}
			for (const extra of buttons.slice(1)) extra.remove();
			if (buttons.length > 0 || view.containerEl.dataset.decafChatAction === 'adding') return;
			view.containerEl.dataset.decafChatAction = 'adding';
			try {
				const button = view.addAction('coffee', 'Open as chat', () => {
					const current = view.file;
					if (!(current instanceof TFile) || !isDecafChatFile(this.app, current)) return;
					void this.openLeafAsChat(leaf, current);
				});
				button.classList.add('decaf-open-chat');
			} finally {
				delete view.containerEl.dataset.decafChatAction;
			}
		});
	}

	private async openLeafAsChat(leaf: WorkspaceLeaf, file: TFile): Promise<void> {
		await leaf.setViewState({
			type: VIEW_TYPE_DECAF,
			active: true,
			state: { file: file.path },
		});
		await this.app.workspace.revealLeaf(leaf);
		if (leaf.view instanceof DecafChatView) leaf.view.focusComposer();
	}

	async openChat(file: TFile, forceNew = false): Promise<void> {
		if (!forceNew) {
			const open = this.app.workspace.getLeavesOfType(VIEW_TYPE_DECAF).find((leaf) => {
				return leaf.view instanceof DecafChatView && leaf.view.file?.path === file.path;
			});
			if (open) {
				await this.app.workspace.revealLeaf(open);
				return;
			}
		}
		const leaf = this.app.workspace.getLeaf('tab');
		await leaf.setViewState({
			type: VIEW_TYPE_DECAF,
			active: true,
			state: { file: file.path },
		});
		await this.app.workspace.revealLeaf(leaf);
		if (leaf.view instanceof DecafChatView) leaf.view.focusComposer();
	}
}
