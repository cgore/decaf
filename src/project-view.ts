import { FileView, Scope, TFile, WorkspaceLeaf, type ViewStateResult } from 'obsidian';
import { frontmatterAccount, frontmatterModel, frontmatterValue, removeFrontmatterKey, setChatAccount, setChatChoice, type ApprovalMode } from './chat-format';
import { defaultConnection } from './connections';
import { parseContext } from './models';
import { extraRoots, listRootNotes, rootChipText } from './root-records';
import { readRoots, writeRootLinks } from './roots';
import { rootLinkTarget } from './root-files';
import { MACHINE_KEY, machineName } from './machine';
import { vaultBasePath } from './turn-context';
import { askConfirm } from './confirm';
import { chatsInProject, createChatInProject, isDecafProjectFile } from './project-files';
import { openTodos, storedApproval, toggleTodoLine, writeApproval } from './project-note';
import { saveSkillDocument, skillNoteText } from './skill-files';
import { mountComposerEditor, type ComposerEditor } from './composer-editor';
import type DecafPlugin from './main';

export const VIEW_TYPE_DECAF_PROJECT = 'decaf-project';
const SPLIT_KEY = 'decaf-project-split';
const SIDE_KEY = 'decaf-project-side';
const NARROW = 720;
const SAVE_MS = 400;

export class DecafProjectView extends FileView {
	private readonly plugin: DecafPlugin;
	private renderToken = 0;
	private split = 0.58;
	private dragging = false;
	private sideOpen = true;
	private sideAction: HTMLElement | null = null;
	private editor: ComposerEditor | null = null;
	private editorHost: HTMLElement | null = null;
	private fallback: HTMLTextAreaElement | null = null;
	private editorFailed = false;
	private editorPath: string | null = null;
	private savedText = '';
	private saveTimer: number | null = null;
	private saving = false;

	constructor(leaf: WorkspaceLeaf, plugin: DecafPlugin) {
		super(leaf);
		this.plugin = plugin;
		this.allowNoFile = true;
		const saved = Number(plugin.app.loadLocalStorage(SPLIT_KEY));
		if (Number.isFinite(saved) && saved > 0.25 && saved < 0.8) this.split = saved;
		this.sideOpen = plugin.app.loadLocalStorage(SIDE_KEY) !== 'closed';
	}

	getViewType(): string {
		return VIEW_TYPE_DECAF_PROJECT;
	}

	getIcon(): string {
		return 'folder';
	}

	getDisplayText(): string {
		return this.file?.basename ?? 'Project';
	}

	canAcceptExtension(extension: string): boolean {
		return extension === 'md';
	}

	liveNoteText(): string | null {
		if (!this.file || this.editorPath !== this.file.path) return null;
		if (!this.editor && !this.fallback) return null;
		return this.noteValue();
	}

	setLiveNoteText(text: string): void {
		if (!this.editor && !this.fallback) return;
		this.setNoteValue(text);
		this.savedText = text;
	}

	override async setState(state: unknown, result: ViewStateResult): Promise<void> {
		await super.setState(state, result);
		await this.render();
	}

	override async onLoadFile(file: TFile): Promise<void> {
		if (this.editorPath && this.editorPath !== file.path) {
			await this.flushSave();
			this.destroyEditor();
		}
		await super.onLoadFile(file);
		await this.render();
	}

	override async onRename(file: TFile): Promise<void> {
		await super.onRename(file);
		await this.render();
	}

	protected override async onOpen(): Promise<void> {
		this.addAction('file-text', 'Open as note', () => {
			void this.openAsNote();
		});
		this.sideAction = this.addAction('panel-right', this.sideOpen ? 'Hide Decaf Project' : 'Show Decaf Project', () => {
			this.toggleSide();
		});
		this.registerEvent(this.app.vault.on('modify', (file) => {
			if (file instanceof TFile && file.path === this.file?.path) void this.onNoteModify(file);
		}));
		this.registerEvent(this.app.metadataCache.on('changed', (file) => {
			if (file.path === this.file?.path || this.app.metadataCache.getFileCache(file)?.frontmatter?.decaf === 'chat') void this.render();
		}));
		this.registerEvent(this.app.workspace.on('resize', () => {
			void this.render();
		}));
		await this.render();
	}

	protected override async onClose(): Promise<void> {
		await this.flushSave();
		this.destroyEditor();
		await super.onClose();
	}

	override onunload(): void {
		void this.flushSave();
		this.destroyEditor();
		super.onunload();
	}

	private toggleSide(): void {
		this.sideOpen = !this.sideOpen;
		this.app.saveLocalStorage(SIDE_KEY, this.sideOpen ? 'open' : 'closed');
		this.sideAction?.setAttribute('aria-label', this.sideOpen ? 'Hide Decaf Project' : 'Show Decaf Project');
		void this.render();
	}

