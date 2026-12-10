// Calls the Templater plugin when it is already enabled. These tools do not turn it on.
// A preview records the operation. The template runs when the user accepts.

import { getFrontMatterInfo, MarkdownView, normalizePath, parseYaml, stringifyYaml, TFile, TFolder, type App, type Editor, type WorkspaceLeaf } from 'obsidian';
import { openVaultFile } from './apply-edit';
import { isDecafChatFile, isDecafRootFile } from './chat-files';
import { CONFIG_PATH_ERROR, pathInConfigDir, type NoteProposal } from './note-text';
import { queuedPreviewLead, type ProposalGate } from './proposal-gate';
import { argString } from './tools';
import {
	createTarget,
	fileTemplateEntry,
	folderTemplateEntry,
	formatTemplateList,
	formatTemplateRead,
	hotkeyEntry,
	joinMergedNote,
	mergeFrontmatter,
	startupEntry,
	TEMPLATE_SIDE_EFFECT,
	templateExtension,
	templateLookup,
	vaultNotePath,
	type TemplateEntry,
	type TemplaterApply,
	type TemplaterCreate,
	type TemplaterInsert,
	type TemplaterRun,
} from './templater';

const TEMPLATER_PLUGIN_ID = 'templater-obsidian';
const RUN_APPEND = 1;
const RUN_OVERWRITE = 2;
const RUN_OVERWRITE_ACTIVE = 3;

export const TEMPLATER_DISABLED = 'Templater is not enabled.';
export const TEMPLATER_NOT_READY = 'Templater is enabled, and its API is not ready.';
export const TEMPLATER_CANNOT = 'This Templater cannot do that.';

interface PluginHost {
	enabledPlugins?: { has: (id: string) => boolean };
	plugins?: Record<string, TemplaterPlugin | undefined>;
}

interface TemplaterPlugin {
	settings?: TemplaterSettings;
	templater?: TemplaterEngine;
}

interface TemplaterSettings {
	templates_folder?: unknown;
	folder_templates?: unknown;
	file_templates?: unknown;
	startup_templates?: unknown;
	enabled_templates_hotkeys?: unknown;
}

interface TemplaterEngine {
	create_new_note_from_template?: (template: TFile, folder: TFolder | string, filename: string, open?: boolean) => Promise<unknown>;
	read_and_parse_template?: (config: RunningConfig) => Promise<unknown>;
	start_templater_task?: (filePath: string) => void;
	end_templater_task?: (filePath: string) => Promise<void>;
}

interface RunningConfig {
	template_file: TFile;
	target_file: TFile;
	run_mode: number;
	active_file: TFile | null;
}

interface PropertyView {
	metadataEditor?: { insertProperties?: (properties: Record<string, unknown>) => void };
}

export function templaterEnabled(app: App): boolean {
	return pluginHost(app).enabledPlugins?.has(TEMPLATER_PLUGIN_ID) === true;
}

export async function runTemplaterTool(
	name: string,
	app: App,
	chatPath: string,
	args: Record<string, unknown>,
	neighborPath: string | null,
	onProposal: (proposal: NoteProposal) => number,
	proposals: ProposalGate,
	denyPath: (raw: string) => string | null,
): Promise<string> {
	if (!templaterEnabled(app)) return TEMPLATER_DISABLED;
	const plugin = templaterPlugin(app);
	if (!plugin) return TEMPLATER_NOT_READY;
	if (name === 'templater_list') return listTemplates(app, plugin, denyPath);
	if (name === 'templater_read') return readTemplate(app, plugin, args, denyPath);
	if (name === 'templater_create') {
		const result = await proposals.run(() => proposeCreate(app, plugin, chatPath, args, onProposal, denyPath));
		return result.text;
	}
	if (name === 'templater_apply') {
		const result = await proposals.run(() => proposeApply(app, plugin, chatPath, args, onProposal, denyPath));
		return result.text;
	}
	if (name === 'templater_insert') {
		const result = await proposals.run(() => proposeInsert(app, plugin, chatPath, neighborPath, args, onProposal, denyPath));
		return result.text;
	}
	if (name === 'templater_run_commands') {
		const result = await proposals.run(() => proposeRun(app, plugin, chatPath, args, onProposal, denyPath));
		return result.text;
	}
	return `Unknown tool ${name}.`;
}

