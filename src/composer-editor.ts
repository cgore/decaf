import { EditorSelection, Prec, StateEffect, type Extension } from '@codemirror/state';
import { EditorView, keymap, placeholder, type ViewUpdate } from '@codemirror/view';
import { Scope, type App, type Editor, type HoverPopover, type TFile, type WorkspaceLeaf } from 'obsidian';

/**
 * The composer uses Obsidian's own markdown editor, built the same way an
 * embedded note builds one. That is what carries link and tag suggestions,
 * formatting commands, and the user's editor settings. The constructor is not
 * part of the public plugin API.
 */

const FLOATING = '.suggestion-container, .suggestion, .menu, .hover-popover, .popover, .prompt';

export interface ComposerEditor {
	readonly el: HTMLElement;
	get value(): string;
	setValue(value: string): void;
	selection(): { start: number; end: number };
	setSelection(start: number, end: number): void;
	focus(): void;
	hasFocus(): boolean;
	setEditable(editable: boolean): void;
	setSourceMode(source: boolean): void;
	destroy(): void;
}

interface ComposerOptions {
	placeholder: string;
	onChange: () => void;
	onSubmit?: () => void;
	onReadNow?: () => void;
	onPasteFiles?: (files: File[]) => void;
	sourceMode?: boolean;
	getMode?: () => string;
	toggleMode?: () => void;
	showPreview?: () => void;
}

interface EditorOwner {
	app: App;
	hoverPopover: HoverPopover | null;
	editMode?: object;
	editor?: Editor;
	file: TFile | null;
	onMarkdownScroll: () => void;
	getMode: () => string;
	toggleMode?: () => void;
	showPreview: () => void;
	syncScroll: () => void;
}

interface InternalEditor {
	app: App;
	owner?: EditorOwner;
	editor?: Editor & { cm?: EditorView };
	activeCM?: EditorView;
	editorEl?: HTMLElement;
	containerEl: HTMLElement;
	set?: (data: string, clear?: boolean) => void;
	unload?: () => void;
	destroy?: () => void;
	onunload?: () => void;
	sourceMode?: boolean;
	toggleSource?: () => void;
}

type InternalCtor = new (app: App, container: HTMLElement, owner: EditorOwner) => InternalEditor;

interface EmbedWidget {
	editable: boolean;
	editMode?: object;
	showEditor: () => void;
	unload: () => void;
}

interface EmbedRegistryApp {
	embedRegistry?: {
		embedByExtension?: {
			md?: (
				info: { app: App; containerEl: HTMLElement },
				file: TFile | null,
				subpath: string,
			) => EmbedWidget;
		};
	};
}

let cachedApp: App | null = null;
let cachedCtor: InternalCtor | null = null;
const liveEditors: LiveComposer[] = [];
let restoreSetActiveLeaf: (() => void) | null = null;

export function mountComposerEditor(
	app: App,
	container: HTMLElement,
	leaf: WorkspaceLeaf,
	parentScope: Scope,
	file: () => TFile | null,
	value: string,
	options: ComposerOptions,
): ComposerEditor | null {
	try {
		const Ctor = composerConstructor(app);
		if (!Ctor) return null;
		return new LiveComposer(app, Ctor, container, leaf, parentScope, file, value, options);
	} catch {
		return null;
	}
}

function composerConstructor(app: App): InternalCtor | null {
	if (cachedCtor && cachedApp === app) return cachedCtor;
	const Ctor = resolveEditorConstructor(app);
	if (!Ctor) return null;
	cachedApp = app;
	cachedCtor = Ctor;
	return Ctor;
}

function resolveEditorConstructor(app: App): InternalCtor | null {
	const embed = (app as App & EmbedRegistryApp).embedRegistry?.embedByExtension?.md;
	if (!embed) return null;
	const container = createDiv();
	const widget = embed({ app, containerEl: container }, null, '');
	try {
		widget.editable = true;
		widget.showEditor();
		const editMode = widget.editMode;
		if (!editMode) return null;
		return constructorFrom(editMode);
	} finally {
		try {
			widget.unload();
		} catch {
			container.remove();
		}
	}
}

