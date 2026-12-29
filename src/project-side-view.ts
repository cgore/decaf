import { ItemView, Scope, TFile, WorkspaceLeaf } from 'obsidian';
import { frontmatterAccount, frontmatterModel, frontmatterValue, removeFrontmatterKey, setChatAccount, setChatChoice, type ApprovalMode } from './chat-format';
import { defaultConnection } from './connections';
import { parseContext } from './models';
import { extraRoots, listRootNotes, rootChipText } from './root-records';
import { readRoots, writeRootLinks } from './roots';
import { rootLinkTarget } from './root-files';
import { MACHINE_KEY, machineName } from './machine';
import { vaultBasePath } from './turn-context';
import { askConfirm } from './confirm';
import { chatsInProject, createChatInProject, isDecafProjectFile, resolveChatProject, isBadProject } from './project-files';
import { headingSection, openTodos, storedApproval, toggleTodoLine, writeApproval, writeHeadingSection } from './project-note';
import { PROJECT_SIDE_TAB_KEY, PROJECT_SIDE_TABS, projectSideTab, type ProjectSideTab } from './project-side';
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
		return 'Decaf Project';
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
		this.plugin.projectSideLeafClosed();
		await super.onClose();
	}

	async refresh(force = false): Promise<void> {
		const host = this.plugin.projectSideHost();
		const path = hostProjectPath(host);
		if (!force && this.sectionsBusy() && path !== null && path === this.sectionPath) {
			this.refreshPending = true;
			return;
		}
		if (this.sections.length > 0) await this.flushSections();
		this.refreshPending = false;
		const token = ++this.renderToken;
		this.destroySections();
		this.contentEl.empty();
		const side = this.contentEl.createDiv({ cls: 'decaf-project-side' });
		if (!host) {
			side.createDiv({ cls: 'decaf-empty', text: 'Open a project or a filed chat to see it here.' });
			return;
		}
		if (host.kind === 'project') {
			const file = this.app.vault.getAbstractFileByPath(host.path);
			if (!(file instanceof TFile) || !isDecafProjectFile(this.app, file)) {
				side.createDiv({ cls: 'decaf-empty', text: 'This project note is missing.' });
				return;
			}
			const markdown = await skillNoteText(this.app, file);
			if (token !== this.renderToken) return;
			this.renderProject(side, file, markdown);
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
		this.renderChat(side, chat, resolved.path, resolved.name, resolved.markdown);
	}

	private schedule(): void {
		if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
		this.refreshTimer = window.setTimeout(() => {
			this.refreshTimer = null;
			void this.refresh();
		}, 80);
	}

	private renderProject(side: HTMLElement, file: TFile, markdown: string): void {
		this.renderSide(side, file.basename, file, markdown, null);
	}

	private renderChat(side: HTMLElement, chat: TFile, projectPath: string, name: string, markdown: string): void {
		const file = this.app.vault.getAbstractFileByPath(projectPath);
		if (!(file instanceof TFile)) {
			side.createDiv({ cls: 'decaf-empty', text: 'This project note is missing.' });
			return;
		}
		this.renderSide(side, name, file, markdown, chat.path);
	}

	private renderSide(side: HTMLElement, title: string, file: TFile, markdown: string, currentChat: string | null): void {
		const head = side.createDiv({ cls: 'decaf-project-head' });
		head.createEl('h2', { text: title });
		const tab = this.activeTab();
		this.renderTabs(side, tab);
		const editor = tab === 'brief' || tab === 'decisions';
		const panel = side.createDiv({
			cls: editor ? 'decaf-project-panel is-editor' : 'decaf-project-panel',
			attr: { role: 'tabpanel', 'aria-labelledby': `decaf-project-tab-${tab}` },
		});
		if (tab === 'brief') this.renderSection(panel, file, 'Brief', headingSection(markdown, 'Brief') ?? '');
		else if (tab === 'decisions') this.renderSection(panel, file, 'Decisions', headingSection(markdown, 'Decisions') ?? '');
		else if (tab === 'todos') this.renderTodos(panel, file, markdown);
		else if (tab === 'chats') this.renderChats(panel, file, currentChat);
		else this.renderConfig(panel, file, markdown);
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

	private renderConfig(side: HTMLElement, file: TFile, markdown: string): void {
		side.createDiv({ cls: 'decaf-project-label', text: 'Roots' });
		this.renderRoots(side, file, markdown);
		side.createDiv({ cls: 'decaf-project-label', text: 'Defaults' });
		this.renderDefaults(side, file, markdown);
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

	private renderRoots(side: HTMLElement, file: TFile, markdown: string): void {
		const machine = machineName(this.app.loadLocalStorage(MACHINE_KEY));
		const extra = extraRoots(this.app, markdown, file.path, machine, vaultBasePath(this.app));
		if ('error' in extra) {
			side.createDiv({ cls: 'decaf-project-error', text: extra.error });
			return;
		}
		if (extra.roots.length === 0) side.createDiv({ cls: 'decaf-menu-empty', text: 'This project uses the vault only.' });
		for (const root of extra.roots) {
			const row = side.createDiv({ cls: 'decaf-root' });
			row.createSpan({ cls: 'decaf-root-id', text: root.id || root.link });
			row.createSpan({ cls: 'decaf-root-path', text: rootChipText(root, machine) });
			const remove = row.createEl('button', { text: 'Remove', attr: { type: 'button' } });
			remove.addEventListener('click', () => {
				void this.removeRoot(file, root.link);
			});
		}
		const linked = new Set((readRoots(markdown).links ?? []).map((link) => link.toLowerCase()));
		for (const row of listRootNotes(this.app)) {
			if (linked.has(row.name.toLowerCase()) || linked.has(row.path.toLowerCase())) continue;
			const line = side.createDiv({ cls: 'decaf-root' });
			line.createSpan({ cls: 'decaf-root-id', text: row.name });
			const add = line.createEl('button', { text: 'Add', attr: { type: 'button' } });
			add.addEventListener('click', () => {
				void this.addRoot(file, row.path);
			});
		}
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

function hostProjectPath(host: { kind: 'project'; path: string } | { kind: 'chat'; chatPath: string; projectPath: string } | null): string | null {
	if (!host) return null;
	return host.kind === 'project' ? host.path : host.projectPath;
}

function sectionValue(section: SectionEditor): string {
	if (section.editor) return section.editor.value;
	return section.fallback?.value ?? section.saved;
}

function sectionSourceMode(app: DecafProjectSideView['app']): boolean {
	const vault = app.vault as { getConfig?: (key: string) => unknown };
	return vault.getConfig?.('livePreview') === false;
}
