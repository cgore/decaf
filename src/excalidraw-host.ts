// Calls the Excalidraw plugin when it is already enabled. These tools do not turn it on.

import { normalizePath, TFile, TFolder, type App, type WorkspaceLeaf } from 'obsidian';
import { openVaultFile } from './apply-edit';
import {
	drawingTarget,
	exportFormat,
	exportScale,
	exportTarget,
	formatDrawingList,
	parseScene,
	pngBytes,
	summarizeDrawing,
	svgMarkup,
	vaultRelative,
	EXPORT_SAVE_ERROR,
	type ExcalidrawAdd,
	type ExcalidrawCreate,
	type ExcalidrawExport,
	type SceneElement,
} from './excalidraw';
import { CONFIG_PATH_ERROR, pathInConfigDir, type NoteProposal } from './note-text';
import { queuedPreviewLead, type ProposalGate } from './proposal-gate';
import { argString } from './tools';
import { listFolder, pathInFolder } from './vault-query';

const EXCALIDRAW_PLUGIN_ID = 'obsidian-excalidraw-plugin';
const EXCALIDRAW_VIEW = 'excalidraw';

export const EXCALIDRAW_DISABLED = 'Excalidraw is not enabled.';
export const EXCALIDRAW_NOT_READY = 'Excalidraw is enabled, and its API is not ready.';
export const EXCALIDRAW_CANNOT = 'This Excalidraw cannot do that.';

interface PluginHost {
	enabledPlugins?: { has: (id: string) => boolean };
	plugins?: Record<string, ExcalidrawPlugin | undefined>;
}

interface ExcalidrawPlugin {
	ea?: ExcalidrawAutomate;
	isExcalidrawFile?: (file: TFile) => boolean;
}

interface ExcalidrawAutomate {
	getAPI?: (view?: unknown) => ExcalidrawAutomate;
	isExcalidrawFile?: (file: TFile) => boolean;
	getSceneFromFile?: (file: TFile) => Promise<unknown>;
	addText?: (x: number, y: number, text: string, formatting?: { box?: true; width?: number; height?: number }) => string;
	addRect?: (x: number, y: number, width: number, height: number) => string;
	addEllipse?: (x: number, y: number, width: number, height: number) => string;
	addDiamond?: (x: number, y: number, width: number, height: number) => string;
	addLine?: (points: [number, number][]) => string;
	addArrow?: (points: [number, number][]) => string;
	create?: (params: { exactPath: string }) => Promise<unknown>;
	createPNG?: (templatePath: string, scale?: number) => Promise<unknown>;
	createSVG?: (templatePath: string) => Promise<unknown>;
	addElementsToView?: (repositionToCursor?: boolean, save?: boolean, newElementsOnTop?: boolean) => Promise<boolean>;
}

interface TextFormat {
	box?: true;
	width?: number;
	height?: number;
}

export function excalidrawEnabled(app: App): boolean {
	return pluginHost(app).enabledPlugins?.has(EXCALIDRAW_PLUGIN_ID) === true;
}

export async function runExcalidrawTool(
	name: string,
	app: App,
	chatPath: string,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
	proposals: ProposalGate,
	denyPath: (raw: string) => string | null,
): Promise<string> {
	if (!excalidrawEnabled(app)) return EXCALIDRAW_DISABLED;
	const plugin = excalidrawPlugin(app);
	if (!plugin) return EXCALIDRAW_NOT_READY;
	if (name === 'excalidraw_list') return listDrawings(app, plugin, args, denyPath);
	if (name === 'excalidraw_read') return readDrawing(app, plugin, chatPath, args);
	if (name === 'excalidraw_create') {
		const result = await proposals.run(() => proposeCreate(app, plugin, chatPath, args, onProposal));
		return result.text;
	}
	if (name === 'excalidraw_add') {
		const result = await proposals.run(() => proposeAdd(app, plugin, chatPath, args, onProposal));
		return result.text;
	}
	if (name === 'excalidraw_export') {
		const result = await proposals.run(() => proposeExport(app, plugin, chatPath, args, onProposal));
		return result.text;
	}
	return `Unknown tool ${name}.`;
}