function constructorFrom(editMode: object): InternalCtor | null {
	const prototypes = [prototypeOf(editMode), prototypeOf(prototypeOf(editMode))];
	const found: InternalCtor[] = [];
	for (const prototype of prototypes) {
		const ctor = constructorOf(prototype);
		if (!ctor) continue;
		const build = extensionBuilder(ctor);
		if (typeof build === 'function') found.push(ctor);
	}
	return found[1] ?? found[0] ?? null;
}

function prototypeOf(value: object | null): object | null {
	if (!value) return null;
	const prototype = Object.getPrototypeOf(value) as unknown;
	if (!prototype || typeof prototype !== 'object') return null;
	return prototype;
}

function constructorOf(prototype: object | null): InternalCtor | null {
	if (!prototype) return null;
	const ctor = (prototype as { constructor?: unknown }).constructor;
	if (typeof ctor !== 'function') return null;
	return ctor as InternalCtor;
}

function extensionBuilder(ctor: InternalCtor): unknown {
	const prototype = ctor.prototype as unknown;
	if (!prototype || typeof prototype !== 'object') return undefined;
	return (prototype as { buildLocalExtensions?: unknown }).buildLocalExtensions;
}

function composerExtensions(options: ComposerOptions): Extension[] {
	const extensions: Extension[] = [];
	if (options.placeholder) extensions.push(placeholder(options.placeholder));
	extensions.push(EditorView.updateListener.of((update: ViewUpdate) => {
		if (update.docChanged) options.onChange();
	}));
	if (options.onSubmit) {
		const submit = options.onSubmit;
		const readNow = options.onReadNow;
		extensions.push(Prec.highest(keymap.of([
			{
				key: 'Mod-Enter',
				run: (view) => {
					if (view.composing) return false;
					submit();
					return true;
				},
				shift: (view) => {
					if (view.composing || !readNow) return false;
					readNow();
					return true;
				},
			},
		])));
	}
	return extensions;
}

function takeFiles(list: FileList | null | undefined, event: Event, options: ComposerOptions): boolean {
	const files = list ? Array.from(list) : [];
	if (files.length === 0 || !options.onPasteFiles) return false;
	event.preventDefault();
	event.stopPropagation();
	options.onPasteFiles(files);
	return true;
}

class LiveComposer implements ComposerEditor {
	readonly el: HTMLElement;
	private readonly app: App;
	private readonly leaf: WorkspaceLeaf;
	private readonly scope: Scope;
	private readonly owner: EditorOwner;
	private readonly internal: InternalEditor;
	private readonly options: ComposerOptions;
	private previousEditor: EditorOwner | null = null;
	private scopePushed = false;
	private blurTimer: number | null = null;
	private destroyed = false;
	private booted = false;
	private onInput: (() => void) | null = null;
	private onFiles: ((event: Event) => void) | null = null;
	private readonly onFocusIn = (event: FocusEvent) => this.noteFocus(event);
	private readonly onFocusOut = (event: FocusEvent) => {
		const next = event.relatedTarget;
		if (next instanceof Node && this.el.contains(next)) return;
		if (next instanceof Element && next.closest(FLOATING)) return;
		this.scheduleRelease();
	};

	constructor(
		app: App,
		Ctor: InternalCtor,
		container: HTMLElement,
		leaf: WorkspaceLeaf,
		parentScope: Scope,
		file: () => TFile | null,
		value: string,
		options: ComposerOptions,
	) {
		this.app = app;
		this.leaf = leaf;
		this.el = container;
		this.options = options;
		this.scope = new Scope(parentScope);
		if (options.onSubmit) {
			const submit = options.onSubmit;
			this.scope.register(['Mod'], 'Enter', (event) => {
				if (event.shiftKey || event.altKey || event.isComposing) return;
				event.preventDefault();
				event.stopPropagation();
				submit();
				return false;
			});
		}
		if (options.onReadNow) {
			const readNow = options.onReadNow;
			this.scope.register(['Mod', 'Shift'], 'Enter', (event) => {
				if (event.altKey || event.isComposing) return;
				event.preventDefault();
				event.stopPropagation();
				readNow();
				return false;
			});
		}
		this.owner = {
			app,
			hoverPopover: null,
			file: null,
			onMarkdownScroll: () => {},
			getMode: () => options.getMode?.() ?? 'source',
			showPreview: () => {
				options.showPreview?.();
			},
			syncScroll: () => {},
		};
		if (options.toggleMode) this.owner.toggleMode = options.toggleMode;
		Object.defineProperty(this.owner, 'file', { get: () => file() });
		this.internal = new Ctor(app, container, this.owner);
		this.owner.editMode = this.internal;
		if (this.internal.editor) this.owner.editor = this.internal.editor;
		try {
			this.setValue(value);
		} catch (error) {
			this.destroy();
			throw error;
		}
		this.el.addEventListener('focusout', this.onFocusOut);
		this.el.ownerDocument.addEventListener('focusin', this.onFocusIn, true);
		liveEditors.push(this);
		retainLeafPatch(app);
	}