export async function applyTemplaterCreate(app: App, create: TemplaterCreate, anchor: WorkspaceLeaf, open: boolean): Promise<void> {
	const engine = requiredEngine(app);
	if (typeof engine.create_new_note_from_template !== 'function') throw new Error(TEMPLATER_CANNOT);
	const template = existingTemplate(app, create.template);
	if (typeof template === 'string') throw new Error(template);
	const folder = await folderFor(app, create.folder);
	let created: unknown;
	try {
		// The last argument leaves the new note closed. Accept and Open opens it from here.
		created = await engine.create_new_note_from_template(template, folder, create.filename, false);
	} catch (error) {
		throw failure(error, 'That note could not be created.');
	}
	if (!(created instanceof TFile)) throw new Error('That note could not be created.');
	if (pathInConfigDir(created.path, app.vault.configDir)) throw new Error(CONFIG_PATH_ERROR);
	if (open) await openVaultFile(app, anchor, created, 'tab');
}

export async function applyTemplaterApply(app: App, edit: TemplaterApply, anchor: WorkspaceLeaf, open: boolean): Promise<void> {
	const rendered = await renderOnTarget(app, edit.template, edit.path, RUN_OVERWRITE);
	const target = existingNote(app, edit.path);
	if (typeof target === 'string') throw new Error(target);
	await writeProduced(app, target, anchor, open, (existing) => mergeOutput(existing, rendered, target.extension === 'md'));
}

export async function applyTemplaterInsert(app: App, edit: TemplaterInsert): Promise<void> {
	const target = existingNote(app, edit.path);
	if (typeof target === 'string') throw new Error(target);
	const view = await markdownView(app, target);
	if (!view) throw new Error('Open the note first.');
	const rendered = await renderOnTarget(app, edit.template, target.path, RUN_APPEND);
	const parts = readParts(rendered);
	view.editor.replaceSelection(parts.body);
	if (Object.keys(parts.frontmatter).length === 0) return;
	if (!insertFrontmatter(view, parts.frontmatter)) {
		throw new Error('The template output was inserted. Frontmatter was not changed.');
	}
	// The metadata editor takes the new properties on a later turn, as Templater waits before saving.
	await new Promise<void>((resolve) => {
		window.setTimeout(resolve, 100);
	});
	await view.save();
}

export async function applyTemplaterRun(app: App, edit: TemplaterRun, anchor: WorkspaceLeaf, open: boolean): Promise<void> {
	const target = existingNote(app, edit.path);
	if (typeof target === 'string') throw new Error(target);
	const mode = samePath(target.path, activeFilePath(app)) ? RUN_OVERWRITE_ACTIVE : RUN_OVERWRITE;
	const rendered = await renderOnTarget(app, target.path, target.path, mode);
	await writeProduced(app, target, anchor, open, () => rendered);
}

function listTemplates(app: App, plugin: TemplaterPlugin, denyPath: (raw: string) => string | null): string {
	const settings = plugin.settings;
	if (!settings) return TEMPLATER_NOT_READY;
	const folder = templatesFolder(settings.templates_folder);
	const entries: TemplateEntry[] = [];
	appendEntries(entries, settings.folder_templates, folderTemplateEntry, denyPath);
	appendEntries(entries, settings.file_templates, fileTemplateEntry, denyPath);
	appendEntries(entries, settings.startup_templates, startupEntry, denyPath);
	appendEntries(entries, settings.enabled_templates_hotkeys, hotkeyEntry, denyPath);
	let missing = '';
	if (folder) {
		const abstract = app.vault.getAbstractFileByPath(folder);
		if (!(abstract instanceof TFolder)) missing = `The templates folder ${folder} is missing.`;
		else appendFolderTemplates(app, folder, entries, denyPath);
	}
	const body = formatTemplateList(entries);
	if (!missing) return body;
	if (entries.length === 0) return missing;
	return `${missing}\n${body}`;
}

async function readTemplate(app: App, plugin: TemplaterPlugin, args: Record<string, unknown>, denyPath: (raw: string) => string | null): Promise<string> {
	const raw = argString(args, 'path') ?? argString(args, 'template');
	if (raw === null) return 'Name a template.';
	const template = resolveTemplate(app, plugin, raw, denyPath);
	if (typeof template === 'string') return template;
	try {
		const body = await app.vault.read(template);
		return formatTemplateRead(template.path, body);
	} catch (error) {
		return caught(error, 'That template could not be read.');
	}
}

