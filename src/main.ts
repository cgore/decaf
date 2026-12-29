import { MarkdownView, Plugin, TFile, type WorkspaceLeaf } from 'obsidian';
import { createChatFile, isDecafChatFile } from './chat-files';
import { attachLocalFile, attachVaultFile, createEmailNote, replyToEmailFile, replyToMailboxMessage, saveEmailDraftNote, sendEmailNote } from './email-act';
import { emailFileSent, isDecafEmailFile } from './email-files';
import { createSkillFile } from './skill-files';
import { DecafChatView, VIEW_TYPE_DECAF } from './chat-view';
import { DecafMenuView, VIEW_TYPE_DECAF_MENU } from './menu-view';
import { DecafProjectView, VIEW_TYPE_DECAF_PROJECT } from './project-view';
import { DecafProjectSideView, VIEW_TYPE_DECAF_PROJECT_SIDE } from './project-side-view';
import { CHAT_PROJECT_SIDE_KEY, PROJECT_SIDE_KEY, availableProjectSide, projectSideIsShown, sideChoiceFromCollapsed, sideIsOpen, wantedProjectSide, type ProjectSideFocus, type ProjectSideHost } from './project-side';
import { adoptProjectFile, chatProjectPath, createProjectFile, fileChatInProject, isDecafProjectFile, listProjectNotes, projectFolderForChat } from './project-files';
import { askChatProject, askProjectNote } from './project-modal';
import { askConfirm } from './confirm';
import { defaultConnection, EMPTY_SETTINGS, normalizeSettings, settingsMigrated, type DecafSettings } from './connections';
import { focusedLeaf } from './leaf-focus';
import { DecafSettingTab } from './settings';

export default class DecafPlugin extends Plugin {
	settings: DecafSettings = { ...EMPTY_SETTINGS, connections: [] };
	neighborFile: string | null = null;
	private settingsTab: DecafSettingTab | null = null;
	private projectSideHostLeaf: WorkspaceLeaf | null = null;
	private projectSideSyncing = false;
	private projectSideDetaching = false;
	private projectSideAgain = false;
	private projectSideReveal = false;