export async function applyExcalidrawCreate(app: App, create: ExcalidrawCreate, anchor: WorkspaceLeaf, open: boolean): Promise<void> {
	const plugin = requiredPlugin(app);
	const api = automate(plugin);
	if (!api || typeof api.create !== 'function') throw new Error(api ? EXCALIDRAW_CANNOT : EXCALIDRAW_NOT_READY);
	if (pathInConfigDir(create.path, app.vault.configDir)) throw new Error(CONFIG_PATH_ERROR);
	if (app.vault.getAbstractFileByPath(create.path)) throw new Error('That drawing already exists.');
	const parent = parentProblem(app, create.path);
	if (parent) throw new Error(parent);
	const problem = paint(api, create.elements);
	if (problem) throw new Error(problem);
	// exactPath writes the elements on this instance, keeps the preview path, and leaves the file closed.
	let created: unknown;
	try {
		created = await api.create({ exactPath: create.path });
	} catch (error) {
		throw failure(error, 'That drawing could not be created.');
	}
	const saved = createdPath(created);
	if (!saved) throw new Error('That drawing could not be created.');
	if (normalizePath(saved) !== normalizePath(create.path)) throw new Error(`Excalidraw saved the drawing as ${saved}.`);
	const file = app.vault.getAbstractFileByPath(create.path);
	if (!(file instanceof TFile)) throw new Error('That drawing could not be created.');
	if (open) await openVaultFile(app, anchor, file, 'tab');
}

export async function applyExcalidrawAdd(app: App, add: ExcalidrawAdd): Promise<void> {
	const plugin = requiredPlugin(app);
	const file = app.vault.getAbstractFileByPath(add.path);
	if (!(file instanceof TFile) || !drawingFile(plugin, file)) throw new Error('That drawing is missing.');
	const view = await openDrawingView(app, file.path);
	if (!view) throw new Error('Open the drawing first.');
	const api = automate(plugin, view);
	if (!api || typeof api.addElementsToView !== 'function') throw new Error(api ? EXCALIDRAW_CANNOT : EXCALIDRAW_NOT_READY);
	const problem = paint(api, add.elements);
	if (problem) throw new Error(problem);
	let saved: boolean;
	try {
		saved = await api.addElementsToView(false, true, true);
	} catch (error) {
		throw failure(error, 'Those elements could not be added.');
	}
	if (!saved) throw new Error('That drawing is not open.');
}

export async function applyExcalidrawExport(app: App, save: ExcalidrawExport, anchor: WorkspaceLeaf): Promise<void> {
	const plugin = requiredPlugin(app);
	if (pathInConfigDir(save.path, app.vault.configDir)) throw new Error(CONFIG_PATH_ERROR);
	if (app.vault.getAbstractFileByPath(save.path)) throw new Error('That file already exists.');
	const parent = parentProblem(app, save.path);
	if (parent) throw new Error(parent);
	const source = app.vault.getAbstractFileByPath(save.source);
	if (!(source instanceof TFile) || !drawingFile(plugin, source)) throw new Error('That drawing is missing.');
	const api = automate(plugin);
	if (!api) throw new Error(EXCALIDRAW_NOT_READY);
	const value = await exportedValue(api, save, source.path);
	const body = await exportBody(value, save.format);
	const file = await writeNewVaultFile(app, save.path, body);
	await openVaultFile(app, anchor, file, 'tab');
}

function listDrawings(app: App, plugin: ExcalidrawPlugin, args: Record<string, unknown>, denyPath: (raw: string) => string | null): string {
	if (!canRecognize(plugin)) return EXCALIDRAW_NOT_READY;
	const folder = listFolder(argString(args, 'path') ?? '', app.vault.configDir);
	if ('error' in folder) return folder.error;
	if (folder.folder) {
		const abstract = app.vault.getAbstractFileByPath(folder.folder);
		if (abstract instanceof TFile) return 'Pass a folder.';
		if (!(abstract instanceof TFolder)) return 'That folder is missing.';
	}
	const paths: string[] = [];
	for (const file of app.vault.getFiles()) {
		if (pathInConfigDir(file.path, app.vault.configDir)) continue;
		if (folder.folder && !pathInFolder(file.path, folder.folder)) continue;
		if (denyPath(file.path)) continue;
		if (!drawingFile(plugin, file)) continue;
		paths.push(file.path);
	}
	paths.sort((left, right) => left.localeCompare(right));
	return formatDrawingList(paths, folder.folder);
}

