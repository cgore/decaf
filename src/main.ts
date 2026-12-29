import { MarkdownView, Plugin, TFile, type WorkspaceLeaf } from 'obsidian';
import { createChatFile, isDecafChatFile } from './chat-files';
import { attachLocalFile, attachVaultFile, createEmailNote, replyToEmailFile, replyToMailboxMessage, saveEmailDraftNote, sendEmailNote } from './email-act';
import { emailFileSent, isDecafEmailFile } from './email-files';
import { createSkillFile } from './skill-files';
import { DecafChatView, VIEW_TYPE_DECAF } from './chat-view';
import { DecafMenuView, VIEW_TYPE_DECAF_MENU } from './menu-view';
import { DecafProjectView, VIEW_TYPE_DECAF_PROJECT } from './project-view';
import { adoptProjectFile, createProjectFile, fileChatInProject, isDecafProjectFile, listProjectNotes, projectFolderForChat } from './project-files';
import { askChatProject, askProjectNote } from './project-modal';
import { askConfirm } from './confirm';
import { defaultConnection, EMPTY_SETTINGS, normalizeSettings, settingsMigrated, type DecafSettings } from './connections';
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
		this.registerView(VIEW_TYPE_DECAF_PROJECT, (leaf) => new DecafProjectView(leaf, this));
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
			id: 'new-project',
			name: 'New project',
			callback: () => {
				void this.newProject();
			},
		});
		this.addCommand({
			id: 'open-project',
			name: 'Open current note as project',
			checkCallback: (checking) => {
				const file = this.app.workspace.getActiveFile();
				if (!file || !isDecafProjectFile(this.app, file)) return false;
				if (!checking) void this.openProject(file);
				return true;
			},
		});
		this.addCommand({
			id: 'file-chat',
			name: 'Add chat to project',
			checkCallback: (checking) => {
				const file = this.app.workspace.getActiveFile();
				if (!file || !isDecafChatFile(this.app, file)) return false;
				if (!checking) void this.fileActiveChat(file);
				return true;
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
			id: 'new-email',
			name: 'New email',
			callback: () => {
				void createEmailNote(this);
			},
		});
		this.addCommand({
			id: 'send-email',
			name: 'Send email',
			checkCallback: (checking) => this.emailCommand(checking, false, (file) => sendEmailNote(this, file)),
		});
		this.addCommand({
			id: 'save-email-draft',
			name: 'Save email draft',
			checkCallback: (checking) => this.emailCommand(checking, false, (file) => saveEmailDraftNote(this, file)),
		});
		this.addCommand({
			id: 'reply-email',
			name: 'Reply to email',
			checkCallback: (checking) => this.emailCommand(checking, true, (file) => replyToEmailFile(this, file, 'reply')),
		});
		this.addCommand({
			id: 'reply-all-email',
			name: 'Reply all to email',
			checkCallback: (checking) => this.emailCommand(checking, true, (file) => replyToEmailFile(this, file, 'reply-all')),
		});
		this.addCommand({
			id: 'forward-email',
			name: 'Forward email',
			checkCallback: (checking) => this.emailCommand(checking, true, (file) => replyToEmailFile(this, file, 'forward')),
		});
		this.addCommand({
			id: 'add-email-vault-file',
			name: 'Add email attachment from vault',
			checkCallback: (checking) => this.emailCommand(checking, false, (file) => attachVaultFile(this, file)),
		});
		this.addCommand({
			id: 'add-email-local-file',
			name: 'Add email attachment from file',
			checkCallback: (checking) => this.emailCommand(checking, false, (file) => attachLocalFile(this, file)),
		});
		this.addCommand({
			id: 'reply-to-message',
			name: 'Reply to message',
			callback: () => {
				void replyToMailboxMessage(this, 'reply');
			},
		});
		this.addCommand({
			id: 'reply-all-to-message',
			name: 'Reply all to message',
			callback: () => {
				void replyToMailboxMessage(this, 'reply-all');
			},
		});
		this.addCommand({
			id: 'forward-message',
			name: 'Forward message',
			callback: () => {
				void replyToMailboxMessage(this, 'forward');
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
			menu.addItem((item) => {
				item.setTitle('Add to project').setIcon('folder').onClick(() => {
					void this.fileActiveChat(file);
				});
			});
		}));
		this.registerEvent(this.app.workspace.on('file-menu', (menu, file) => {
			if (!(file instanceof TFile) || !isDecafProjectFile(this.app, file)) return;
			menu.addItem((item) => {
				item.setTitle('Open as project').setIcon('folder').onClick(() => {
					void this.openProject(file);
				});
			});
		}));
		this.registerEvent(this.app.workspace.on('file-menu', (menu, file) => {
			if (!(file instanceof TFile) || !isDecafEmailFile(this.app, file)) return;
			if (emailFileSent(this.app, file)) {
				menu.addItem((item) => item.setTitle('Reply').setIcon('reply').onClick(() => { void replyToEmailFile(this, file, 'reply'); }));
				menu.addItem((item) => item.setTitle('Reply all').setIcon('reply').onClick(() => { void replyToEmailFile(this, file, 'reply-all'); }));
				menu.addItem((item) => item.setTitle('Forward').setIcon('forward').onClick(() => { void replyToEmailFile(this, file, 'forward'); }));
				return;
			}
			menu.addItem((item) => item.setTitle('Send email').setIcon('send').onClick(() => { void sendEmailNote(this, file); }));
			menu.addItem((item) => item.setTitle('Save email draft').setIcon('save').onClick(() => { void saveEmailDraftNote(this, file); }));
			menu.addItem((item) => item.setTitle('Add vault attachment').setIcon('paperclip').onClick(() => { void attachVaultFile(this, file); }));
			menu.addItem((item) => item.setTitle('Add file attachment').setIcon('paperclip').onClick(() => { void attachLocalFile(this, file); }));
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
		this.settingsTab?.cancelSignIns();
		this.app.workspace.iterateAllLeaves((leaf) => {
			if (!(leaf.view instanceof MarkdownView)) return;
			for (const button of Array.from(leaf.view.containerEl.querySelectorAll('.decaf-open-chat, .decaf-open-project, .decaf-email-action'))) button.remove();
		});
	}

	async loadSettings(): Promise<void> {
		const saved = await this.loadData() as unknown;
		this.settings = normalizeSettings(saved);
		const legacy = !!saved && typeof saved === 'object' && !Array.isArray((saved as { connections?: unknown }).connections);
		if (legacy || settingsMigrated(saved, this.settings)) await this.saveSettings();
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

	private emailCommand(checking: boolean, sent: boolean, run: (file: TFile) => Promise<void>): boolean {
		const file = this.app.workspace.getActiveFile();
		if (!(file instanceof TFile) || !isDecafEmailFile(this.app, file) || emailFileSent(this.app, file) !== sent) return false;
		if (!checking) void run(file);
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
		const file = await createChatFile(this.app, defaultConnection(this.settings)?.id ?? null, new Date(), this.settings.defaultApproval);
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
		this.syncOpenAsProject();
		this.syncEmailActions();
	}

	private syncOpenAsProject(): void {
		this.app.workspace.iterateAllLeaves((leaf) => {
			const view = leaf.view;
			if (!(view instanceof MarkdownView)) return;
			if (!view.containerEl.querySelector('.view-actions')) return;
			const buttons = Array.from(view.containerEl.querySelectorAll('.decaf-open-project'));
			const file = view.file;
			const show = file instanceof TFile && isDecafProjectFile(this.app, file);
			if (!show) {
				for (const button of buttons) button.remove();
				return;
			}
			for (const extra of buttons.slice(1)) extra.remove();
			if (buttons.length > 0 || view.containerEl.dataset.decafProjectAction === 'adding') return;
			view.containerEl.dataset.decafProjectAction = 'adding';
			try {
				const button = view.addAction('folder', 'Open as project', () => {
					const current = view.file;
					if (!(current instanceof TFile) || !isDecafProjectFile(this.app, current)) return;
					void this.openLeafAsProject(leaf, current);
				});
				button.classList.add('decaf-open-project');
			} finally {
				delete view.containerEl.dataset.decafProjectAction;
			}
		});
	}

	private syncEmailActions(): void {
		this.app.workspace.iterateAllLeaves((leaf) => {
			const view = leaf.view;
			if (!(view instanceof MarkdownView)) return;
			const host = view.containerEl;
			if (!host.querySelector('.view-actions')) return;
			const file = view.file;
			const email = file instanceof TFile && isDecafEmailFile(this.app, file);
			const mode = email && file instanceof TFile && emailFileSent(this.app, file) ? 'sent' : email ? 'open' : '';
			if ((host.dataset.decafEmailActions ?? '') === mode && (mode === '' || host.querySelector('.decaf-email-action'))) return;
			for (const button of Array.from(host.querySelectorAll('.decaf-email-action'))) button.remove();
			if (!email || !(file instanceof TFile)) {
				delete host.dataset.decafEmailActions;
				return;
			}
			const actions: { icon: string; title: string; run: (current: TFile) => Promise<void> }[] = mode === 'sent'
				? [
					{ icon: 'reply', title: 'Reply', run: (current) => replyToEmailFile(this, current, 'reply') },
					{ icon: 'reply-all', title: 'Reply all', run: (current) => replyToEmailFile(this, current, 'reply-all') },
					{ icon: 'forward', title: 'Forward', run: (current) => replyToEmailFile(this, current, 'forward') },
				]
				: [
					{ icon: 'send', title: 'Send email', run: (current) => sendEmailNote(this, current) },
					{ icon: 'save', title: 'Save email draft', run: (current) => saveEmailDraftNote(this, current) },
					{ icon: 'paperclip', title: 'Add vault attachment', run: (current) => attachVaultFile(this, current) },
					{ icon: 'file-plus', title: 'Add file attachment', run: (current) => attachLocalFile(this, current) },
				];
			for (const action of actions) {
				const button = view.addAction(action.icon, action.title, () => {
					const current = view.file;
					if (!(current instanceof TFile) || !isDecafEmailFile(this.app, current)) return;
					if ((emailFileSent(this.app, current) ? 'sent' : 'open') !== mode) return;
					void action.run(current);
				});
				button.classList.add('decaf-email-action');
			}
			host.dataset.decafEmailActions = mode;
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

	async newProject(): Promise<void> {
		const choice = await askProjectNote(this.app, 'New project');
		if (!choice) return;
		const file = choice.path ? await adoptProjectFile(this.app, choice.path) : await createProjectFile(this.app, choice.name);
		await this.openProject(file, true);
	}

	async openProject(file: TFile, forceNew = false): Promise<void> {
		if (!forceNew) {
			const open = this.app.workspace.getLeavesOfType(VIEW_TYPE_DECAF_PROJECT).find((leaf) => {
				return leaf.view instanceof DecafProjectView && leaf.view.file?.path === file.path;
			});
			if (open) {
				await this.app.workspace.revealLeaf(open);
				return;
			}
		}
		const leaf = this.app.workspace.getLeaf('tab');
		await leaf.setViewState({
			type: VIEW_TYPE_DECAF_PROJECT,
			active: true,
			state: { file: file.path },
		});
		await this.app.workspace.revealLeaf(leaf);
	}

	private async openLeafAsProject(leaf: WorkspaceLeaf, file: TFile): Promise<void> {
		await leaf.setViewState({
			type: VIEW_TYPE_DECAF_PROJECT,
			active: true,
			state: { file: file.path },
		});
		await this.app.workspace.revealLeaf(leaf);
	}

	private async fileActiveChat(chat: TFile): Promise<void> {
		const projects = listProjectNotes(this.app);
		const chosen = await askChatProject(this.app, projects, null);
		if (chosen === undefined) return;
		if (!chosen) {
			await fileChatInProject(this.app, chat, null, false);
			return;
		}
		const project = this.app.vault.getAbstractFileByPath(chosen);
		if (!(project instanceof TFile)) return;
		let move = false;
		if (projectFolderForChat(this.app, project)) {
			move = await askConfirm(this.app, 'Move chat', 'Move this chat into the project folder?', 'Move');
		}
		await fileChatInProject(this.app, chat, project, move);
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