function proposeCreate(
	app: App,
	plugin: TemplaterPlugin,
	chatPath: string,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
	denyPath: (raw: string) => string | null,
): { text: string; proposed: boolean } {
	const engine = plugin.templater;
	if (!engine || typeof engine.create_new_note_from_template !== 'function') return { text: engine ? TEMPLATER_CANNOT : TEMPLATER_NOT_READY, proposed: false };
	const rawTemplate = argString(args, 'template');
	if (rawTemplate === null) return { text: 'Name a template.', proposed: false };
	const template = resolveTemplate(app, plugin, rawTemplate, denyPath);
	if (typeof template === 'string') return { text: template, proposed: false };
	const templateReason = protectedFile(app, template, chatPath);
	if (templateReason) return { text: templateReason, proposed: false };
	const rawPath = argString(args, 'path');
	if (rawPath === null) return { text: 'Name the new note.', proposed: false };
	const named = createTarget(rawPath, templateExtension(template.extension), app.vault.configDir);
	if ('error' in named) return { text: named.error, proposed: false };
	if (denyPath(shownPath(named))) return { text: 'Decaf denied that path.', proposed: false };
	if (samePath(shownPath(named), chatPath)) return { text: 'That file is a Decaf chat. Leave the chat note unchanged.', proposed: false };
	const create: TemplaterCreate = { template: template.path, folder: named.folder, filename: named.filename, extension: named.extension };
	const behind = onProposal({ kind: 'templater-create', ...create });
	const lead = queuedPreviewLead(behind);
	return {
		text: `${lead}A preview is waiting for a new note from ${create.template} at ${shownPath(named)}. Templater keeps an existing file and writes the next name, such as Name, Name_0, or Name_1. The extension comes from the template. The user accepts or rejects it in the chat. The file is not created yet. Accept leaves it closed. Accept and Open opens it. ${TEMPLATE_SIDE_EFFECT}`,
		proposed: true,
	};
}

function proposeApply(
	app: App,
	plugin: TemplaterPlugin,
	chatPath: string,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
	denyPath: (raw: string) => string | null,
): { text: string; proposed: boolean } {
	const ready = renderReady(plugin);
	if (ready) return { text: ready, proposed: false };
	const rawTemplate = argString(args, 'template');
	if (rawTemplate === null) return { text: 'Name a template.', proposed: false };
	const template = resolveTemplate(app, plugin, rawTemplate, denyPath);
	if (typeof template === 'string') return { text: template, proposed: false };
	const templateReason = protectedFile(app, template, chatPath);
	if (templateReason) return { text: templateReason, proposed: false };
	const note = targetNote(app, chatPath, args, denyPath);
	if (typeof note === 'string') return { text: note, proposed: false };
	const edit: TemplaterApply = { template: template.path, path: note.path };
	const behind = onProposal({ kind: 'templater-apply', ...edit });
	const lead = queuedPreviewLead(behind);
	return {
		text: `${lead}A preview is waiting to append ${edit.template} to ${edit.path}. The note stays first, the template output is appended after it, and frontmatter is merged. The user accepts or rejects it in the chat. The note is not changed yet. ${TEMPLATE_SIDE_EFFECT}`,
		proposed: true,
	};
}

function proposeInsert(
	app: App,
	plugin: TemplaterPlugin,
	chatPath: string,
	neighborPath: string | null,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
	denyPath: (raw: string) => string | null,
): { text: string; proposed: boolean } {
	const ready = renderReady(plugin);
	if (ready) return { text: ready, proposed: false };
	const rawTemplate = argString(args, 'template');
	if (rawTemplate === null) return { text: 'Name a template.', proposed: false };
	const template = resolveTemplate(app, plugin, rawTemplate, denyPath);
	if (typeof template === 'string') return { text: template, proposed: false };
	const templateReason = protectedFile(app, template, chatPath);
	if (templateReason) return { text: templateReason, proposed: false };
	const requested = argString(args, 'path');
	const note = requested === null ? neighborNote(app, chatPath, neighborPath, denyPath) : targetNote(app, chatPath, args, denyPath);
	if (typeof note === 'string') return { text: note, proposed: false };
	if (note.extension !== 'md') return { text: 'That file is not a Markdown note.', proposed: false };
	if (!markdownLeaf(app, note)) return { text: 'Open the note first.', proposed: false };
	const edit: TemplaterInsert = { template: template.path, path: note.path };
	const behind = onProposal({ kind: 'templater-insert', ...edit });
	const lead = queuedPreviewLead(behind);
	return {
		text: `${lead}A preview is waiting to insert ${edit.template} at the cursor in ${edit.path}. The user accepts or rejects it in the chat. The note is not changed yet. ${TEMPLATE_SIDE_EFFECT}`,
		proposed: true,
	};
}