async function readDrawing(app: App, plugin: ExcalidrawPlugin, chatPath: string, args: Record<string, unknown>): Promise<string> {
	const file = locateDrawing(app, plugin, chatPath, args);
	if (typeof file === 'string') return file;
	const api = automate(plugin);
	if (!api || typeof api.getSceneFromFile !== 'function') return api ? EXCALIDRAW_CANNOT : EXCALIDRAW_NOT_READY;
	let scene: unknown;
	try {
		scene = await api.getSceneFromFile(file);
	} catch (error) {
		return caught(error, 'That drawing could not be read.');
	}
	const elements = sceneElements(scene);
	if (!elements) return 'That drawing could not be read.';
	return `${file.path}\n${summarizeDrawing(elements)}`;
}

function proposeCreate(
	app: App,
	plugin: ExcalidrawPlugin,
	chatPath: string,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
): { text: string; proposed: boolean } {
	const ready = paintReady(plugin);
	if (ready) return { text: ready, proposed: false };
	if (typeof plugin.ea?.create !== 'function') return { text: EXCALIDRAW_CANNOT, proposed: false };
	const raw = argString(args, 'path');
	if (raw === null) return { text: 'Name a drawing.', proposed: false };
	const named = drawingTarget(raw, app.vault.configDir);
	if ('error' in named) return { text: named.error, proposed: false };
	const confirmed = confirmedPath(named.path, app.vault.configDir, 'drawing');
	if (typeof confirmed !== 'string') return { text: confirmed.error, proposed: false };
	const filePath = confirmed;
	if (samePath(filePath, chatPath)) return { text: 'That file is this chat.', proposed: false };
	if (app.vault.getAbstractFileByPath(filePath)) return { text: 'That drawing already exists.', proposed: false };
	const parent = parentProblem(app, filePath);
	if (parent) return { text: parent, proposed: false };
	const scene = parseScene(args.elements);
	if ('error' in scene) return { text: scene.error, proposed: false };
	const behind = onProposal({ kind: 'excalidraw-create', path: filePath, elements: scene.elements });
	const lead = queuedPreviewLead(behind);
	const count = elementCount(scene.elements.length);
	return {
		text: `${lead}A preview is waiting for a new drawing at ${filePath}. It has ${count}. The user accepts or rejects it in the chat. The file is not created yet. Accept leaves it closed. Accept and Open opens it. Describe the drawing in your reply.`,
		proposed: true,
	};
}

async function proposeAdd(
	app: App,
	plugin: ExcalidrawPlugin,
	chatPath: string,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
): Promise<{ text: string; proposed: boolean }> {
	const file = locateDrawing(app, plugin, chatPath, args);
	if (typeof file === 'string') return { text: file, proposed: false };
	const view = await openDrawingView(app, file.path);
	if (!view) return { text: 'Open the drawing first.', proposed: false };
	const ready = paintReady(plugin);
	if (ready) return { text: ready, proposed: false };
	if (typeof plugin.ea?.addElementsToView !== 'function') return { text: EXCALIDRAW_CANNOT, proposed: false };
	const scene = parseScene(args.elements);
	if ('error' in scene) return { text: scene.error, proposed: false };
	if (scene.elements.length === 0) return { text: 'Pass at least one element.', proposed: false };
	const behind = onProposal({ kind: 'excalidraw-add', path: file.path, elements: scene.elements });
	const lead = queuedPreviewLead(behind);
	return {
		text: `${lead}A preview is waiting to add ${elementCount(scene.elements.length)} to ${file.path}. The user accepts or rejects it in the chat. The drawing is not changed yet. Describe the addition in your reply.`,
		proposed: true,
	};
}

