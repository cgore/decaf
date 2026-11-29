import { Plugin, TFile } from 'obsidian';
import { createChatFile, isDecafChatFile } from './chat-files';
import { DecafChatView, VIEW_TYPE_DECAF } from './chat-view';
import { DecafSettingTab, DEFAULT_SETTINGS, type DecafSettings } from './settings';

export default class DecafPlugin extends Plugin {
	settings: DecafSettings = DEFAULT_SETTINGS;

	override async onload(): Promise<void> {
		await this.loadSettings();
		this.registerView(VIEW_TYPE_DECAF, (leaf) => new DecafChatView(leaf, this));
		this.addSettingTab(new DecafSettingTab(this.app, this));

		this.addRibbonIcon('coffee', 'New Decaf chat', () => {
			void this.newChat();
		});
		this.addCommand({
			id: 'new-chat',
			name: 'New chat',
			callback: () => {
				void this.newChat();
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
		this.registerEvent(this.app.workspace.on('file-menu', (menu, file) => {
			if (!(file instanceof TFile) || !isDecafChatFile(this.app, file)) return;
			menu.addItem((item) => {
				item.setTitle('Open in Decaf').setIcon('coffee').onClick(() => {
					void this.openChat(file);
				});
			});
		}));
	}

	override onunload(): void {
		this.app.workspace.detachLeavesOfType(VIEW_TYPE_DECAF);
	}

	async loadSettings(): Promise<void> {
		this.settings = Object.assign({}, DEFAULT_SETTINGS, await this.loadData());
	}

	async saveSettings(): Promise<void> {
		await this.saveData(this.settings);
	}

	private async newChat(): Promise<void> {
		const file = await createChatFile(this.app);
		await this.openChat(file, true);
	}

	private async openChat(file: TFile, forceNew = false): Promise<void> {
		if (!forceNew) {
			const open = this.app.workspace.getLeavesOfType(VIEW_TYPE_DECAF).find((leaf) => {
				return leaf.view instanceof DecafChatView && leaf.view.file?.path === file.path;
			});
			if (open) {
				this.app.workspace.revealLeaf(open);
				return;
			}
		}
		const leaf = this.app.workspace.getLeaf('tab');
		await leaf.setViewState({
			type: VIEW_TYPE_DECAF,
			active: true,
			state: { file: file.path },
		});
		this.app.workspace.revealLeaf(leaf);
		if (leaf.view instanceof DecafChatView) leaf.view.focusComposer();
	}
}