	override async onload(): Promise<void> {
		await this.loadSettings();
		this.registerView(VIEW_TYPE_DECAF, (leaf) => new DecafChatView(leaf, this));
		this.registerView(VIEW_TYPE_DECAF_MENU, (leaf) => new DecafMenuView(leaf, this));
		this.registerView(VIEW_TYPE_DECAF_PROJECT, (leaf) => new DecafProjectView(leaf, this));
		this.registerView(VIEW_TYPE_DECAF_PROJECT_SIDE, (leaf) => new DecafProjectSideView(leaf, this));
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
			name: 'Move chat to project',
			checkCallback: (checking) => {
				const file = this.chatForProjectCommand();
				if (!file) return false;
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
			this.rememberProjectSideHost(leaf);
			if (leaf?.view instanceof DecafProjectSideView && this.app.workspace.getActiveViewOfType(DecafProjectSideView) === leaf.view) {
				void this.revealProjectSideFromTab();
			} else {
				void this.syncProjectSide(false);
			}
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
				item.setTitle(chatProjectPath(this.app, file) ? 'Move to project' : 'Add to project').setIcon('folder').onClick(() => {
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
			this.projectSideLayoutChanged();
		}));
		this.registerEvent(this.app.workspace.on('resize', () => {
			this.projectSidePanelChanged();
		}));
		this.app.workspace.onLayoutReady(() => {
			this.watchProjectSidePanel();
			this.rememberProjectSideHost(this.app.workspace.getMostRecentLeaf());
			void this.syncProjectSide(true);
		});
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

	projectSideHost(): { kind: 'project'; path: string } | { kind: 'chat'; chatPath: string; projectPath: string } | null {
		const leaf = this.projectSideHostLeaf;
		if (!leaf) return null;
		if (leaf.view instanceof DecafProjectView) {
			if (!leaf.view.file || !isDecafProjectFile(this.app, leaf.view.file)) return null;
			return { kind: 'project', path: leaf.view.file.path };
		}
		if (leaf.view instanceof DecafChatView) {
			const projectPath = leaf.view.filedProjectPath();
			if (!projectPath || !leaf.view.file) return null;
			return { kind: 'chat', chatPath: leaf.view.file.path, projectPath };
		}
		return null;
	}

	async showProjectSide(): Promise<void> {
		this.app.saveLocalStorage(PROJECT_SIDE_KEY, 'open');
		this.paintProjectSideButtons();
		await this.syncProjectSide(true);
	}

	async hideProjectSide(): Promise<void> {
		this.app.saveLocalStorage(PROJECT_SIDE_KEY, 'closed');
		this.paintProjectSideButtons();
		this.collapseProjectSide();
		await this.syncProjectSide(false);
	}

	async showChatProjectSide(): Promise<void> {
		this.app.saveLocalStorage(CHAT_PROJECT_SIDE_KEY, 'open');
		this.paintProjectSideButtons();
		await this.syncProjectSide(true);
	}

	async hideChatProjectSide(): Promise<void> {
		this.app.saveLocalStorage(CHAT_PROJECT_SIDE_KEY, 'closed');
		this.paintProjectSideButtons();
		this.collapseProjectSide();
		await this.syncProjectSide(false);
	}

	projectSideLeafClosed(): void {
		if (this.projectSideDetaching || this.projectSideSyncing) return;
		const host = this.currentProjectSideHost();
		if (host === 'project') this.app.saveLocalStorage(PROJECT_SIDE_KEY, 'closed');
		if (host === 'chat') this.app.saveLocalStorage(CHAT_PROJECT_SIDE_KEY, 'closed');
		this.paintProjectSideButtons();
	}

	projectSideShown(): boolean {
		const leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE_DECAF_PROJECT_SIDE)[0];
		const inRightSplit = Boolean(leaf && leaf.getRoot() === this.app.workspace.rightSplit);
		const tabShown = Boolean(leaf?.view.containerEl.isShown());
		return projectSideIsShown(this.app.workspace.rightSplit.collapsed, inRightSplit, tabShown);
	}

	async revealProjectSideFromTab(): Promise<void> {
		const host = this.projectSideHost();
		if (host?.kind === 'project') this.app.saveLocalStorage(PROJECT_SIDE_KEY, 'open');
		if (host?.kind === 'chat') this.app.saveLocalStorage(CHAT_PROJECT_SIDE_KEY, 'open');
		this.paintProjectSideButtons();
		await this.syncProjectSide(true);
	}

	async syncProjectSide(reveal: boolean): Promise<void> {
		if (this.projectSideSyncing) {
			this.projectSideAgain = true;
			this.projectSideReveal = this.projectSideReveal || reveal;
			return;
		}
		this.projectSideSyncing = true;
		try {
			const available = this.availableProjectSide();
			if (!available) {
				this.detachProjectSide();
				return;
			}
			const wanted = this.wantedProjectSide();
			const existing = this.app.workspace.getLeavesOfType(VIEW_TYPE_DECAF_PROJECT_SIDE)[0];
			const leaf = existing ?? await this.app.workspace.ensureSideLeaf(VIEW_TYPE_DECAF_PROJECT_SIDE, 'right', {
				active: false,
				reveal: false,
			});
			if (wanted && (reveal || !existing)) {
				await this.app.workspace.revealLeaf(leaf);
				this.app.workspace.rightSplit.expand();
			}
			if (leaf.view instanceof DecafProjectSideView) await leaf.view.refresh();
		} finally {
			this.projectSideSyncing = false;
			this.paintProjectSideButtons();
			if (this.projectSideAgain) {
				const next = this.projectSideReveal;
				this.projectSideAgain = false;
				this.projectSideReveal = false;
				await this.syncProjectSide(next);
			}
		}
	}