function proposeExport(
	app: App,
	plugin: ExcalidrawPlugin,
	chatPath: string,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
): { text: string; proposed: boolean } {
	const format = exportFormat(args.format);
	if (typeof format !== 'string') return { text: format.error, proposed: false };
	if (format === 'svg' && args.scale !== undefined && args.scale !== null && args.scale !== '') return { text: 'Scale is for a PNG.', proposed: false };
	const scale = format === 'png' ? exportScale(args.scale) : 1;
	if (typeof scale !== 'number') return { text: scale.error, proposed: false };
	const file = locateDrawing(app, plugin, chatPath, args);
	if (typeof file === 'string') return { text: file, proposed: false };
	const raw = argString(args, 'to');
	if (raw === null) return { text: 'Name the vault path.', proposed: false };
	const named = exportTarget(raw, format, app.vault.configDir);
	if ('error' in named) return { text: named.error, proposed: false };
	const confirmed = confirmedPath(named.path, app.vault.configDir, format);
	if (typeof confirmed !== 'string') return { text: confirmed.error, proposed: false };
	const filePath = confirmed;
	if (samePath(filePath, chatPath)) return { text: 'That file is this chat.', proposed: false };
	if (app.vault.getAbstractFileByPath(filePath)) return { text: 'That file already exists.', proposed: false };
	const parent = parentProblem(app, filePath);
	if (parent) return { text: parent, proposed: false };
	if (!apiReady(plugin)) return { text: EXCALIDRAW_NOT_READY, proposed: false };
	if (format === 'png' && !hasExport(plugin, 'createPNG')) return { text: EXCALIDRAW_CANNOT, proposed: false };
	if (format === 'svg' && !hasExport(plugin, 'createSVG')) return { text: EXCALIDRAW_CANNOT, proposed: false };
	const behind = onProposal({ kind: 'excalidraw-export', path: filePath, source: file.path, format, scale });
	const lead = queuedPreviewLead(behind);
	return {
		text: `${lead}A preview is waiting to export ${file.path} as ${format.toUpperCase()} to ${filePath}. The user accepts or rejects it in the chat. The file is not created yet. Describe the export in your reply.`,
		proposed: true,
	};
}

function locateDrawing(app: App, plugin: ExcalidrawPlugin, chatPath: string, args: Record<string, unknown>): TFile | string {
	if (!canRecognize(plugin)) return EXCALIDRAW_NOT_READY;
	const raw = argString(args, 'path');
	if (raw === null) return 'Pass a path.';
	const relative = vaultRelative(raw, app.vault.configDir, 'Pass a path.');
	if ('error' in relative) return relative.error;
	if (samePath(relative.path, chatPath)) return 'That file is this chat.';
	const file = findVaultFile(app, chatPath, relative.path);
	if (!file) return 'That drawing is missing.';
	if (samePath(file.path, chatPath)) return 'That file is this chat.';
	if (!drawingFile(plugin, file)) return 'That file is not an Excalidraw drawing.';
	return file;
}

function findVaultFile(app: App, chatPath: string, relative: string): TFile | null {
	const direct = app.vault.getAbstractFileByPath(normalizePath(relative));
	if (direct instanceof TFile) return direct;
	const lower = relative.toLowerCase();
	if (!lower.endsWith('.excalidraw.md')) {
		const withDrawing = app.vault.getAbstractFileByPath(normalizePath(`${relative}.excalidraw.md`));
		if (withDrawing instanceof TFile) return withDrawing;
	}
	if (!lower.endsWith('.md')) {
		const withMd = app.vault.getAbstractFileByPath(normalizePath(`${relative}.md`));
		if (withMd instanceof TFile) return withMd;
	}
	const linked = app.metadataCache.getFirstLinkpathDest(relative.replace(/\.md$/i, ''), chatPath);
	return linked instanceof TFile ? linked : null;
}

async function openDrawingView(app: App, filePath: string): Promise<object | null> {
	const leaves: WorkspaceLeaf[] = [];
	app.workspace.iterateAllLeaves((leaf) => {
		leaves.push(leaf);
	});
	for (const leaf of leaves) {
		if (leaf.getViewState().type !== EXCALIDRAW_VIEW) continue;
		if (leaf.isDeferred) {
			try {
				await leaf.loadIfDeferred();
			} catch {
				continue;
			}
		}
		const view = leaf.view;
		if (!view || typeof view !== 'object') continue;
		const file = viewFile(view);
		if (file?.path === filePath && viewLoaded(view)) return view;
	}
	return null;
}

function viewFile(view: object): TFile | null {
	if (!('file' in view)) return null;
	const file = (view as { file?: unknown }).file;
	return file instanceof TFile ? file : null;
}

function viewLoaded(view: object): boolean {
	if (!('_loaded' in view)) return true;
	return (view as { _loaded?: unknown })._loaded === true;
}