	private async openAsNote(): Promise<void> {
		const file = this.file;
		if (!file) return;
		await this.flushSave();
		await this.leaf.setViewState({ type: 'markdown', state: { file: file.path, mode: 'source' } });
	}

	private async onNoteModify(file: TFile): Promise<void> {
		if (this.saving) {
			await this.render();
			return;
		}
		const disk = await this.app.vault.read(file);
		const live = this.liveNoteText();
		if (live === null) {
			await this.render();
			return;
		}
		if (disk === live) {
			this.savedText = disk;
			await this.render();
			return;
		}
		if (live !== this.savedText) {
			await this.render();
			return;
		}
		this.setNoteValue(disk);
		this.savedText = disk;
		await this.render();
	}

	private async render(): Promise<void> {
		const token = ++this.renderToken;
		const file = this.file;
		this.editorHost?.remove();
		this.contentEl.empty();
		const root = this.contentEl.createDiv({ cls: 'decaf-project' });
		if (!file || !isDecafProjectFile(this.app, file)) {
			this.destroyEditor();
			root.createDiv({ cls: 'decaf-empty', text: 'This project note is missing.' });
			return;
		}
		const markdown = this.liveNoteText() ?? await skillNoteText(this.app, file);
		if (token !== this.renderToken) return;
		const narrow = this.contentEl.clientWidth > 0 && this.contentEl.clientWidth < NARROW;
		const showSide = this.sideOpen;
		root.classList.toggle('is-stacked', narrow && showSide);
		root.classList.toggle('is-note-only', !showSide);
		const bar = root.createDiv({ cls: 'decaf-project-bar' });
		const toggle = bar.createEl('button', { text: showSide ? 'Hide Decaf Project' : 'Show Decaf Project', attr: { type: 'button' } });
		toggle.addEventListener('click', () => this.toggleSide());
		const body = root.createDiv({ cls: 'decaf-project-body' });
		const notePane = body.createDiv({ cls: 'decaf-project-note' });
		if (showSide && !narrow) notePane.style.flexBasis = `${Math.round(this.split * 100)}%`;
		await this.attachNote(notePane, file, markdown);
		if (token !== this.renderToken) return;
		if (!showSide) return;
		if (!narrow) this.renderDivider(body);
		const side = body.createDiv({ cls: 'decaf-project-side' });
		this.renderSide(side, file, this.liveNoteText() ?? markdown);
	}

	private async attachNote(pane: HTMLElement, file: TFile, markdown: string): Promise<void> {
		if (this.editorHost && this.editorPath === file.path && (this.editor || this.fallback)) {
			pane.appendChild(this.editorHost);
			const current = this.noteValue();
			if (current === this.savedText && markdown !== current && !this.noteHasFocus()) {
				this.setNoteValue(markdown);
				this.savedText = markdown;
			}
			return;
		}
		this.destroyEditor();
		const host = pane.createDiv({ cls: 'decaf-project-editor' });
		this.editorHost = host;
		this.editorPath = file.path;
		this.savedText = markdown;
		if (!this.editorFailed) {
			const mounted = mountComposerEditor(this.app, host, this.leaf, this.ensureScope(), () => this.file, markdown, {
				placeholder: '',
				onChange: () => this.noteChanged(),
			});
			if (mounted) {
				this.editor = mounted;
				this.fallback = null;
				return;
			}
			this.editorFailed = true;
		}
		const input = host.createEl('textarea', { cls: 'decaf-project-fallback', attr: { spellcheck: 'true' } });
		input.value = markdown;
		input.addEventListener('input', () => this.noteChanged());
		input.addEventListener('blur', () => {
			void this.flushSave();
		});
		this.fallback = input;
		this.editor = null;
	}

	private renderDivider(root: HTMLElement): void {
		const divider = root.createDiv({ cls: 'decaf-project-divider', attr: { role: 'separator', 'aria-orientation': 'vertical' } });
		divider.addEventListener('pointerdown', (event) => {
			event.preventDefault();
			this.dragging = true;
			divider.setPointerCapture(event.pointerId);
		});
		divider.addEventListener('pointermove', (event) => {
			if (!this.dragging) return;
			const box = root.getBoundingClientRect();
			if (box.width < 1) return;
			const next = (event.clientX - box.left) / box.width;
			this.split = Math.min(0.8, Math.max(0.25, next));
			const note = root.querySelector('.decaf-project-note');
			if (note?.instanceOf(HTMLElement)) note.style.flexBasis = `${Math.round(this.split * 100)}%`;
		});
		divider.addEventListener('pointerup', () => {
			if (!this.dragging) return;
			this.dragging = false;
			this.app.saveLocalStorage(SPLIT_KEY, String(this.split));
		});
	}