	private rememberProjectSideHost(leaf: WorkspaceLeaf | null): void {
		if (!leaf) return;
		if (leaf.view instanceof DecafProjectSideView) return;
		if (leaf.view instanceof DecafProjectView || leaf.view instanceof DecafChatView) {
			this.projectSideHostLeaf = leaf;
			return;
		}
		if (leaf.getRoot() === this.app.workspace.leftSplit || leaf.getRoot() === this.app.workspace.rightSplit) return;
		this.projectSideHostLeaf = null;
	}

	private currentProjectSideHost(): ProjectSideHost | null {
		const leaf = this.projectSideHostLeaf;
		if (leaf?.view instanceof DecafProjectView) return 'project';
		if (leaf?.view instanceof DecafChatView) return 'chat';
		return null;
	}

	private availableProjectSide(): ProjectSideHost | null {
		const leaf = this.app.workspace.getMostRecentLeaf();
		const focus = this.projectSideFocus(leaf);
		const host = this.currentProjectSideHost();
		const chatFiled = this.projectSideHostLeaf?.view instanceof DecafChatView && this.projectSideHostLeaf.view.filedProjectPath() !== null;
		return availableProjectSide(focus, host, chatFiled);
	}

	private wantedProjectSide(): ProjectSideHost | null {
		const leaf = this.app.workspace.getMostRecentLeaf();
		const focus = this.projectSideFocus(leaf);
		const host = this.currentProjectSideHost();
		const projectOpen = sideIsOpen(this.app.loadLocalStorage(PROJECT_SIDE_KEY));
		const chatOpen = sideIsOpen(this.app.loadLocalStorage(CHAT_PROJECT_SIDE_KEY));
		const chatFiled = this.projectSideHostLeaf?.view instanceof DecafChatView && this.projectSideHostLeaf.view.filedProjectPath() !== null;
		return wantedProjectSide(focus, host, projectOpen, chatOpen, chatFiled);
	}

	private projectSideFocus(leaf: WorkspaceLeaf | null): ProjectSideFocus {
		if (!leaf) return 'other';
		if (leaf.view instanceof DecafProjectSideView) return 'side';
		if (leaf.getRoot() === this.app.workspace.leftSplit || leaf.getRoot() === this.app.workspace.rightSplit) return 'side';
		if (leaf.view instanceof DecafProjectView) return 'project';
		if (leaf.view instanceof DecafChatView) return 'chat';
		return 'other';
	}

	private projectSideLayoutChanged(): void {
		if (this.projectSideSyncing || this.projectSideDetaching) return;
		this.rememberProjectSidePanel();
		if (!this.availableProjectSide()) return;
		if (this.app.workspace.getLeavesOfType(VIEW_TYPE_DECAF_PROJECT_SIDE).length > 0) return;
		void this.syncProjectSide(false);
	}

	private watchProjectSidePanel(): void {
		const observer = new MutationObserver(() => {
			this.projectSidePanelChanged();
		});
		observer.observe(this.app.workspace.containerEl, { attributes: true, attributeFilter: ['class'] });
		this.register(() => observer.disconnect());
	}

	private projectSidePanelChanged(): void {
		if (this.projectSideDetaching) return;
		if (this.projectSideSyncing) {
			this.paintProjectSideButtons();
			return;
		}
		this.rememberProjectSidePanel();
	}