function paint(api: ExcalidrawAutomate, elements: readonly SceneElement[]): string | null {
	for (const element of elements) {
		if (element.type === 'text') {
			if (typeof api.addText !== 'function') return EXCALIDRAW_CANNOT;
			api.addText(element.x, element.y, element.text, textFormatting(element));
			continue;
		}
		if (element.type === 'rect') {
			if (typeof api.addRect !== 'function') return EXCALIDRAW_CANNOT;
			api.addRect(element.x, element.y, element.width, element.height);
			continue;
		}
		if (element.type === 'ellipse') {
			if (typeof api.addEllipse !== 'function') return EXCALIDRAW_CANNOT;
			api.addEllipse(element.x, element.y, element.width, element.height);
			continue;
		}
		if (element.type === 'diamond') {
			if (typeof api.addDiamond !== 'function') return EXCALIDRAW_CANNOT;
			api.addDiamond(element.x, element.y, element.width, element.height);
			continue;
		}
		if (element.type === 'line') {
			if (typeof api.addLine !== 'function') return EXCALIDRAW_CANNOT;
			api.addLine(element.points);
			continue;
		}
		if (typeof api.addArrow !== 'function') return EXCALIDRAW_CANNOT;
		api.addArrow(element.points);
	}
	return null;
}

function textFormatting(element: SceneElement): TextFormat | undefined {
	const formatting: TextFormat = {};
	if (element.box) formatting.box = true;
	if (element.width > 0) formatting.width = element.width;
	if (element.height > 0) formatting.height = element.height;
	if (!element.box && element.width <= 0 && element.height <= 0) return undefined;
	return formatting;
}

async function exportedValue(api: ExcalidrawAutomate, save: ExcalidrawExport, source: string): Promise<unknown> {
	try {
		if (save.format === 'png') {
			if (typeof api.createPNG !== 'function') throw new Error(EXCALIDRAW_CANNOT);
			return await api.createPNG(source, save.scale);
		}
		if (typeof api.createSVG !== 'function') throw new Error(EXCALIDRAW_CANNOT);
		return await api.createSVG(source);
	} catch (error) {
		if (error instanceof Error && error.message === EXCALIDRAW_CANNOT) throw error;
		throw failure(error, 'That drawing could not be exported.');
	}
}

async function exportBody(value: unknown, format: 'png' | 'svg'): Promise<Uint8Array | string> {
	if (format === 'svg') {
		const svg = svgMarkup(value);
		if (typeof svg !== 'string') throw new Error(svg.error);
		return svg;
	}
	const bytes = await pngBytesFrom(value);
	if (!(bytes instanceof Uint8Array)) throw new Error(bytes.error);
	return bytes;
}

async function pngBytesFrom(value: unknown): Promise<Uint8Array | { error: string }> {
	if (typeof Blob !== 'undefined' && value instanceof Blob) {
		if (value.size === 0) return { error: EXPORT_SAVE_ERROR };
		return new Uint8Array(await value.arrayBuffer());
	}
	return pngBytes(value);
}

async function writeNewVaultFile(app: App, filePath: string, body: Uint8Array | string): Promise<TFile> {
	if (app.vault.getAbstractFileByPath(filePath)) throw new Error('That file already exists.');
	await ensureFolders(app, filePath);
	if (typeof body === 'string') {
		const file = await app.vault.create(filePath, body);
		if (!(file instanceof TFile)) throw new Error('That file could not be saved.');
		return file;
	}
	const copy = new ArrayBuffer(body.byteLength);
	new Uint8Array(copy).set(body);
	const file = await app.vault.createBinary(filePath, copy);
	if (!(file instanceof TFile)) throw new Error('That file could not be saved.');
	return file;
}

async function ensureFolders(app: App, filePath: string): Promise<void> {
	const parent = parentFolder(filePath);
	if (!parent) return;
	const parts = parent.split('/');
	let current = '';
	for (const part of parts) {
		current = current ? `${current}/${part}` : part;
		const existing = app.vault.getAbstractFileByPath(current);
		if (!existing) await app.vault.createFolder(current);
		else if (!(existing instanceof TFolder)) throw new Error(`${current} is not a folder.`);
	}
}

function parentProblem(app: App, filePath: string): string | null {
	const parent = parentFolder(filePath);
	if (!parent) return null;
	const existing = app.vault.getAbstractFileByPath(parent);
	if (existing instanceof TFile) return `${parent} is not a folder.`;
	return null;
}

