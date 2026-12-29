import { Component, FileView, HoverPopover, Keymap, MarkdownRenderer, Menu, Scope, TFile, WorkspaceLeaf, setIcon, type MarkdownFileInfo, type ViewStateResult } from 'obsidian';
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
import { defaultProjectNoteView, projectNoteBody, readProjectNoteView, toggleProjectTask, type ProjectNoteMode } from './project-mode';
import type DecafPlugin from './main';

export const VIEW_TYPE_DECAF_PROJECT = 'decaf-project';
const SPLIT_KEY = 'decaf-project-split';
const SIDE_KEY = 'decaf-project-side';
const NARROW = 720;
const SAVE_MS = 400;

export class DecafProjectView extends FileView {
	hoverPopover: HoverPopover | null = null;
	private readonly plugin: DecafPlugin;
	private renderToken = 0;
	private split = 0.58;
	private dragging = false;
	private sideOpen = true;
	private sideAction: HTMLElement | null = null;
	private modeAction: HTMLElement | null = null;
	private sourceAction: HTMLElement | null = null;
	private editor: ComposerEditor | null = null;
	private editorHost: HTMLElement | null = null;
	private fallback: HTMLTextAreaElement | null = null;
	private editorFailed = false;
	private editorPath: string | null = null;
	private savedText = '';
	private saveTimer: number | null = null;
	private saving = false;
	private noteMode: ProjectNoteMode = 'source';
	private sourceMode = false;
	private modeReady = false;
	private previewHost: Component | null = null;
	private claimedEditor = false;

	constructor(leaf: WorkspaceLeaf, plugin: DecafPlugin) {
		super(leaf);
		this.plugin = plugin;
		this.allowNoFile = true;
		const saved = Number(plugin.app.loadLocalStorage(SPLIT_KEY));
		if (Number.isFinite(saved) && saved > 0.25 && saved < 0.8) this.split = saved;
		this.sideOpen = plugin.app.loadLocalStorage(SIDE_KEY) !== 'closed';
		const start = defaultProjectNoteView(vaultConfig(plugin.app, 'defaultViewMode'), vaultConfig(plugin.app, 'livePreview'));
		this.noteMode = start.mode;
		this.sourceMode = start.source;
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
		if (this.noteMode === 'preview') return this.savedText;
		if (!this.editor && !this.fallback) return null;
		return this.noteValue();
	}

	setLiveNoteText(text: string): void {
		this.savedText = text;
		if (this.noteMode === 'preview') return;
		if (!this.editor && !this.fallback) return;
		this.setNoteValue(text);
	}

	getMode(): ProjectNoteMode {
		return this.noteMode;
	}

	toggleMode(): void {
		void this.toggleReading();
	}

	override getState(): Record<string, unknown> {
		return { ...super.getState(), mode: this.noteMode, source: this.sourceMode };
	}