	get value(): string {
		return this.editor()?.getValue() ?? '';
	}

	setValue(value: string): void {
		if (!this.booted) {
			this.boot(value);
			return;
		}
		const editor = this.editor();
		if (editor) {
			if (editor.getValue() !== value) editor.setValue(value);
			return;
		}
		this.internal.set?.(value, false);
	}

	selection(): { start: number; end: number } {
		const editor = this.editor();
		const cm = this.view();
		if (cm) {
			const range = cm.state.selection.main;
			return { start: range.from, end: range.to };
		}
		if (!editor) return { start: this.value.length, end: this.value.length };
		const from = editor.getCursor('from');
		const to = editor.getCursor('to');
		return { start: editor.posToOffset(from), end: editor.posToOffset(to) };
	}

	setSelection(start: number, end: number): void {
		const cm = this.view();
		if (cm) {
			const length = cm.state.doc.length;
			const from = Math.max(0, Math.min(start, length));
			const to = Math.max(from, Math.min(end, length));
			if (cm.state.selection.main.from === from && cm.state.selection.main.to === to) return;
			cm.dispatch({ selection: EditorSelection.range(from, to) });
			return;
		}
		const editor = this.editor();
		if (!editor) return;
		editor.setSelection(editor.offsetToPos(start), editor.offsetToPos(end));
	}

	focus(): void {
		const editor = this.editor();
		if (editor) editor.focus();
		else this.view()?.focus();
		this.acquire();
	}

	hasFocus(): boolean {
		if (this.editor()?.hasFocus()) return true;
		return this.view()?.hasFocus ?? false;
	}

	setEditable(editable: boolean): void {
		const dom = this.view()?.contentDOM;
		if (!dom) return;
		dom.contentEditable = editable ? 'true' : 'false';
	}

	setSourceMode(source: boolean): void {
		if (typeof this.internal.sourceMode !== 'boolean' || typeof this.internal.toggleSource !== 'function') return;
		if (this.internal.sourceMode !== source) this.internal.toggleSource();
	}

	destroy(): void {
		if (this.destroyed) return;
		this.destroyed = true;
		if (this.blurTimer !== null) window.clearTimeout(this.blurTimer);
		this.el.ownerDocument.removeEventListener('focusin', this.onFocusIn, true);
		this.el.removeEventListener('focusout', this.onFocusOut);
		try {
			const dom = this.view()?.contentDOM;
			if (dom && this.onInput) dom.removeEventListener('input', this.onInput);
			if (dom && this.onFiles) {
				dom.removeEventListener('paste', this.onFiles, true);
				dom.removeEventListener('drop', this.onFiles, true);
			}
		} catch {
			// The editor did not finish loading.
		}
		this.release();
		const index = liveEditors.indexOf(this);
		if (index >= 0) liveEditors.splice(index, 1);
		if (liveEditors.length === 0) {
			restoreSetActiveLeaf?.();
			restoreSetActiveLeaf = null;
		}
		try {
			this.internal.unload?.();
		} catch {
			// The editor is already gone with the view.
		}
		try {
			this.internal.destroy?.();
		} catch {
			// A second teardown from unload is expected for some builds.
		}
	}

	blocksLeafChange(leaf: WorkspaceLeaf): boolean {
		if (this.destroyed || !this.hasFocus()) return false;
		if (leaf === this.leaf) return false;
		const target = eventTarget(this.app);
		if (target && this.el.contains(target)) return true;
		if (target?.instanceOf(Element) && target.closest(FLOATING)) return true;
		return target === null;
	}