function parentFolder(filePath: string): string {
	const slash = filePath.lastIndexOf('/');
	return slash < 0 ? '' : filePath.slice(0, slash);
}

function sceneElements(value: unknown): unknown[] | null {
	if (!value || typeof value !== 'object' || !('elements' in value)) return null;
	const elements = (value as { elements?: unknown }).elements;
	return Array.isArray(elements) ? elements : null;
}

function createdPath(value: unknown): string | null {
	if (typeof value === 'string' && value.trim()) return value.trim();
	if (!value || typeof value !== 'object' || !('path' in value)) return null;
	const named = (value as { path?: unknown }).path;
	return typeof named === 'string' && named.trim() ? named.trim() : null;
}

function elementCount(count: number): string {
	if (count === 0) return 'no elements';
	if (count === 1) return '1 element';
	return `${count} elements`;
}

function drawingFile(plugin: ExcalidrawPlugin, file: TFile): boolean {
	if (typeof plugin.isExcalidrawFile === 'function') return plugin.isExcalidrawFile(file);
	if (typeof plugin.ea?.isExcalidrawFile === 'function') return plugin.ea.isExcalidrawFile(file);
	return false;
}

function canRecognize(plugin: ExcalidrawPlugin): boolean {
	return typeof plugin.isExcalidrawFile === 'function' || typeof plugin.ea?.isExcalidrawFile === 'function';
}

function automate(plugin: ExcalidrawPlugin, view?: unknown): ExcalidrawAutomate | null {
	const ea = plugin.ea;
	if (!ea || typeof ea.getAPI !== 'function') return null;
	const next = ea.getAPI(view);
	if (!next || typeof next !== 'object') return null;
	return next;
}

function requiredPlugin(app: App): ExcalidrawPlugin {
	if (!excalidrawEnabled(app)) throw new Error(EXCALIDRAW_DISABLED);
	const plugin = excalidrawPlugin(app);
	if (!plugin) throw new Error(EXCALIDRAW_NOT_READY);
	return plugin;
}

function excalidrawPlugin(app: App): ExcalidrawPlugin | null {
	if (!excalidrawEnabled(app)) return null;
	return pluginHost(app).plugins?.[EXCALIDRAW_PLUGIN_ID] ?? null;
}

function pluginHost(app: App): PluginHost {
	const host = app as unknown as { plugins?: PluginHost };
	return host.plugins ?? {};
}

function samePath(left: string, right: string): boolean {
	return normalizePath(left) === normalizePath(right);
}

function confirmedPath(rawPath: string, configDir: string, kind: 'drawing' | 'png' | 'svg'): string | { error: string } {
	const filePath = normalizePath(rawPath);
	if (pathInConfigDir(filePath, configDir)) return { error: CONFIG_PATH_ERROR };
	const again = kind === 'drawing' ? drawingTarget(filePath, configDir) : exportTarget(filePath, kind, configDir);
	if ('error' in again) return again;
	if (again.path !== filePath) return { error: 'Name a visible path inside the vault.' };
	return filePath;
}

function apiReady(plugin: ExcalidrawPlugin): boolean {
	return typeof plugin.ea?.getAPI === 'function';
}

function paintReady(plugin: ExcalidrawPlugin): string | null {
	if (!apiReady(plugin)) return EXCALIDRAW_NOT_READY;
	const ea = plugin.ea;
	if (!ea) return EXCALIDRAW_NOT_READY;
	if (typeof ea.addText !== 'function' || typeof ea.addRect !== 'function' || typeof ea.addEllipse !== 'function' || typeof ea.addDiamond !== 'function' || typeof ea.addLine !== 'function' || typeof ea.addArrow !== 'function') {
		return EXCALIDRAW_CANNOT;
	}
	return null;
}

function hasExport(plugin: ExcalidrawPlugin, key: 'createPNG' | 'createSVG'): boolean {
	const ea = plugin.ea;
	if (!ea) return false;
	return typeof ea[key] === 'function';
}

function caught(error: unknown, fallback: string): string {
	const message = error instanceof Error ? error.message.trim() : '';
	if (!message) return fallback;
	return message.length > 300 ? `${message.slice(0, 300)}…` : message;
}

function failure(error: unknown, fallback: string): Error {
	return new Error(caught(error, fallback));
}