	override async setState(state: unknown, result: ViewStateResult): Promise<void> {
		const fallback = this.modeReady
			? { mode: this.noteMode, source: this.sourceMode }
			: defaultProjectNoteView(vaultConfig(this.app, 'defaultViewMode'), vaultConfig(this.app, 'livePreview'));
		const next = readProjectNoteView(state, fallback);
		this.noteMode = next.mode;
		this.sourceMode = next.source;
		this.modeReady = true;
		await super.setState(state, result);
		this.paintModeActions();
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
		this.modeAction = this.addAction('book-open', 'Reading view', () => {
			void this.toggleReading();
		});
		this.modeAction.addClass('mod-view-mode');
		this.sourceAction = this.addAction('code-2', 'Source mode', () => {
			void this.toggleSource();
		});
		this.sideAction = this.addAction('panel-right', this.sideOpen ? 'Hide Decaf Project' : 'Show Decaf Project', () => {
			this.toggleSide();
		});
		this.paintModeActions();
		this.registerEvent(this.app.workspace.on('active-leaf-change', (leaf) => {
			if (leaf === this.leaf) this.claimEditor();
			else this.releaseEditor();
		}));
		this.registerDomEvent(this.contentEl, 'focusin', () => this.claimEditor());
		this.registerDomEvent(this.contentEl, 'focusout', () => {
			window.setTimeout(() => this.claimEditor(), 0);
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
		this.claimEditor();
		await this.render();
	}

	protected override async onClose(): Promise<void> {
		await this.flushSave();
		this.destroyEditor();
		this.unloadPreview();
		this.releaseEditor();
		await super.onClose();
	}

	override onunload(): void {
		void this.flushSave();
		this.destroyEditor();
		this.unloadPreview();
		this.releaseEditor();
		super.onunload();
	}

	override onPaneMenu(menu: Menu, source: string): void {
		super.onPaneMenu(menu, source);
		if (source !== 'more-options') return;
		menu.addItem((item) => {
			item.setTitle('Source mode').setIcon('code-2').setChecked(this.noteMode === 'source' && this.sourceMode).onClick(() => {
				void this.toggleSource();
			});
		});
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
		await this.leaf.setViewState({
			type: 'markdown',
			state: { file: file.path, mode: this.noteMode, source: this.sourceMode },
		});
	}

	private async toggleReading(): Promise<void> {
		await this.flushSave();
		this.noteMode = this.noteMode === 'preview' ? 'source' : 'preview';
		this.paintModeActions();
		this.app.workspace.requestSaveLayout();
		await this.render();
		this.claimEditor();
	}

	private async toggleSource(): Promise<void> {
		await this.flushSave();
		if (this.noteMode === 'preview') {
			this.noteMode = 'source';
			this.sourceMode = true;
		} else {
			this.sourceMode = !this.sourceMode;
		}
		this.editor?.setSourceMode(this.sourceMode);
		this.paintModeActions();
		this.app.workspace.requestSaveLayout();
		await this.render();
		this.claimEditor();
	}

	private paintModeActions(): void {
		if (this.modeAction) {
			const reading = this.noteMode === 'preview';
			setIcon(this.modeAction, reading ? 'edit-3' : 'book-open');
			this.modeAction.setAttribute('aria-label', reading ? 'Editing view' : 'Reading view');
		}
		if (this.sourceAction) {
			const source = this.noteMode === 'source' && this.sourceMode;
			this.sourceAction.setAttribute('aria-label', source ? 'Live Preview' : 'Source mode');
			this.sourceAction.toggleClass('is-active', source);
		}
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
		this.unloadPreview();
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
		if (this.noteMode === 'preview') {
			this.destroyEditor();
			this.editorPath = file.path;
			this.savedText = markdown;
			await this.attachReading(pane, file, markdown);
			return;
		}
		if (this.editorHost && this.editorPath === file.path && (this.editor || this.fallback)) {
			pane.appendChild(this.editorHost);
			const current = this.noteValue();
			if (current === this.savedText && markdown !== current && !this.noteHasFocus()) {
				this.setNoteValue(markdown);
				this.savedText = markdown;
			}
			this.editor?.setSourceMode(this.sourceMode);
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
				sourceMode: this.sourceMode,
				getMode: () => this.noteMode,
				toggleMode: () => {
					void this.toggleReading();
				},
				showPreview: () => {
					if (this.noteMode !== 'preview') void this.toggleReading();
				},
			});
			if (mounted) {
				this.editor = mounted;
				this.fallback = null;
				mounted.setSourceMode(this.sourceMode);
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

	private async attachReading(pane: HTMLElement, file: TFile, markdown: string): Promise<void> {
		const reading = pane.createDiv({ cls: 'markdown-reading-view decaf-project-reading' });
		const preview = reading.createDiv({ cls: 'markdown-preview-view markdown-rendered' });
		const sizer = preview.createDiv({ cls: 'markdown-preview-sizer markdown-preview-section' });
		const host = this.addChild(new Component());
		this.previewHost = host;
		try {
			await MarkdownRenderer.render(this.app, projectNoteBody(markdown), sizer, file.path, host);
			this.bindReading(preview, file);
		} catch {
			sizer.empty();
			sizer.createEl('pre', { text: markdown });
		}
	}

	private bindReading(root: HTMLElement, file: TFile): void {
		const activate = (event: MouseEvent) => {
			if (event.button !== 0 && event.button !== 1) return;
			const target = domElement(event.target);
			const box = target?.closest('input.task-list-item-checkbox') ?? null;
			if (box?.instanceOf(HTMLInputElement)) {
				event.preventDefault();
				const boxes = Array.from(root.querySelectorAll('input.task-list-item-checkbox'));
				const index = boxes.indexOf(box);
				if (index >= 0) void this.toggleReadingTask(file, index);
				return;
			}
			const link = linkInPreview(event.target, root);
			if (!link) return;
			event.preventDefault();
			if (link.kind === 'external') {
				if (openableExternal(link.href)) window.open(link.href);
				return;
			}
			void this.app.workspace.openLinkText(link.href, file.path, Keymap.isModEvent(event));
		};
		root.addEventListener('click', activate);
		root.addEventListener('auxclick', activate);
		root.addEventListener('mouseover', (event) => {
			const link = linkInPreview(event.target, root);
			if (!link || link.kind !== 'internal') return;
			this.app.workspace.trigger('hover-link', {
				event,
				source: 'preview',
				hoverParent: this,
				targetEl: link.el,
				linktext: link.href,
				sourcePath: file.path,
			});
		});
		root.addEventListener('contextmenu', (event) => {
			const link = linkInPreview(event.target, root);
			if (!link || link.kind !== 'internal') return;
			event.preventDefault();
			const menu = new Menu();
			menu.setParentElement(link.el);
			this.app.workspace.handleLinkContextMenu(menu, link.href, file.path);
			menu.showAtMouseEvent(event);
		});
	}

	private async toggleReadingTask(file: TFile, index: number): Promise<void> {
		const markdown = await this.noteForWrite(file);
		const next = toggleProjectTask(markdown, index);
		if (next) await this.writeNote(file, next);
	}

	private unloadPreview(): void {
		if (!this.previewHost) return;
		this.removeChild(this.previewHost);
		this.previewHost = null;
	}

	private claimEditor(): void {
		if (this.app.workspace.getActiveViewOfType(DecafProjectView) !== this) return;
		if (this.editor?.hasFocus() || this.fallback?.ownerDocument.activeElement === this.fallback) return;
		this.app.workspace.activeEditor = this.editorInfo();
		this.claimedEditor = true;
	}

	private releaseEditor(): void {
		if (!this.claimedEditor) return;
		if (this.app.workspace.activeEditor === this.editorInfo()) this.app.workspace.activeEditor = null;
		this.claimedEditor = false;
	}

	private editorInfo(): MarkdownFileInfo {
		return this as unknown as MarkdownFileInfo;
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

function vaultConfig(app: DecafProjectView['app'], key: string): unknown {
	const vault = app.vault as { getConfig?: (key: string) => unknown };
	return vault.getConfig?.(key);
}

interface PreviewLink {
	kind: 'internal' | 'external';
	el: HTMLElement;
	href: string;
}

function linkInPreview(target: EventTarget | null, root: HTMLElement): PreviewLink | null {
	const element = domElement(target);
	if (!element) return null;
	if (element.closest('.markdown-preview-view') !== root) return null;
	const internal = element.closest('a.internal-link');
	if (internal?.instanceOf(HTMLElement)) {
		const href = internal.getAttribute('data-href') || internal.getAttribute('href');
		if (!href) return null;
		return { kind: 'internal', el: internal, href };
	}
	const external = element.closest('a.external-link');
	if (external?.instanceOf(HTMLAnchorElement) && external.href) {
		return { kind: 'external', el: external, href: external.href };
	}
	return null;
}

function domElement(target: EventTarget | null): Element | null {
	if (!target) return null;
	const node = target as Node;
	return node.instanceOf(Element) ? node : null;
}

function openableExternal(href: string): boolean {
	try {
		const url = new URL(href);
		return url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'mailto:' || url.protocol === 'obsidian:';
	} catch {
		return false;
	}
}