	private editor(): (Editor & { cm?: EditorView }) | null {
		return this.internal.editor ?? this.owner.editor ?? null;
	}

	private view(): EditorView | null {
		return this.editor()?.cm ?? this.internal.activeCM ?? null;
	}

	// The first set() replaces the editor state with Obsidian's extensions.
	// Anything appended before that is discarded.
	private boot(value: string): void {
		this.booted = true;
		if (typeof this.internal.set !== 'function') throw new Error('Decaf composer cannot load the editor.');
		this.internal.set(value, false);
		if (!this.view()) throw new Error('Decaf composer has no editor.');
		this.installExtras();
		const editor = this.editor();
		if (editor && editor.getValue() !== value) editor.setValue(value);
		if (typeof this.options.sourceMode === 'boolean') this.setSourceMode(this.options.sourceMode);
	}

	private installExtras(): void {
		const cm = this.view();
		if (!cm) return;
		try {
			cm.dispatch({ effects: StateEffect.appendConfig.of(composerExtensions(this.options)) });
		} catch {
			// Suggestions and formatting stay. Mod+Enter still sends through the view scope.
		}
		const dom = cm.contentDOM;
		this.onInput = () => {
			if (!this.destroyed) this.options.onChange();
		};
		dom.addEventListener('input', this.onInput);
		if (!this.options.onPasteFiles) return;
		// Capture runs before Obsidian inserts a pasted file into the note.
		this.onFiles = (event: Event) => {
			const data = event instanceof ClipboardEvent
				? event.clipboardData
				: event instanceof DragEvent
					? event.dataTransfer
					: null;
			takeFiles(data?.files, event, this.options);
		};
		dom.addEventListener('paste', this.onFiles, true);
		dom.addEventListener('drop', this.onFiles, true);
	}

	private noteFocus(event: FocusEvent): void {
		const target = event.target;
		if (!(target instanceof Node)) return;
		if (this.el.contains(target)) {
			this.acquire();
			return;
		}
		this.scheduleRelease();
	}

	private acquire(): void {
		if (this.destroyed) return;
		if (this.blurTimer !== null) {
			window.clearTimeout(this.blurTimer);
			this.blurTimer = null;
		}
		if (!this.scopePushed) {
			this.app.keymap.pushScope(this.scope);
			this.scopePushed = true;
		}
		const active = this.app.workspace.activeEditor as EditorOwner | null;
		if (active !== this.owner) {
			this.previousEditor = active;
			this.app.workspace.activeEditor = this.owner;
		}
	}

	private scheduleRelease(): void {
		if (this.blurTimer !== null) window.clearTimeout(this.blurTimer);
		this.blurTimer = window.setTimeout(() => {
			this.blurTimer = null;
			if (this.destroyed || this.hasFocus()) return;
			const active = this.el.ownerDocument.activeElement;
			if (active?.instanceOf(Node) && this.el.contains(active)) return;
			if (active?.instanceOf(Element) && active.closest(FLOATING)) return;
			this.release();
		}, 0);
	}

	private release(): void {
		if (this.scopePushed) {
			this.app.keymap.popScope(this.scope);
			this.scopePushed = false;
		}
		if (this.app.workspace.activeEditor === this.owner) {
			this.app.workspace.activeEditor = this.previousEditor;
		}
		this.previousEditor = null;
	}
}

function eventTarget(app: App): Node | null {
	const target = (app.lastEvent as { target?: EventTarget | null } | null)?.target;
	return target instanceof Node ? target : null;
}

function retainLeafPatch(app: App): void {
	if (restoreSetActiveLeaf) return;
	// The editor calls this method. The patch keeps the chat leaf while the composer is focused.
	const method = 'setActiveLeaf';
	const workspace = app.workspace as unknown as Record<string, ((leaf: WorkspaceLeaf, ...args: unknown[]) => unknown) | undefined>;
	const original = workspace[method];
	if (typeof original !== 'function') return;
	workspace[method] = (leaf: WorkspaceLeaf, ...args: unknown[]) => {
		if (liveEditors.some((editor) => editor.blocksLeafChange(leaf))) return;
		original.call(workspace, leaf, ...args);
	};
	restoreSetActiveLeaf = () => {
		workspace[method] = original;
	};
}