function proposeRun(
	app: App,
	plugin: TemplaterPlugin,
	chatPath: string,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
	denyPath: (raw: string) => string | null,
): { text: string; proposed: boolean } {
	const ready = renderReady(plugin);
	if (ready) return { text: ready, proposed: false };
	const note = targetNote(app, chatPath, args, denyPath);
	if (typeof note === 'string') return { text: note, proposed: false };
	const edit: TemplaterRun = { path: note.path };
	const behind = onProposal({ kind: 'templater-commands', ...edit });
	const lead = queuedPreviewLead(behind);
	return {
		text: `${lead}A preview is waiting to run the Templater commands in ${edit.path} and replace the note with the result. The user accepts or rejects it in the chat. The note is not changed yet. ${TEMPLATE_SIDE_EFFECT}`,
		proposed: true,
	};
}

async function renderOnTarget(app: App, templatePath: string, targetPath: string, runMode: number): Promise<string> {
	const engine = requiredEngine(app);
	const template = existingTemplate(app, templatePath);
	if (typeof template === 'string') throw new Error(template);
	const target = existingNote(app, targetPath);
	if (typeof target === 'string') throw new Error(target);
	return renderTemplate(engine, template, target, runMode);
}

async function renderTemplate(engine: TemplaterEngine, template: TFile, target: TFile, runMode: number): Promise<string> {
	if (typeof engine.read_and_parse_template !== 'function' || typeof engine.start_templater_task !== 'function' || typeof engine.end_templater_task !== 'function') {
		throw new Error(TEMPLATER_CANNOT);
	}
	// Mark the target before rendering so Templater's file-creation hook does not apply the template again.
	engine.start_templater_task(target.path);
	try {
		const rendered = await engine.read_and_parse_template({
			template_file: template,
			target_file: target,
			run_mode: runMode,
			active_file: target,
		});
		if (typeof rendered !== 'string') throw new Error('That template could not be read.');
		return rendered;
	} catch (error) {
		if (error instanceof Error && (error.message === 'That template could not be read.' || error.message === TEMPLATER_CANNOT)) throw error;
		throw failure(error, 'That template could not be read.');
	} finally {
		try {
			await engine.end_templater_task(target.path);
		} catch {
			// The rendered text is kept when teardown fails.
		}
	}
}

async function writeProduced(
	app: App,
	file: TFile,
	anchor: WorkspaceLeaf,
	open: boolean,
	produce: (existing: string) => string,
): Promise<void> {
	const leaf = markdownLeaf(app, file);
	if (leaf || (open && file.extension === 'md')) {
		const view = leaf ? await readyMarkdown(leaf, file) : await openMarkdown(app, file);
		replaceEditor(view.editor, produce(view.editor.getValue()));
		return;
	}
	await app.vault.process(file, (data) => produce(data));
	if (open) await openVaultFile(app, anchor, file, 'tab');
}

function mergeOutput(existing: string, rendered: string, markdown: boolean): string {
	if (!markdown) return existing + rendered;
	const left = readParts(existing);
	const right = readParts(rendered);
	const frontmatter = mergeFrontmatter(left.frontmatter, right.frontmatter);
	return joinMergedNote(left.body, right.body, frontmatter, (value) => stringifyYaml(value));
}

function readParts(text: string): { frontmatter: Record<string, unknown>; body: string } {
	const info = getFrontMatterInfo(text);
	if (!info.frontmatter) return { frontmatter: {}, body: text };
	try {
		const parsed: unknown = parseYaml(info.frontmatter);
		if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { frontmatter: {}, body: text };
		return { frontmatter: parsed as Record<string, unknown>, body: text.slice(info.contentStart) };
	} catch {
		return { frontmatter: {}, body: text };
	}
}

function replaceEditor(editor: Editor, next: string): void {
	const last = editor.lastLine();
	editor.transaction({
		changes: [{ from: { line: 0, ch: 0 }, to: { line: last, ch: editor.getLine(last).length }, text: next }],
	});
}

function insertFrontmatter(view: MarkdownView, properties: Record<string, unknown>): boolean {
	const editor = (view as unknown as PropertyView).metadataEditor;
	const insert = editor?.insertProperties;
	if (!editor || typeof insert !== 'function') return false;
	insert.call(editor, properties);
	return true;
}