	private renderSide(side: HTMLElement, file: TFile, markdown: string): void {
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

		side.createDiv({ cls: 'decaf-project-label', text: 'Roots' });
		this.renderRoots(side, file, markdown);

		side.createDiv({ cls: 'decaf-project-label', text: 'Defaults' });
		this.renderDefaults(side, file, markdown);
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
		const markdown = await this.noteForWrite(file);
		const next = toggleTodoLine(markdown, line, true);
		if ('error' in next) return;
		await this.writeNote(file, next.text);
	}

	private async removeRoot(file: TFile, link: string): Promise<void> {
		if (!await askConfirm(this.app, 'Remove root', 'Remove this root from this project? The root note stays.', 'Remove')) return;
		const markdown = await this.noteForWrite(file);
		const current = readRoots(markdown);
		if (current.error || current.links === null) return;
		await this.writeNote(file, writeRootLinks(markdown, current.links.filter((item) => item !== link)));
	}

	private async addRoot(file: TFile, notePath: string): Promise<void> {
		const match = this.app.vault.getAbstractFileByPath(notePath);
		if (!(match instanceof TFile)) return;
		const markdown = await this.noteForWrite(file);
		const current = readRoots(markdown);
		const links = current.links ?? [];
		const target = rootLinkTarget(match);
		if (!links.includes(target)) await this.writeNote(file, writeRootLinks(markdown, [...links, target]));
		else await this.render();
	}

	private async saveAccount(file: TFile, accountId: string): Promise<void> {
		const markdown = await this.noteForWrite(file);
		await this.writeNote(file, accountId ? setChatAccount(markdown, accountId) : removeFrontmatterKey(markdown, 'decaf-account'));
	}

	private async saveModel(file: TFile, model: string): Promise<void> {
		const markdown = await this.noteForWrite(file);
		const trimmed = model.trim();
		const next = trimmed
			? setChatChoice(markdown, { model: trimmed, context: parseContext(frontmatterValue(markdown, 'context')), effort: frontmatterValue(markdown, 'effort') })
			: removeFrontmatterKey(removeFrontmatterKey(removeFrontmatterKey(markdown, 'model'), 'context'), 'effort');
		await this.writeNote(file, next);
	}

	private async saveApproval(file: TFile, value: string): Promise<void> {
		const markdown = await this.noteForWrite(file);
		const mode = value === 'smart' || value === 'always' || value === 'ask' ? value : null;
		await this.writeNote(file, writeApproval(markdown, mode));
	}

	private async noteForWrite(file: TFile): Promise<string> {
		await this.flushSave();
		return this.liveNoteText() ?? await skillNoteText(this.app, file);
	}

	private async writeNote(file: TFile, markdown: string): Promise<void> {
		this.saving = true;
		try {
			this.setLiveNoteText(markdown);
			await saveSkillDocument(this.app, file, markdown);
			this.savedText = markdown;
		} finally {
			this.saving = false;
		}
		await this.render();
	}

	private noteChanged(): void {
		if (this.saveTimer !== null) window.clearTimeout(this.saveTimer);
		this.saveTimer = window.setTimeout(() => {
			this.saveTimer = null;
			void this.flushSave().then(() => this.render());
		}, SAVE_MS);
	}

	private async flushSave(): Promise<void> {
		if (this.saveTimer !== null) {
			window.clearTimeout(this.saveTimer);
			this.saveTimer = null;
		}
		const file = this.file;
		const text = this.liveNoteText();
		if (!file || text === null || text === this.savedText) return;
		this.saving = true;
		try {
			await saveSkillDocument(this.app, file, text);
			this.savedText = text;
		} finally {
			this.saving = false;
		}
	}

	private noteValue(): string {
		if (this.editor) return this.editor.value;
		return this.fallback?.value ?? '';
	}

	private setNoteValue(value: string): void {
		if (this.editor) {
			if (this.editor.value !== value) this.editor.setValue(value);
			return;
		}
		if (this.fallback && this.fallback.value !== value) this.fallback.value = value;
	}

	private noteHasFocus(): boolean {
		if (this.editor?.hasFocus()) return true;
		return this.fallback !== null && this.fallback.ownerDocument.activeElement === this.fallback;
	}

	private destroyEditor(): void {
		if (this.saveTimer !== null) {
			window.clearTimeout(this.saveTimer);
			this.saveTimer = null;
		}
		this.editor?.destroy();
		this.editor = null;
		this.fallback = null;
		this.editorHost = null;
		this.editorPath = null;
		this.savedText = '';
	}

	private ensureScope(): Scope {
		if (!this.scope) this.scope = new Scope(this.app.scope);
		return this.scope;
	}
}