	private rememberProjectSidePanel(): void {
		const leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE_DECAF_PROJECT_SIDE)[0];
		if (leaf && leaf.getRoot() === this.app.workspace.rightSplit) {
			const choice = sideChoiceFromCollapsed(this.app.workspace.rightSplit.collapsed);
			const host = this.currentProjectSideHost() ?? this.projectSideHost()?.kind ?? null;
			if (host === 'project') this.app.saveLocalStorage(PROJECT_SIDE_KEY, choice);
			if (host === 'chat') this.app.saveLocalStorage(CHAT_PROJECT_SIDE_KEY, choice);
		}
		this.paintProjectSideButtons();
	}

	private collapseProjectSide(): void {
		const leaf = this.app.workspace.getLeavesOfType(VIEW_TYPE_DECAF_PROJECT_SIDE)[0];
		if (!leaf || leaf.getRoot() !== this.app.workspace.rightSplit) return;
		if (!this.app.workspace.rightSplit.collapsed) this.app.workspace.rightSplit.collapse();
	}

	private detachProjectSide(): void {
		if (this.app.workspace.getLeavesOfType(VIEW_TYPE_DECAF_PROJECT_SIDE).length === 0) return;
		this.projectSideDetaching = true;
		try {
			this.app.workspace.detachLeavesOfType(VIEW_TYPE_DECAF_PROJECT_SIDE);
			if (!this.rightSplitHasLeaves()) this.app.workspace.rightSplit.collapse();
		} finally {
			this.projectSideDetaching = false;
		}
	}

	private rightSplitHasLeaves(): boolean {
		let found = false;
		this.app.workspace.iterateAllLeaves((leaf) => {
			if (leaf.getRoot() === this.app.workspace.rightSplit) found = true;
		});
		return found;
	}

	private paintProjectSideButtons(): void {
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_DECAF_PROJECT)) {
			if (leaf.view instanceof DecafProjectView) leaf.view.paintProjectSide();
		}
		for (const leaf of this.app.workspace.getLeavesOfType(VIEW_TYPE_DECAF)) {
			if (leaf.view instanceof DecafChatView) leaf.view.paintProjectSide();
		}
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
		this.rememberProjectSideHost(leaf);
		await this.syncProjectSide(true);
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
				this.rememberProjectSideHost(open);
				await this.syncProjectSide(true);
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
		this.rememberProjectSideHost(leaf);
		await this.syncProjectSide(true);
	}

	private async openLeafAsProject(leaf: WorkspaceLeaf, file: TFile): Promise<void> {
		await leaf.setViewState({
			type: VIEW_TYPE_DECAF_PROJECT,
			active: true,
			state: { file: file.path },
		});
		await this.app.workspace.revealLeaf(leaf);
		this.rememberProjectSideHost(leaf);
		await this.syncProjectSide(true);
	}

	private chatForProjectCommand(): TFile | null {
		const file = this.app.workspace.getActiveFile();
		if (file && isDecafChatFile(this.app, file)) return file;
		const host = this.projectSideHost();
		if (host?.kind === 'chat') {
			const chat = this.app.vault.getAbstractFileByPath(host.chatPath);
			if (chat instanceof TFile && isDecafChatFile(this.app, chat)) return chat;
		}
		const view = this.app.workspace.getActiveViewOfType(DecafChatView);
		if (view?.file && isDecafChatFile(this.app, view.file)) return view.file;
		return null;
	}

	private async fileActiveChat(chat: TFile): Promise<void> {
		const projects = listProjectNotes(this.app);
		const chosen = await askChatProject(this.app, projects, chatProjectPath(this.app, chat));
		if (chosen === undefined) return;
		if (!chosen) {
			await fileChatInProject(this.app, chat, null, false);
			this.refreshOpenChats();
			await this.syncProjectSide(false);
			return;
		}
		const project = this.app.vault.getAbstractFileByPath(chosen);
		if (!(project instanceof TFile)) return;
		let move = false;
		if (projectFolderForChat(this.app, project)) {
			move = await askConfirm(this.app, 'Move chat', 'Move this chat into the project folder?', 'Move');
		}
		await fileChatInProject(this.app, chat, project, move);
		this.refreshOpenChats();
		await this.syncProjectSide(true);
	}

	async openChat(file: TFile, forceNew = false): Promise<void> {
		if (!forceNew) {
			const open = this.app.workspace.getLeavesOfType(VIEW_TYPE_DECAF).find((leaf) => {
				return leaf.view instanceof DecafChatView && leaf.view.file?.path === file.path;
			});
			if (open) {
				await this.app.workspace.revealLeaf(open);
				this.rememberProjectSideHost(open);
				await this.syncProjectSide(true);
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
		this.rememberProjectSideHost(leaf);
		await this.syncProjectSide(true);
	}
}
