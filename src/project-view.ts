import { Component, FileView, HoverPopover, Keymap, MarkdownRenderer, Menu, Scope, TFile, WorkspaceLeaf, setIcon, type MarkdownFileInfo, type ViewStateResult } from 'obsidian';
import { openProjectConfig } from './note-config-modal';
import { isDecafProjectFile } from './project-files';
import { isDecafProjectMarkdown } from './project-note';
import { saveSkillDocument, skillNoteText } from './skill-files';
import { mountComposerEditor, type ComposerEditor } from './composer-editor';
import { defaultProjectNoteView, projectNoteBody, projectPageKeepsFile, readProjectNoteView, toggleProjectTask, type ProjectNoteMode } from './project-mode';
import { PROJECT_SIDE_KEY, sideIsOpen } from './project-side';
import type DecafPlugin from './main';

export const VIEW_TYPE_DECAF_PROJECT = 'decaf-project';
const SAVE_MS = 400;

export class DecafProjectView extends FileView {
	hoverPopover: HoverPopover | null = null;
	private readonly plugin: DecafPlugin;
	private renderToken = 0;
	private sideOpen = true;
	private sideAction: HTMLElement | null = null;
	private sideToggle: HTMLButtonElement | null = null;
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
	private leaving = false;
	private handoffPath: string | null = null;
	private linkState: unknown = null;

	constructor(leaf: WorkspaceLeaf, plugin: DecafPlugin) {
		super(leaf);
		this.plugin = plugin;
		this.allowNoFile = true;
		this.sideOpen = sideIsOpen(plugin.app.loadLocalStorage(PROJECT_SIDE_KEY));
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
		if (this.leaving) return;
		this.paintModeActions();
		await this.render();
	}

	override getEphemeralState(): Record<string, unknown> {
		const state = this.linkState;
		if (!state || typeof state !== 'object') return super.getEphemeralState();
		return state as Record<string, unknown>;
	}

	override setEphemeralState(state: unknown): void {
		this.linkState = state;
		super.setEphemeralState(state);
	}

	override async onLoadFile(file: TFile): Promise<void> {
		if (this.editorPath && this.editorPath !== file.path) {
			await this.flushSave();
			this.destroyEditor();
		}
		this.leaving = false;
		if (!projectPageKeepsFile(file.extension, await this.isProjectNote(file))) {
			this.leaving = true;
			this.scheduleOrdinaryOpen(file);
			return;
		}
		await super.onLoadFile(file);
		await this.render();
		void this.plugin.syncProjectSide(false);
	}

	override async onRename(file: TFile): Promise<void> {
		await super.onRename(file);
		await this.render();
	}

	protected override async onOpen(): Promise<void> {
		this.addAction('file-text', 'Open as note', () => {
			void this.openAsNote();
		});
		this.addAction('settings', 'Config', () => {
			void this.openConfig();
		});
		this.modeAction = this.addAction('book-open', 'Reading view', () => {
			void this.toggleReading();
		});
		this.modeAction.addClass('mod-view-mode');
		this.sourceAction = this.addAction('code-2', 'Source mode', () => {
			void this.toggleSource();
		});
		this.sideAction = this.addAction('coffee', this.sideOpen ? 'Hide Decaf Project' : 'Show Decaf Project', () => {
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
		this.claimEditor();
		await this.render();
		void this.plugin.syncProjectSide(false);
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
		// FileView does not add the file menu. A Markdown note gets it from the editable file view.
		if (this.file) this.app.workspace.trigger('file-menu', menu, this.file, source, this.leaf);
		if (source !== 'more-options') return;
		menu.addItem((item) => {
			item.setTitle('Source mode').setIcon('code-2').setChecked(this.noteMode === 'source' && this.sourceMode).onClick(() => {
				void this.toggleSource();
			});
		});
	}

	paintProjectSide(): void {
		this.sideOpen = this.plugin.projectSideShown();
		const label = this.sideOpen ? 'Hide Decaf Project' : 'Show Decaf Project';
		this.sideAction?.setAttribute('aria-label', label);
		this.sideToggle?.setText(label);
	}

	private toggleSide(): void {
		if (this.plugin.projectSideShown()) void this.plugin.hideProjectSide();
		else void this.plugin.showProjectSide();
	}

	private async isProjectNote(file: TFile): Promise<boolean> {
		if (file.extension !== 'md') return false;
		if (isDecafProjectFile(this.app, file)) return true;
		if (this.app.metadataCache.getFileCache(file)?.frontmatter) return false;
		return isDecafProjectMarkdown(await this.app.vault.cachedRead(file));
	}

	private scheduleOrdinaryOpen(file: TFile): void {
		if (this.handoffPath === file.path) return;
		this.handoffPath = file.path;
		window.setTimeout(() => {
			void this.openOrdinaryFile(file);
		}, 0);
	}

	private async openOrdinaryFile(file: TFile, tries = 0): Promise<void> {
		if (this.leaf.view !== this || this.file?.path !== file.path) {
			this.handoffPath = null;
			return;
		}
		await this.leaf.setViewState({
			type: ordinaryViewType(this.app, file),
			active: true,
			state: { file: file.path },
		}, this.leaf.getEphemeralState());
		if (this.leaf.view === this && tries < 20) {
			window.setTimeout(() => {
				void this.openOrdinaryFile(file, tries + 1);
			}, 0);
			return;
		}
		this.handoffPath = null;
		void this.plugin.syncProjectSide(false);
	}

	private async openAsNote(): Promise<void> {
		const file = this.file;
		if (!file) return;
		await this.flushSave();
		this.plugin.keepNoteLeaf(this.leaf, file.path);
		await this.leaf.setViewState({
			type: 'markdown',
			state: { file: file.path, mode: this.noteMode, source: this.sourceMode },
		});
	}

	private async openConfig(): Promise<void> {
		const file = this.file;
		if (!file) return;
		await this.flushSave();
		await openProjectConfig(this.plugin, file);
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
		if (this.leaving) return;
		if (!file || !isDecafProjectFile(this.app, file)) {
			this.destroyEditor();
			root.createDiv({ cls: 'decaf-empty', text: 'This project note is missing.' });
			return;
		}
		const markdown = this.liveNoteText() ?? await skillNoteText(this.app, file);
		if (token !== this.renderToken) return;
		this.paintProjectSide();
		const bar = root.createDiv({ cls: 'decaf-project-bar' });
		const toggle = bar.createEl('button', { text: this.sideOpen ? 'Hide Decaf Project' : 'Show Decaf Project', attr: { type: 'button' } });
		toggle.addEventListener('click', () => this.toggleSide());
		this.sideToggle = toggle;
		const body = root.createDiv({ cls: 'decaf-project-body' });
		const notePane = body.createDiv({ cls: 'decaf-project-note' });
		await this.attachNote(notePane, file, markdown);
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

function ordinaryViewType(app: DecafProjectView['app'], file: TFile): string {
	if (file.extension === 'md') return 'markdown';
	const registry = (app as DecafProjectView['app'] & { viewRegistry?: { getTypeByExtension(extension: string): string | null } }).viewRegistry;
	return registry?.getTypeByExtension(file.extension) || 'markdown';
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