function resolveTemplate(app: App, plugin: TemplaterPlugin, raw: string, denyPath: (raw: string) => string | null): TFile | string {
	const folder = templatesFolder(plugin.settings?.templates_folder);
	const lookup = templateLookup(raw, folder, app.vault.configDir);
	if ('error' in lookup) return lookup.error;
	for (const candidate of lookup.candidates) {
		const blocked = denyPath(candidate);
		if (blocked) return blocked;
		const file = app.vault.getAbstractFileByPath(normalizePath(candidate));
		if (file instanceof TFile) {
			if (pathInConfigDir(file.path, app.vault.configDir)) return CONFIG_PATH_ERROR;
			return file;
		}
	}
	return `Template "${raw.trim()}" not found.`;
}

function targetNote(app: App, chatPath: string, args: Record<string, unknown>, denyPath: (raw: string) => string | null): TFile | string {
	const raw = argString(args, 'path');
	if (raw === null) return 'Name a note.';
	return locateNote(app, raw, chatPath, denyPath);
}

function neighborNote(app: App, chatPath: string, neighborPath: string | null, denyPath: (raw: string) => string | null): TFile | string {
	if (!neighborPath) return 'Open the note first.';
	return locateNote(app, neighborPath, chatPath, denyPath);
}

function locateNote(app: App, raw: string, chatPath: string, denyPath: (raw: string) => string | null): TFile | string {
	const named = vaultNotePath(raw, app.vault.configDir, 'Name a note.');
	if ('error' in named) return named.error;
	const candidates = named.path.toLowerCase().endsWith('.md') ? [named.path] : [named.path, `${named.path}.md`];
	for (const candidate of candidates) {
		const blocked = denyPath(candidate);
		if (blocked) return blocked;
		const file = app.vault.getAbstractFileByPath(normalizePath(candidate));
		if (!(file instanceof TFile)) continue;
		return acceptedNote(app, file, chatPath);
	}
	const linked = app.metadataCache.getFirstLinkpathDest(named.path.replace(/\.md$/i, ''), chatPath);
	if (!(linked instanceof TFile)) return 'That note is missing.';
	const blocked = denyPath(linked.path);
	if (blocked) return blocked;
	return acceptedNote(app, linked, chatPath);
}

function acceptedNote(app: App, file: TFile, chatPath: string): TFile | string {
	if (pathInConfigDir(file.path, app.vault.configDir)) return CONFIG_PATH_ERROR;
	const acceptedReason = protectedFile(app, file, chatPath);
	if (acceptedReason) return acceptedReason;
	return file;
}

function existingTemplate(app: App, filePath: string): TFile | string {
	if (pathInConfigDir(filePath, app.vault.configDir)) return CONFIG_PATH_ERROR;
	const file = app.vault.getAbstractFileByPath(filePath);
	if (!(file instanceof TFile)) return 'That template is missing.';
	return file;
}

function existingNote(app: App, filePath: string): TFile | string {
	if (pathInConfigDir(filePath, app.vault.configDir)) return CONFIG_PATH_ERROR;
	const file = app.vault.getAbstractFileByPath(filePath);
	if (!(file instanceof TFile)) return 'That note is missing.';
	if (isDecafChatFile(app, file)) return 'That file is a Decaf chat. Leave the chat note unchanged.';
	if (isDecafRootFile(app, file)) return 'That file is a Decaf root. Leave the root note unchanged.';
	return file;
}

function appendFolderTemplates(app: App, folder: string, entries: TemplateEntry[], denyPath: (raw: string) => string | null): void {
	const paths: string[] = [];
	for (const file of app.vault.getMarkdownFiles()) {
		if (!file.path.startsWith(`${folder}/`)) continue;
		if (pathInConfigDir(file.path, app.vault.configDir)) continue;
		if (denyPath(file.path)) continue;
		paths.push(file.path);
	}
	paths.sort((left, right) => left.localeCompare(right));
	for (const filePath of paths) entries.push({ path: filePath, kind: 'template', applies: 'templates folder' });
}

function appendEntries(
	entries: TemplateEntry[],
	value: unknown,
	read: (item: unknown) => TemplateEntry | null,
	denyPath: (raw: string) => string | null,
): void {
	if (!Array.isArray(value)) return;
	for (const item of value) {
		const entry = read(item);
		if (!entry) continue;
		if (denyPath(entry.path)) continue;
		entries.push(entry);
	}
}

