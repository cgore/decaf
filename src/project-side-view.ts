import { ItemView, TFile, WorkspaceLeaf } from 'obsidian';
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
import { headingSection, openTodos, storedApproval, toggleTodoLine, writeApproval } from './project-note';
import { saveSkillDocument, skillNoteText } from './skill-files';
import type DecafPlugin from './main';

export const VIEW_TYPE_DECAF_PROJECT_SIDE = 'decaf-project-side';

export class DecafProjectSideView extends ItemView {
	private readonly plugin: DecafPlugin;
	private renderToken = 0;
	private refreshTimer: number | null = null;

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
		this.plugin.projectSideLeafClosed();
		await super.onClose();
	}

	async refresh(): Promise<void> {
		const token = ++this.renderToken;
		const host = this.plugin.projectSideHost();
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
		const head = side.createDiv({ cls: 'decaf-project-head' });
		head.createEl('h2', { text: file.basename });
		const create = head.createEl('button', { text: 'New chat', attr: { type: 'button' } });
		create.addEventListener('click', () => {
			void this.newChat(file);
		});

		side.createDiv({ cls: 'decaf-project-label', text: 'Chats' });
		const chats = chatsInProject(this.app, file.path);
		if (chats.length === 0) side.createDiv({ cls: 'decaf-menu-empty', text: 'No chats yet.' });
		for (const chat of chats) {
			const button = side.createEl('button', { cls: 'decaf-menu-chat', attr: { type: 'button', title: chat.path } });
			button.createSpan({ cls: 'decaf-menu-chat-name', text: chat.name });
			button.addEventListener('click', () => {
				const open = this.app.vault.getAbstractFileByPath(chat.path);
				if (open instanceof TFile) void this.plugin.openChat(open);
			});
		}

		side.createDiv({ cls: 'decaf-project-label', text: 'Open to-dos' });
		this.renderTodos(side, file, markdown);

		side.createDiv({ cls: 'decaf-project-label', text: 'Roots' });
		this.renderRoots(side, file, markdown);

		side.createDiv({ cls: 'decaf-project-label', text: 'Defaults' });
		this.renderDefaults(side, file, markdown);
	}

	private renderChat(side: HTMLElement, chat: TFile, projectPath: string, name: string, markdown: string): void {
		const head = side.createDiv({ cls: 'decaf-project-head' });
		head.createEl('h2', { text: name });
		const brief = headingSection(markdown, 'Brief');
		side.createDiv({ cls: 'decaf-project-label', text: 'Brief' });
		side.createDiv({ cls: brief ? 'decaf-project-brief' : 'decaf-menu-empty', text: brief || 'No brief.' });
		side.createDiv({ cls: 'decaf-project-label', text: 'Open to-dos' });
		const file = this.app.vault.getAbstractFileByPath(projectPath);
		if (file instanceof TFile) this.renderTodos(side, file, markdown);
		side.createDiv({ cls: 'decaf-project-label', text: 'Chats' });
		const chats = chatsInProject(this.app, projectPath);
		if (chats.length === 0) side.createDiv({ cls: 'decaf-menu-empty', text: 'No chats yet.' });
		for (const row of chats) {
			const current = row.path === chat.path;
			const button = side.createEl('button', {
				cls: current ? 'decaf-menu-chat is-open' : 'decaf-menu-chat',
				attr: { type: 'button', title: row.path },
			});
			button.createSpan({ cls: 'decaf-menu-chat-name', text: row.name });
			button.addEventListener('click', () => {
				const open = this.app.vault.getAbstractFileByPath(row.path);
				if (open instanceof TFile) void this.plugin.openChat(open);
			});
		}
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