async function folderFor(app: App, folder: string): Promise<TFolder> {
	if (!folder) return app.vault.getRoot();
	const parts = folder.split('/');
	let current = '';
	for (const part of parts) {
		current = current ? `${current}/${part}` : part;
		const existing = app.vault.getAbstractFileByPath(current);
		if (!existing) await app.vault.createFolder(current);
		else if (!(existing instanceof TFolder)) throw new Error(`${current} is not a folder.`);
	}
	const found = app.vault.getAbstractFileByPath(folder);
	if (!(found instanceof TFolder)) throw new Error(`${folder} is not a folder.`);
	return found;
}

async function readyMarkdown(leaf: WorkspaceLeaf, file: TFile): Promise<MarkdownView> {
	if (leaf.isDeferred) await leaf.loadIfDeferred();
	const view = leaf.view;
	if (!(view instanceof MarkdownView) || view.file?.path !== file.path) throw new Error('Open the note to apply this edit.');
	return view;
}

async function openMarkdown(app: App, file: TFile): Promise<MarkdownView> {
	const created = app.workspace.getLeaf(true);
	await created.openFile(file, { active: false });
	return readyMarkdown(created, file);
}

async function markdownView(app: App, file: TFile): Promise<MarkdownView | null> {
	const leaf = markdownLeaf(app, file);
	if (!leaf) return null;
	if (leaf.isDeferred) await leaf.loadIfDeferred();
	const view = leaf.view;
	if (!(view instanceof MarkdownView) || view.file?.path !== file.path) return null;
	return view;
}

function markdownLeaf(app: App, file: TFile): WorkspaceLeaf | null {
	const matches: WorkspaceLeaf[] = [];
	app.workspace.iterateAllLeaves((leaf) => {
		if (leaf.getViewState().type === 'markdown' && leafPath(leaf) === file.path) matches.push(leaf);
	});
	return matches.find((leaf) => !leaf.isDeferred && leaf.view instanceof MarkdownView) ?? matches[0] ?? null;
}

function leafPath(leaf: WorkspaceLeaf): string {
	const state = leaf.getViewState().state;
	if (state && typeof state === 'object' && typeof (state as { file?: unknown }).file === 'string') return (state as { file: string }).file;
	if (!leaf.isDeferred && leaf.view instanceof MarkdownView && leaf.view.file) return leaf.view.file.path;
	return '';
}

function activeFilePath(app: App): string {
	const editorFile = app.workspace.activeEditor?.file;
	if (editorFile instanceof TFile) return editorFile.path;
	const active = app.workspace.getActiveFile();
	return active instanceof TFile ? active.path : '';
}

function templatesFolder(value: unknown): string {
	if (typeof value !== 'string') return '';
	const cleaned = normalizePath(value).replace(/^\/+|\/+$/g, '');
	if (!cleaned || cleaned === '.' || cleaned === '..') return '';
	return cleaned;
}

function shownPath(named: { folder: string; filename: string; extension: string }): string {
	const file = `${named.filename}.${named.extension}`;
	return named.folder ? `${named.folder}/${file}` : file;
}

function renderReady(plugin: TemplaterPlugin): string | null {
	const engine = plugin.templater;
	if (!engine) return TEMPLATER_NOT_READY;
	if (typeof engine.read_and_parse_template !== 'function' || typeof engine.start_templater_task !== 'function' || typeof engine.end_templater_task !== 'function') {
		return TEMPLATER_CANNOT;
	}
	return null;
}

function requiredEngine(app: App): TemplaterEngine {
	if (!templaterEnabled(app)) throw new Error(TEMPLATER_DISABLED);
	const plugin = templaterPlugin(app);
	if (!plugin?.templater) throw new Error(TEMPLATER_NOT_READY);
	return plugin.templater;
}

function templaterPlugin(app: App): TemplaterPlugin | null {
	if (!templaterEnabled(app)) return null;
	return pluginHost(app).plugins?.[TEMPLATER_PLUGIN_ID] ?? null;
}

function pluginHost(app: App): PluginHost {
	const host = app as unknown as { plugins?: PluginHost };
	return host.plugins ?? {};
}

function protectedFile(app: App, file: TFile, chatPath: string): string | null {
	if (samePath(file.path, chatPath) || isDecafChatFile(app, file)) return 'That file is a Decaf chat. Leave the chat note unchanged.';
	if (isDecafRootFile(app, file)) return 'That file is a Decaf root. Leave the root note unchanged.';
	return null;
}

function samePath(left: string, right: string): boolean {
	return normalizePath(left) === normalizePath(right);
}

function failure(error: unknown, fallback: string): Error {
	if (error instanceof Error && error.message) return new Error(error.message);
	return new Error(fallback);
}

function caught(error: unknown, fallback: string): string {
	return failure(error, fallback).message;
}
