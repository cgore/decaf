// Runs one tool call against the vault or one extra root.
// A proposed edit is recorded for the chat to preview. It is not written here.

import { execFile } from 'child_process';
import { lstat, readFile, readdir, realpath } from 'fs/promises';
import path from 'path';
import { getAllTags, MarkdownView, TFile, TFolder, WorkspaceLeaf, normalizePath, parseYaml, type App } from 'obsidian';
import { formatBaseFile } from './base';
import { defaultImagePath, imageSavePath, type ImageAccount } from './image-gen';
import { requestGeneratedImage } from './image-net';
import { bytesToBase64, imageMime, imageRefusal, type ToolOutput } from './image-view';
import { formatBookmarks, hasBookmark, type BookmarkRecord } from './bookmarks';
import { formatCanvas } from './canvas';
import { isDecafChatFile, isDecafProjectFile, isDecafRootFile, leaveNoteReason, projectStayReason } from './chat-files';
import { diagnosticFile, formatDiagnostics, parseDiagnostics, sameCodePath } from './code-diagnostics';
import { CODE_PROJECT_FILES, commandText, formatArgv, formatCodeProject, formatTestResult, nodeBinPath, npxPackage, readCodeProject, testCommand, type CodeFormat } from './code-project';
import { corePlugin } from './core-plugin';
import { dailyNotePath } from './daily';
import { formatStamp } from './date-format';
import { EMPTY_SETTINGS, type DecafSettings } from './connections';
import { CONTEXT_LIMIT } from './context';
import { gitignoreMatcher } from './ignore';
import { MACHINE_KEY, machineName } from './machine';
import { contextBudgetLabel } from './models';
import { movedHeadingLink, movedMarkdownUrl, movedWikiTarget, rewriteHeadingLinks, rewriteMovedHeading, type LinkStyle } from './heading';
import { placeInRoot } from './file-write';
import { appendNoteText, baseCreatePath, cleanNotePath, configFolderName, CONFIG_PATH_ERROR, formatHeadings, formatRead, headingTitle, incomingLinkCount, insertAtLine, lineExcerpt, moveHeadingSection, movePath, normalizeNewlines, noteCreatePath, pathInConfigDir, pdfSavePath, planHunks, readHunkList, replaceHeading, settleHunks, resolveInside, soleIndex, tabPlace, type EditHunk, type FileWrite, type NoteProposal, type TagRenameFile } from './note-text';
import { planRootWrite, previewFileText, relativeFileProblem } from './root-note';
import { runExcalidrawTool } from './excalidraw-host';
import { runTemplaterTool } from './templater-host';
import { gitGrepHit, gitGrepUnknownOption, gitSearchTextMode } from './git-args';
import { isGitTool } from './git-catalog';
import { isServiceTool } from './service-catalog';
import { runServiceTool } from './service-tools';
import { gitSetupForRoot, loadGitRoots, runGitTool, type GitRootRecord } from './git-tools';
import { isPluginTool, runPluginTool } from './plugin-host';
import { formatPlugins, pluginLabel, type PluginName } from './plugins';
import { propertyEdits, renameNoteProperty, replaceNotePropertyValue, setNoteProperties } from './property';
import { openVaultFile } from './apply-edit';
import { liveNoteText } from './live-note';
import { extraRootsForChat } from './root-records';
import { planProjectCreate, projectFolderForChat, projectMarkdownsForChat } from './project-files';
import { alreadyMarkedReason, setChatProject } from './project-note';
import { argFlag, argString, argStrings, choiceQuestion, isExcalidrawTool, isTemplaterTool, parseArgs, type UserQuestion } from './tools';
import { readSkillText } from './skill-vault';
import { formatTasks, setTaskLine, taskRows, uniqueLineEdit, type TaskMark } from './tasks';
import { headingForNote, vaultBasePath } from './turn-context';
import { canonicalTag, changeNoteTags, describeTagEdit, formatNoteTags, formatTagList, formatTaggedNotes, mergeTagCounts, noteMatches, noteUsesRename, planTagEdit, renameNoteTagsMany, spareNotePath, tagAliasNames, tagKey, tagPageBody, tagPagePath, tagRenameMerges, tagRenameSteps, TAG_PAGE_LIMIT, type NoteTag, type TaggedNote, type TagQuery } from './tags';
import { findNamedNotes, formatFileList, formatFolderLinks, formatGrep, formatHeadingLinks, formatNoteMetadata, formatOpenNotes, formatOrphans, formatPropertyNames, formatPropertyNotes, formatPropertyValues, formatRecent, formatTree, formatUnresolved, frontmatterRows, grepLimit, grepLines, linkHeading, linkPath, listFolder, noteInFolder, orphanPaths, pathInFolder, vaultFolder, wordCount, type DatedPath, type GrepHit, type HeadingLink, type ListedFile, type MissingLink, type NamedNote, type OpenNote, type PropertyMatch, type PropertyNote, type TreeEntry } from './vault-query';
import { readPdfBytes, searchPdfBytes } from './pdf-read';
import { PDF_SEARCH_FILES, PDF_SEARCH_PAGES, parsePdfPage, pdfSearchNote } from './pdf-text';
import { runArgv, runProcess } from './command-run';
import { commandMatches, dangerousCommandReason, decideCommand, decideDomain, decidePath, normalizePermissionPath, type PermissionPrompt, type PermissionRule, type PermissionVerdict } from './permissions';
import { ProposalGate, queuedPreviewLead } from './proposal-gate';
import { publicUrl } from './web';
import { runWebFetch, runWebSearch } from './web-net';

const SEARCH_LIMIT = 20;
const TAG_RENAME_LIMIT = 200;
const PROPERTY_RENAME_LIMIT = 200;
const HEADING_RENAME_LIMIT = 200;
const WALK_LIMIT = 4000;
const FILE_LIMIT = 8_000_000;
const BINARY_EXT = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp', 'pdf', 'mp3', 'mp4', 'mov', 'avi', 'zip', 'gz', '7z', 'exe', 'dll', 'woff', 'woff2', 'ico', 'wasm', 'bin', 'ttf', 'eot']);

interface ToolRoot {
	id: string;
	path: string | null;
	problem: string | null;
}

export function createVaultTools(options: {
	app: App;
	chatPath: string;
	chatMarkdown: string;
	pluginVersion: string;
	leaf: WorkspaceLeaf;
	onProposal: (proposal: NoteProposal) => number;
	rules: () => readonly PermissionRule[];
	ask: (prompt: PermissionPrompt) => Promise<PermissionVerdict>;
	whenStopped?: () => Promise<void>;
	isStopped?: () => boolean;
	gitSettings?: () => DecafSettings;
	saveSettings?: () => Promise<void>;
	imageAccount?: ImageAccount;
	askUser?: (question: UserQuestion) => Promise<string>;
	neighborPath?: () => string | null;
}): (name: string, rawArgs: string) => Promise<ToolOutput> {
	const proposals = new ProposalGate();
	const rules = () => options.rules();
	return async (name, rawArgs) => {
		const roots = await toolRoots(options.app, options.chatMarkdown, options.chatPath);
		const parsed = parseArgs(rawArgs);
		if (!parsed.ok) return parsed.error;
		const named = argString(parsed.value, 'path');
		const rootFileWrite = name === 'write_file' || name === 'write_code' || name === 'code_diagnose' || name === 'code_format';
		if (named && name !== 'read_note' && !isGitTool(name) && !rootFileWrite && !listingVaultRoot(name, named, options.app.vault.configDir)) {
			const blocked = deniedNamedPath(options.app, rules(), named);
			if (blocked) return blocked;
		}
		if (name === 'read_note') return readNote(options.app, options.chatPath, options.chatMarkdown, options.gitSettings?.() ?? EMPTY_SETTINGS, roots, parsed.value, rules(), options.ask);
		if (name === 'write_file' || name === 'write_code') {
			return proposals.run(() => writeRootFile(name, options.app, options.chatPath, options.chatMarkdown, options.gitSettings?.() ?? EMPTY_SETTINGS, parsed.value, rules(), options.onProposal));
		}
		if (name === 'code_project') {
			return codeProjectTool(options.app, options.chatPath, options.chatMarkdown, options.gitSettings?.() ?? EMPTY_SETTINGS, parsed.value, rules());
		}
		if (name === 'code_diagnose') {
			return codeDiagnoseTool(options.app, options.chatPath, options.chatMarkdown, options.gitSettings?.() ?? EMPTY_SETTINGS, parsed.value, rules(), options.whenStopped, options.isStopped);
		}
		if (name === 'code_format') {
			return proposals.run(() => codeFormatTool(options.app, options.chatPath, options.chatMarkdown, options.gitSettings?.() ?? EMPTY_SETTINGS, parsed.value, rules(), options.onProposal, options.whenStopped, options.isStopped));
		}
		if (name === 'code_test') {
			return codeTestTool(options.app, options.chatPath, options.chatMarkdown, options.gitSettings?.() ?? EMPTY_SETTINGS, parsed.value, rules(), options.ask, options.whenStopped, options.isStopped);
		}
		if (name === 'read_skill') return readSkillText(options.app, options.pluginVersion, argString(parsed.value, 'name') ?? '');
		if (name === 'search') return searchOne(options.app, options.chatMarkdown, options.gitSettings?.() ?? EMPTY_SETTINGS, options.chatPath, parsed.value, rules(), options.onProposal, proposals);
		if (name === 'grep_search') return grepVault(options.app, parsed.value, rules());
		if (name === 'links') return listLinks(options.app, options.chatPath, parsed.value);
		if (name === 'unresolved_links') return unresolvedLinks(options.app);
		if (name === 'heading_links') return headingLinks(options.app, options.chatPath, parsed.value);
		if (name === 'recent_notes') return recentNotes(options.app);
		if (name === 'get_open_notes') return openNoteTabs(options.app, rules());
		if (name === 'bookmarks') return listBookmarks(options.app);
		if (name === 'read_canvas') return readCanvas(options.app, options.chatPath, parsed.value);
		if (name === 'read_base') return readBase(options.app, options.chatPath, parsed.value);
		if (name === 'create_base') {
			const result = await proposals.run(() => proposeBase(options.app, parsed.value, options.onProposal));
			return result.text;
		}
		if (name === 'edit_base') {
			const result = await proposals.run(() => editBase(options.app, options.chatPath, parsed.value, options.onProposal));
			return result.text;
		}
		if (name === 'note_headings') return noteHeadings(options.app, options.chatPath, parsed.value);
		if (name === 'get_note_metadata') return noteMetadata(options.app, options.chatPath, parsed.value);
		if (name === 'note_tasks') return noteTasks(options.app, options.chatPath, parsed.value);
		if (name === 'folder_links') return folderLinks(options.app, parsed.value);
		if (name === 'orphan_notes') return orphanNotes(options.app);
		if (name === 'folder_tree') return folderTree(options.app, parsed.value);
		if (name === 'list_files') return listFiles(options.app, parsed.value, rules());
		if (name === 'rename_heading') {
			const result = await proposals.run(() => renameHeading(options.app, options.chatPath, parsed.value, options.onProposal));
			return result.text;
		}
		if (name === 'move_heading') {
			const result = await proposals.run(() => moveHeading(options.app, options.chatPath, parsed.value, options.onProposal));
			return result.text;
		}
		if (name === 'reveal_file') return revealFile(options.app, options.chatPath, parsed.value, options.leaf);
		if (name === 'enabled_plugins') return enabledPlugins(options.app);
		if (isPluginTool(name)) {
			return runPluginTool(name, options.app, parsed.value, options.onProposal, (url) => gateDomain(url, rules(), options.ask), proposals);
		}
		if (name === 'set_task') {
			const result = await proposals.run(() => setTask(options.app, options.chatPath, parsed.value, options.onProposal));
			return result.text;
		}
		if (name === 'set_bookmark') {
			const result = await proposals.run(() => setBookmark(options.app, options.chatPath, parsed.value, options.onProposal));
			return result.text;
		}
		if (name === 'backlinks') return listBacklinks(options.app, options.chatPath, parsed.value);
		if (name === 'web_search') return runWebSearch(argString(parsed.value, 'query'));
		if (name === 'web_fetch') {
			const url = argString(parsed.value, 'url');
			const gate = await gateDomain(url, rules(), options.ask);
			if (gate) return gate;
			return runWebFetch(url);
		}
		if (name === 'run_command') return runCommandTool(options.app, roots, parsed.value, rules(), options.ask, options.whenStopped, options.isStopped);
		if (isServiceTool(name)) {
			const settings = options.gitSettings?.() ?? EMPTY_SETTINGS;
			return runServiceTool(name, parsed.value, {
				settings,
				save: options.saveSettings ?? (async () => undefined),
				onProposal: options.onProposal,
				proposals,
			});
		}
		if (isGitTool(name)) {
			return runGitTool({
				name,
				args: parsed.value,
				app: options.app,
				markdown: options.chatMarkdown,
				settings: options.gitSettings?.() ?? EMPTY_SETTINGS,
				rules: rules(),
				ask: options.ask,
				onProposal: options.onProposal,
				proposals,
				whenStopped: options.whenStopped,
				isStopped: options.isStopped,
				sourcePath: options.chatPath,
			});
		}
		if (name === 'save_pdf') {
			const gate = await gateDomain(argString(parsed.value, 'url'), rules(), options.ask);
			if (gate) return gate;
			const result = await proposals.run(() => proposePdf(options.app, parsed.value, options.onProposal));
			return result.text;
		}
		if (name === 'propose_edit') {
			const result = await proposals.run(() => proposeEdit(options.app, options.chatPath, parsed.value, options.onProposal));
			return result.text;
		}
		if (name === 'set_property') {
			const result = await proposals.run(() => setProperty(options.app, options.chatPath, parsed.value, options.onProposal));
			return result.text;
		}
		if (name === 'rename_property') {
			const result = await proposals.run(() => renameProperty(options.app, options.chatPath, parsed.value, options.onProposal, rules()));
			return result.text;
		}
		if (name === 'replace_property_value') {
			const result = await proposals.run(() => replacePropertyValue(options.app, options.chatPath, parsed.value, options.onProposal, rules()));
			return result.text;
		}
		if (name === 'append_note') {
			const result = await proposals.run(() => appendNote(options.app, options.chatPath, parsed.value, options.onProposal));
			return result.text;
		}
		if (name === 'insert_text') {
			const result = await proposals.run(() => insertText(options.app, options.chatPath, parsed.value, options.onProposal));
			return result.text;
		}
		if (name === 'move_note') {
			const result = await proposals.run(() => moveNote(options.app, options.chatPath, parsed.value, options.onProposal, rules()));
			return result.text;
		}
		if (name === 'delete_note') {
			const result = await proposals.run(() => deleteNote(options.app, options.chatPath, parsed.value, options.onProposal, rules()));
			return result.text;
		}
		if (name === 'view_image') return viewImage(options.app, options.chatPath, parsed.value, rules());
		if (name === 'ask_user') return askUserQuestion(parsed.value, options.askUser, options.isStopped);
		if (name === 'ask_user_choice') return askUserChoice(parsed.value, options.askUser, options.isStopped);
		if (name === 'generate_image') {
			return generateImage(options.app, options.chatPath, parsed.value, options.onProposal, rules(), options.imageAccount, options.isStopped);
		}
		if (name === 'create_note') {
			const result = await proposals.run(() => proposeCreate(options.app, options.chatPath, parsed.value, options.onProposal));
			return result.text;
		}
		if (name === 'create_project') {
			const result = await proposals.run(() => proposeProjectCreate(options.app, parsed.value, options.onProposal));
			return result.text;
		}
		if (name === 'adopt_project') {
			const result = await proposals.run(() => proposeProjectAdopt(options.app, options.chatPath, parsed.value, options.onProposal));
			return result.text;
		}
		if (name === 'set_chat_project') {
			const result = await proposals.run(() => proposeChatProject(options.app, options.chatPath, parsed.value, options.onProposal));
			return result.text;
		}
		if (name === 'list_tags') return listTags(options.app, parsed.value);
		if (name === 'notes_with_tag') return notesWithTag(options.app, parsed.value);
		if (name === 'note_tags') return noteTags(options.app, options.chatPath, parsed.value);
		if (name === 'rename_tag') {
			const result = await proposals.run(() => renameTag(options.app, options.chatPath, parsed.value, options.onProposal, rules()));
			return result.text;
		}
		if (name === 'set_tags') {
			const result = await proposals.run(() => setTags(options.app, options.chatPath, parsed.value, options.onProposal, rules()));
			return result.text;
		}
		if (name === 'tag_page') {
			const result = await proposals.run(() => tagPage(options.app, parsed.value, options.onProposal, rules()));
			return result.text;
		}
		if (name === 'find_notes') return findNotes(options.app, parsed.value);
		if (name === 'list_properties') return listProperties(options.app, parsed.value);
		if (name === 'notes_with_property') return notesWithProperty(options.app, parsed.value);
		if (name === 'daily_note') return dailyNote(options.app);
		if (name === 'create_daily_note') {
			const result = await proposals.run(() => createDailyNote(options.app, options.chatPath, options.onProposal));
			return result.text;
		}
		if (name === 'open_tab') return openTab(options.app, options.chatPath, options.leaf, parsed.value);
		if (isExcalidrawTool(name)) {
			const destination = argString(parsed.value, 'to');
			if (destination) {
				const blocked = deniedNamedPath(options.app, rules(), destination);
				if (blocked) return blocked;
			}
			return runExcalidrawTool(
				name,
				options.app,
				options.chatPath,
				parsed.value,
				options.onProposal,
				proposals,
				(raw) => deniedNamedPath(options.app, rules(), raw),
			);
		}
		if (isTemplaterTool(name)) {
			const template = argString(parsed.value, 'template');
			if (template) {
				const blocked = deniedNamedPath(options.app, rules(), template);
				if (blocked) return blocked;
			}
			return runTemplaterTool(
				name,
				options.app,
				options.chatPath,
				parsed.value,
				options.neighborPath?.() ?? null,
				options.onProposal,
				proposals,
				(raw) => deniedNamedPath(options.app, rules(), raw),
			);
		}
		return `Unknown tool ${name}.`;
	};
}

async function readNote(
	app: App,
	chatPath: string,
	markdown: string,
	settings: DecafSettings,
	roots: ToolRoot[],
	args: Record<string, unknown>,
	rules: readonly PermissionRule[],
	ask: (prompt: PermissionPrompt) => Promise<PermissionVerdict>,
): Promise<string> {
	const notePath = argString(args, 'path');
	if (notePath === null || !notePath.trim()) return 'Pass a path to read.';
	const rootId = argString(args, 'root')?.trim() ?? '';
	const heading = argString(args, 'heading');
	const includeChildren = argFlag(args, 'include_children', true);
	const page = parsePdfPage(args.page);
	if (page === 'bad') return 'Pass a page number.';
	if (rootId && rootId !== 'vault') {
		const loaded = await loadGitRoots(app, markdown, settings, chatPath);
		if ('error' in loaded) return loaded.error;
		const record = loaded.roots.find((item) => item.id === rootId);
		if (!record) return `This chat has no root named "${rootId}".`;
		if (record.problem) return record.problem;
		if (!record.folder) return record.pathProblem ?? `The root "${rootId}" has no folder on this computer.`;
		return readRootFile([{ id: record.id, path: record.folder, problem: record.problem }], rootId, notePath, heading, page, rules, includeChildren);
	}
	const cleaned = cleanNotePath(notePath);
	if (cleaned && isAbsolutePath(cleaned) && !insideVault(app, cleaned)) {
		return readOutsideFile(cleaned, allowedRootPaths(app, roots), heading, page, rules, ask, includeChildren);
	}
	const located = locateVaultFile(app, chatPath, notePath);
	if ('error' in located) return located.error;
	const file = located.file;
	const blocked = deniedAbsolute(rules, vaultFileAbsolute(app, file.path), vaultRoots(app));
	if (blocked) return blocked;
	if (file.stat.size > FILE_LIMIT) return `${file.path} is too large to read whole.`;
	if (file.extension.toLowerCase() === 'pdf') {
		const bytes = new Uint8Array(await app.vault.readBinary(file));
		return readPdfBytes(bytes, heading, page);
	}
	if (BINARY_EXT.has(file.extension.toLowerCase())) return `Decaf reads text. ${file.path} is a ${file.extension} file.`;
	const text = await noteText(app, file);
	let hinted = false;
	let section = heading?.trim() ? heading : null;
	if (!section && text.length > CONTEXT_LIMIT) {
		section = await headingForNote(app, file.path);
		hinted = section !== null;
	}
	return formatRead(text, section, hinted, CONTEXT_LIMIT, includeChildren);
}

async function readRootFile(roots: ToolRoot[], rootId: string, notePath: string, heading: string | null, page: number | null, rules: readonly PermissionRule[], includeChildren = true): Promise<string> {
	const root = roots.find((item) => item.id === rootId);
	if (!root) return `This chat has no root named "${rootId}".`;
	if (root.problem) return root.problem;
	if (!root.path) return `The root "${rootId}" has no folder on this computer.`;
	const target = resolveInside(root.path, cleanNotePath(notePath));
	if (!target) return 'That path is outside the root.';
	let realRoot: string;
	let realTarget: string;
	try {
		realRoot = await realpath(root.path);
		realTarget = await realpath(target);
	} catch {
		return 'That file is missing.';
	}
	if (path.resolve(realTarget) !== path.resolve(realRoot) && !resolveInside(realRoot, realTarget)) return 'That path is outside the root.';
	const blocked = deniedAbsolute(rules, realTarget, [realRoot]);
	if (blocked) return blocked;
	const info = await lstat(realTarget).catch(() => null);
	if (!info) return 'That file is missing.';
	if (info.isDirectory()) return 'That path is a folder.';
	if (!info.isFile()) return 'That path is not a file.';
	if (info.size > FILE_LIMIT) return 'That file is too large to read whole.';
	const extension = path.extname(realTarget).slice(1).toLowerCase();
	if (extension === 'pdf') return readPdfBytes(await fileBytes(realTarget), heading, page);
	if (BINARY_EXT.has(extension)) return `Decaf reads text. That file is a ${extension} file.`;
	const bytes = await readFile(realTarget);
	if (bytes.includes(0)) return 'That file is not text.';
	const text = normalizeNewlines(bytes.toString('utf8'));
	return formatRead(text, heading?.trim() ? heading : null, false, CONTEXT_LIMIT, includeChildren);
}

async function grepVault(app: App, args: Record<string, unknown>, rules: readonly PermissionRule[]): Promise<string> {
	const pattern = argString(args, 'pattern')?.trim() ?? '';
	if (!pattern) return 'Pass text to search for.';
	const limit = grepLimit(args.max_results);
	let prefix = '';
	const folder = argString(args, 'folder')?.trim() ?? '';
	if (folder) {
		const parsed = vaultFolder(folder, app.vault.configDir);
		if ('error' in parsed) return parsed.error;
		if (!(app.vault.getAbstractFileByPath(parsed.folder) instanceof TFolder)) return 'That path is not a folder.';
		prefix = parsed.folder;
	}
	const vault = vaultBasePath(app);
	if (vault && deniedAbsolute(rules, prefix ? path.resolve(vault, prefix) : vault, [vault])) return 'Decaf denied that path.';
	const hits: GrepHit[] = [];
	let more = false;
	for (const file of app.vault.getMarkdownFiles()) {
		if (hits.length >= limit) {
			more = true;
			break;
		}
		if (inVaultConfig(app, file.path)) continue;
		if (prefix && !pathInFolder(file.path, prefix)) continue;
		if (vault && deniedAbsolute(rules, path.resolve(vault, file.path), [vault])) continue;
		let text: string;
		try {
			text = await app.vault.cachedRead(file);
		} catch {
			continue;
		}
		const found = grepLines(file.path, text, pattern, limit - hits.length);
		hits.push(...found.hits);
		if (found.more) {
			more = true;
			break;
		}
	}
	return formatGrep(prefix || 'the vault', pattern, hits, more);
}

async function searchOne(app: App, markdown: string, settings: DecafSettings, sourcePath: string, args: Record<string, unknown>, rules: readonly PermissionRule[], onProposal: (proposal: NoteProposal) => number, proposals: ProposalGate): Promise<string> {
	const query = argString(args, 'query')?.trim() ?? '';
	if (!query) return 'Pass text to search for.';
	const rootId = argString(args, 'root')?.trim() ?? '';
	const folder = argString(args, 'folder')?.trim() ?? '';
	if (folder && rootId && rootId !== 'vault') return 'A folder search looks through the vault. Omit root.';
	if (!rootId || rootId === 'vault') return searchVault(app, query, folder, rules);
	const loaded = await loadGitRoots(app, markdown, settings, sourcePath);
	if ('error' in loaded) return loaded.error;
	const record = loaded.roots.find((item) => item.id === rootId);
	if (!record) return `This chat has no root named "${rootId}".`;
	if (record.problem) return record.problem;
	if (!record.folder) return record.pathProblem ?? `The root "${rootId}" has no folder on this computer.`;
	if (deniedAbsolute(rules, record.folder, [record.folder])) return 'Decaf denied that path.';
	return searchFolder(app, record, query, rules, onProposal, proposals);
}

async function searchVault(app: App, query: string, folder: string, rules: readonly PermissionRule[]): Promise<string> {
	let prefix = '';
	if (folder) {
		const parsed = vaultFolder(folder, app.vault.configDir);
		if ('error' in parsed) return parsed.error;
		const found = app.vault.getAbstractFileByPath(parsed.folder);
		if (!(found instanceof TFolder)) return 'That path is not a folder.';
		prefix = parsed.folder;
	}
	const vault = vaultBasePath(app);
	if (vault && deniedAbsolute(rules, prefix ? path.resolve(vault, prefix) : vault, [vault])) return 'Decaf denied that path.';
	const needle = query.toLowerCase();
	const hits: string[] = [];
	let more = false;
	for (const file of app.vault.getMarkdownFiles()) {
		if (inVaultConfig(app, file.path)) continue;
		if (prefix && !pathInFolder(file.path, prefix)) continue;
		let text: string;
		try {
			text = await app.vault.cachedRead(file);
		} catch {
			continue;
		}
		const index = text.toLowerCase().indexOf(needle);
		if (index < 0) continue;
		if (hits.length >= SEARCH_LIMIT) {
			more = true;
			break;
		}
		const excerpt = lineExcerpt(text, index);
		hits.push(`${file.path}:${excerpt.line}: ${excerpt.text}`);
	}
	let partial = false;
	if (hits.length < SEARCH_LIMIT) {
		const pdfs = await searchVaultPdfs(app, query, prefix, SEARCH_LIMIT - hits.length);
		hits.push(...pdfs.hits);
		if (pdfs.more) more = true;
		partial = pdfs.partial;
	}
	const visible = vault ? hits.filter((hit) => !deniedAbsolute(rules, path.resolve(vault, hitPath(hit)), [vault])) : hits;
	return searchReport(prefix || 'the vault', query, visible, more, pdfSearchNote(partial));
}

async function searchFolder(app: App, record: GitRootRecord, query: string, rules: readonly PermissionRule[], onProposal: (proposal: NoteProposal) => number, proposals: ProposalGate): Promise<string> {
	const root = record.folder ?? '';
	const configName = record.type === 'vault' ? configFolderName(app.vault.configDir) : '';
	const mode = gitSearchTextMode(record);
	let warning = '';
	let walked: { hits: string[]; more: boolean };
	if (mode === 'walk') walked = await walkSearch(root, query, configName);
	else if (mode === 'git') {
		const setup = await gitSetupForRoot(record);
		if (setup) {
			warning = await proposals.run(() => {
				const behind = onProposal(setup.proposal);
				return `${queuedPreviewLead(behind)}${setup.text}`;
			});
			walked = { hits: [], more: false };
		} else {
			walked = await gitGrep(root, query) ?? { hits: [], more: false };
		}
	} else {
		walked = await gitGrep(root, query) ?? await walkSearch(root, query, configName);
	}
	const hits = walked.hits.slice(0, SEARCH_LIMIT);
	let more = walked.more || walked.hits.length > SEARCH_LIMIT;
	let partial = false;
	if (hits.length < SEARCH_LIMIT) {
		const pdfs = await searchPdfsOnDisk(root, query, SEARCH_LIMIT - hits.length, configName);
		hits.push(...pdfs.hits);
		if (pdfs.more) more = true;
		partial = pdfs.partial;
	}
	const visible = hits.filter((hit) => !deniedAbsolute(rules, path.resolve(root, hitPath(hit)), [root]));
	const note = pdfSearchNote(partial);
	if (!warning) return searchReport(record.id, query, visible, more, note);
	if (visible.length === 0 && !note) return warning;
	return `${warning}\n${searchReport(record.id, query, visible, more, note)}`;
}

function searchReport(label: string, query: string, hits: string[], more: boolean, note = ''): string {
	if (hits.length === 0 && !note) return `No matches for "${query}" in ${label}.`;
	if (hits.length === 0) return `No matches for "${query}" in ${label}.\n${note}`;
	const lines = [`Search ${label} for "${query}":`, ...hits.map((hit) => `- ${hit}`)];
	if (note) lines.push(note);
	if (more) lines.push(hits.length >= SEARCH_LIMIT ? 'Showing 20 matches.' : 'The search stopped early.');
	return lines.join('\n');
}

async function searchVaultPdfs(app: App, query: string, folder: string, room: number): Promise<{ hits: string[]; more: boolean; partial: boolean }> {
	const hits: string[] = [];
	if (room <= 0) return { hits, more: false, partial: false };
	let opened = 0;
	let more = false;
	let partial = false;
	for (const file of app.vault.getFiles()) {
		if (file.extension.toLowerCase() !== 'pdf') continue;
		if (inVaultConfig(app, file.path)) continue;
		if (folder && !pathInFolder(file.path, folder)) continue;
		if (file.stat.size > FILE_LIMIT) continue;
		if (opened >= PDF_SEARCH_FILES || hits.length >= room) {
			more = true;
			break;
		}
		opened += 1;
		let found: { hit: { page: number; excerpt: string } | null; partial: boolean } | null;
		try {
			found = await searchPdfBytes(new Uint8Array(await app.vault.readBinary(file)), query, PDF_SEARCH_PAGES);
		} catch {
			found = null;
		}
		if (!found) continue;
		if (found.partial) partial = true;
		if (!found.hit) continue;
		hits.push(`${file.path}:${found.hit.page}: ${found.hit.excerpt}`);
	}
	return { hits, more, partial };
}

async function searchPdfsOnDisk(root: string, query: string, room: number, configName = ''): Promise<{ hits: string[]; more: boolean; partial: boolean }> {
	if (room <= 0) return { hits: [], more: false, partial: false };
	const ignoreText = await readFile(path.join(root, '.gitignore'), 'utf8').catch(() => '');
	const ignore = gitignoreMatcher(ignoreText);
	let realRoot: string;
	try {
		realRoot = await realpath(root);
	} catch {
		return { hits: [], more: false, partial: false };
	}
	const hits: string[] = [];
	const pending = [root];
	const seen = new Set<string>([path.resolve(realRoot)]);
	let opened = 0;
	let more = false;
	let partial = false;
	while (pending.length > 0 && hits.length < room && opened < PDF_SEARCH_FILES) {
		const dir = pending.pop();
		if (!dir) break;
		let entries;
		try {
			entries = await readdir(dir, { withFileTypes: true });
		} catch {
			continue;
		}
		for (const entry of entries) {
			if (hits.length >= room || opened >= PDF_SEARCH_FILES) {
				more = true;
				break;
			}
			if (entry.name === '.git' || entry.name === 'node_modules' || (configName !== '' && entry.name === configName)) continue;
			const abs = path.join(dir, entry.name);
			const rel = path.relative(root, abs).split(path.sep).join('/');
			let real: string;
			try {
				real = await realpath(abs);
			} catch {
				continue;
			}
			const resolved = path.resolve(real);
			if (resolved !== path.resolve(realRoot) && !resolveInside(realRoot, real)) continue;
			if (seen.has(resolved)) continue;
			const info = await lstat(real).catch(() => null);
			if (!info) continue;
			if (info.isDirectory()) {
				seen.add(resolved);
				if (ignore(rel, true)) continue;
				pending.push(abs);
				continue;
			}
			if (!info.isFile() || ignore(rel, false) || path.extname(entry.name).toLowerCase() !== '.pdf' || info.size > FILE_LIMIT) continue;
			opened += 1;
			const raw = await readFile(real).catch(() => null);
			if (!raw) continue;
			const found = await searchPdfBytes(copiedBytes(raw), query, PDF_SEARCH_PAGES);
			if (!found) continue;
			if (found.partial) partial = true;
			if (!found.hit) continue;
			hits.push(`${rel}:${found.hit.page}: ${found.hit.excerpt}`);
		}
	}
	return { hits, more, partial };
}

async function fileBytes(target: string): Promise<Uint8Array> {
	return copiedBytes(await readFile(target));
}

function copiedBytes(raw: Uint8Array): Uint8Array {
	const bytes = new Uint8Array(raw.byteLength);
	bytes.set(raw);
	return bytes;
}

async function gitGrep(root: string, query: string): Promise<{ hits: string[]; more: boolean } | null> {
	const first = await runGitGrep(root, query, true);
	const output = first === 'retry' ? await runGitGrep(root, query, false) : first;
	if (output === 'retry' || output === null) return null;
	const hits: string[] = [];
	let more = false;
	for (const line of output.text.split(/\r?\n/)) {
		if (!line.trim()) continue;
		const hit = gitGrepHit(line);
		if (!hit) continue;
		if (hits.length >= SEARCH_LIMIT) {
			more = true;
			break;
		}
		hits.push(hit);
	}
	return { hits, more };
}

function runGitGrep(root: string, query: string, untracked: boolean): Promise<{ text: string } | 'retry' | null> {
	const args = ['grep', '-n', '-I', '-F', '-i', '--full-name'];
	if (untracked) args.push('--untracked');
	args.push('-e', query);
	return new Promise((resolve) => {
		execFile('git', args, { cwd: root, encoding: 'utf8', timeout: 20000, maxBuffer: 1_000_000, windowsHide: true }, (error, stdout, stderr) => {
			if (!error) {
				resolve({ text: typeof stdout === 'string' ? stdout : '' });
				return;
			}
			const code = (error as { code?: unknown }).code;
			if (code === 'ENOENT') {
				resolve(null);
				return;
			}
			const errText = typeof stderr === 'string' ? stderr : '';
			if (untracked && gitGrepUnknownOption(errText)) {
				resolve('retry');
				return;
			}
			if (code === 1 || code === '1') {
				resolve({ text: typeof stdout === 'string' ? stdout : '' });
				return;
			}
			resolve(null);
		});
	});
}



async function walkSearch(root: string, query: string, configName = ''): Promise<{ hits: string[]; more: boolean }> {
	const ignoreText = await readFile(path.join(root, '.gitignore'), 'utf8').catch(() => '');
	const ignore = gitignoreMatcher(ignoreText);
	let realRoot: string;
	try {
		realRoot = await realpath(root);
	} catch {
		return { hits: [], more: false };
	}
	const needle = query.toLowerCase();
	const hits: string[] = [];
	const pending = [root];
	const seen = new Set<string>([path.resolve(realRoot)]);
	let scanned = 0;
	let more = false;
	while (pending.length > 0 && hits.length < SEARCH_LIMIT && scanned < WALK_LIMIT) {
		const dir = pending.pop();
		if (!dir) break;
		let entries;
		try {
			entries = await readdir(dir, { withFileTypes: true });
		} catch {
			continue;
		}
		for (const entry of entries) {
			if (hits.length >= SEARCH_LIMIT || scanned >= WALK_LIMIT) {
				more = true;
				break;
			}
			if (entry.name === '.git' || entry.name === 'node_modules' || (configName !== '' && entry.name === configName)) continue;
			const abs = path.join(dir, entry.name);
			const rel = path.relative(root, abs).split(path.sep).join('/');
			let real: string;
			try {
				real = await realpath(abs);
			} catch {
				continue;
			}
			const resolved = path.resolve(real);
			if (resolved !== path.resolve(realRoot) && !resolveInside(realRoot, real)) continue;
			if (seen.has(resolved)) continue;
			const info = await lstat(real).catch(() => null);
			if (!info) continue;
			if (info.isDirectory()) {
				seen.add(resolved);
				if (ignore(rel, true)) continue;
				pending.push(abs);
				continue;
			}
			if (!info.isFile() || ignore(rel, false)) continue;
			const extension = path.extname(entry.name).slice(1).toLowerCase();
			if (BINARY_EXT.has(extension) || info.size > 1_000_000) continue;
			scanned += 1;
			const bytes = await readFile(real).catch(() => null);
			if (!bytes || bytes.includes(0)) continue;
			const text = bytes.toString('utf8');
			const index = text.toLowerCase().indexOf(needle);
			if (index < 0) continue;
			const excerpt = lineExcerpt(text, index);
			hits.push(`${rel}:${excerpt.line}: ${excerpt.text}`);
		}
	}
	if (hits.length >= SEARCH_LIMIT || pending.length > 0) more = true;
	return { hits, more };
}

async function renameHeading(
	app: App,
	chatPath: string,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
): Promise<{ text: string; proposed: boolean }> {
	const from = headingTitle(argString(args, 'from') ?? '');
	const to = headingTitle(argString(args, 'to') ?? '');
	if ('error' in from) return { text: from.error, proposed: false };
	if ('error' in to) return { text: to.error, proposed: false };
	if (from.title === to.title) return { text: 'Those are the same heading.', proposed: false };
	const rawPath = argString(args, 'path');
	if (rawPath === null || !rawPath.trim()) return { text: 'Pass a path.', proposed: false };
	const located = locateVaultFile(app, chatPath, rawPath);
	if ('error' in located) return { text: located.error, proposed: false };
	const file = located.file;
	if (file.extension !== 'md') return { text: 'Decaf edits Markdown notes in the vault.', proposed: false };
	const blocked = leaveNoteReason(app, file, chatPath);
	if (blocked) return { text: blocked, proposed: false };
	const before = await noteText(app, file);
	const renamed = replaceHeading(before, from.title, to.title);
	if ('error' in renamed) return { text: renamed.error, proposed: false };
	const files: TagRenameFile[] = [{
		path: file.path,
		before,
		after: rewriteHeadingLinks(renamed.text, from.title, to.title, headingTarget(app, file.path, file.path)),
	}];
	for (const other of app.vault.getMarkdownFiles()) {
		if (other.path === file.path || leaveNoteReason(app, other, chatPath)) continue;
		if (inVaultConfig(app, other.path)) continue;
		if (!linksToHeading(app, other, file.path, from.title)) continue;
		const text = await noteText(app, other);
		const after = rewriteHeadingLinks(text, from.title, to.title, headingTarget(app, other.path, file.path));
		if (after === text) continue;
		files.push({ path: other.path, before: text, after });
		if (files.length > HEADING_RENAME_LIMIT) return { text: `That heading is linked from more than ${HEADING_RENAME_LIMIT} notes. Narrow the rename.`, proposed: false };
	}
	const behind = onProposal({ kind: 'heading-rename', path: file.path, from: from.title, to: to.title, files });
	const lead = queuedPreviewLead(behind);
	const count = files.length === 1 ? '1 note changes' : `${files.length} notes change`;
	return {
		text: `${lead}A preview is waiting to rename "${from.title}" to "${to.title}" in ${file.path}. ${count}. The notes are not changed yet.`,
		proposed: true,
	};
}

function enabledPlugins(app: App): string {
	return formatPlugins(communityPlugins(app), corePlugins(app));
}

function communityPlugins(app: App): PluginName[] {
	const host = app as App & {
		plugins?: { enabledPlugins?: Set<string>; manifests?: Record<string, { name?: string }> };
	};
	const enabled = host.plugins?.enabledPlugins;
	if (!enabled) return [];
	const manifests = host.plugins?.manifests ?? {};
	const rows: PluginName[] = [];
	for (const id of enabled) {
		if (typeof id !== 'string') continue;
		rows.push(pluginLabel(id, manifests[id]?.name));
	}
	return rows;
}

function corePlugins(app: App): PluginName[] {
	const host = app as App & {
		internalPlugins?: {
			plugins?: Record<string, { enabled?: boolean; manifest?: { name?: string }; instance?: { manifest?: { name?: string } } }>;
		};
	};
	const plugins = host.internalPlugins?.plugins ?? {};
	const rows: PluginName[] = [];
	for (const [id, plugin] of Object.entries(plugins)) {
		if (plugin?.enabled !== true) continue;
		rows.push(pluginLabel(id, plugin.manifest?.name || plugin.instance?.manifest?.name));
	}
	return rows;
}

async function revealFile(app: App, chatPath: string, args: Record<string, unknown>, leaf: WorkspaceLeaf): Promise<string> {
	const rawPath = argString(args, 'path');
	if (rawPath === null || !rawPath.trim()) return 'Pass a path.';
	const located = locateVaultFile(app, chatPath, rawPath);
	if ('error' in located) return located.error;
	const explorers = app.workspace.getLeavesOfType('file-explorer');
	const explorer = explorers[0];
	if (!explorer) return 'The file explorer is not open.';
	const view = explorer.view as { revealInFolder?: (target: TFile) => Promise<void> | void };
	if (typeof view.revealInFolder !== 'function') return 'The file explorer cannot show that file.';
	await view.revealInFolder(located.file);
	app.workspace.setActiveLeaf(leaf, { focus: true });
	return `Showed ${located.file.path} in the file explorer. The file is unchanged.`;
}

async function moveHeading(
	app: App,
	chatPath: string,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
): Promise<{ text: string; proposed: boolean }> {
	const heading = headingTitle(argString(args, 'heading') ?? '');
	if ('error' in heading) return { text: heading.error, proposed: false };
	const rawPath = argString(args, 'path');
	const rawDest = argString(args, 'to');
	if (rawPath === null || !rawPath.trim()) return { text: 'Pass a path.', proposed: false };
	if (rawDest === null || !rawDest.trim()) return { text: 'Pass the new note path.', proposed: false };
	const located = locateVaultFile(app, chatPath, rawPath);
	if ('error' in located) return { text: located.error, proposed: false };
	const file = located.file;
	if (file.extension !== 'md') return { text: 'Decaf edits Markdown notes in the vault.', proposed: false };
	const blocked = leaveNoteReason(app, file, chatPath);
	if (blocked) return { text: blocked, proposed: false };
	const destination = noteCreatePath(rawDest, app.vault.configDir);
	if ('error' in destination) return { text: destination.error, proposed: false };
	if (destination.path === file.path) return { text: 'Pass a different note.', proposed: false };
	if (app.vault.getAbstractFileByPath(destination.path)) return { text: 'That note already exists.', proposed: false };
	const before = await noteText(app, file);
	const style = linkStyle(app);
	const link = movedHeadingLink(file.path, destination.path, heading.title, style);
	const moved = moveHeadingSection(before, heading.title, link);
	if ('error' in moved) return { text: moved.error, proposed: false };
	const wikiTarget = movedWikiTarget(destination.path, heading.title);
	const sectionPoints = (name: string) => name !== '' && headingTarget(app, file.path, file.path)(name);
	const section = rewriteMovedHeading(moved.section, heading.title, sectionPoints, wikiTarget, movedMarkdownUrl(destination.path, destination.path, heading.title));
	const sourceAfter = rewriteMovedHeading(moved.text, heading.title, headingTarget(app, file.path, file.path), wikiTarget, movedMarkdownUrl(file.path, destination.path, heading.title));
	const files: TagRenameFile[] = [{ path: file.path, before, after: sourceAfter }];
	for (const other of app.vault.getMarkdownFiles()) {
		if (other.path === file.path || leaveNoteReason(app, other, chatPath)) continue;
		if (inVaultConfig(app, other.path)) continue;
		if (!linksToHeading(app, other, file.path, heading.title)) continue;
		const text = await noteText(app, other);
		const after = rewriteMovedHeading(text, heading.title, headingTarget(app, other.path, file.path), wikiTarget, movedMarkdownUrl(other.path, destination.path, heading.title));
		if (after === text) continue;
		files.push({ path: other.path, before: text, after });
		if (files.length > HEADING_RENAME_LIMIT) return { text: `That heading is linked from more than ${HEADING_RENAME_LIMIT} notes. Narrow the move.`, proposed: false };
	}
	const behind = onProposal({ kind: 'heading-move', path: file.path, heading: heading.title, destination: destination.path, section, files });
	const lead = queuedPreviewLead(behind);
	const count = files.length === 1 ? '1 note changes' : `${files.length} notes change`;
	return {
		text: `${lead}A preview is waiting to move "${heading.title}" from ${file.path} to ${destination.path}. ${count}. The notes are not changed yet.`,
		proposed: true,
	};
}

function linkStyle(app: App): LinkStyle {
	const vault = app.vault as { getConfig?: (key: string) => unknown };
	const format = vault.getConfig?.('newLinkFormat');
	return {
		markdown: vault.getConfig?.('useMarkdownLinks') === true,
		format: format === 'relative' || format === 'absolute' ? format : 'shortest',
	};
}

function headingTarget(app: App, sourcePath: string, targetPath: string): (link: string) => boolean {
	return (name) => {
		if (!name) return sourcePath === targetPath;
		return app.metadataCache.getFirstLinkpathDest(name, sourcePath)?.path === targetPath;
	};
}

function linksToHeading(app: App, file: TFile, targetPath: string, heading: string): boolean {
	const cache = app.metadataCache.getFileCache(file);
	const refs = [...(cache?.links ?? []), ...(cache?.embeds ?? [])];
	for (const ref of refs) {
		if (!linkHeading(ref.link, heading)) continue;
		const dest = app.metadataCache.getFirstLinkpathDest(linkPath(ref.link), file.path);
		if (dest?.path === targetPath) return true;
	}
	return false;
}

async function renameProperty(
	app: App,
	chatPath: string,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
	rules: readonly PermissionRule[],
): Promise<{ text: string; proposed: boolean }> {
	const rawFrom = argString(args, 'from');
	const rawTo = argString(args, 'to');
	if (rawFrom === null || rawTo === null) return { text: 'Pass from and to.', proposed: false };
	const checked = renameNoteProperty('---\nkeep: 1\n---\n', rawFrom, rawTo);
	if ('error' in checked && !checked.error.startsWith('That note has no ')) return { text: checked.error, proposed: false };
	const from = rawFrom.trim();
	const to = rawTo.trim();
	const files: { path: string; before: string; after: string }[] = [];
	let denied = 0;
	for (const file of app.vault.getMarkdownFiles()) {
		if (inVaultConfig(app, file.path)) continue;
		if (leaveNoteReason(app, file, chatPath)) continue;
		const frontmatter = app.metadataCache.getFileCache(file)?.frontmatter;
		if (!frontmatterHas(frontmatter, from)) continue;
		if (deniedAbsolute(rules, vaultFileAbsolute(app, file.path), vaultRoots(app))) {
			denied += 1;
			continue;
		}
		const before = await noteText(app, file);
		const changed = renameNoteProperty(before, from, to);
		if ('error' in changed) {
			if (changed.error.endsWith(' is already set.')) return { text: `${file.path} already has ${to}.`, proposed: false };
			continue;
		}
		files.push({ path: file.path, before, after: changed.text });
		if (files.length > PROPERTY_RENAME_LIMIT) return { text: `That property is on more than ${PROPERTY_RENAME_LIMIT} notes. Narrow the rename.`, proposed: false };
	}
	if (files.length === 0 && denied > 0) return { text: 'Decaf denied that path.', proposed: false };
	if (files.length === 0) return { text: `No notes have ${from}.`, proposed: false };
	const behind = onProposal({ kind: 'property-rename', from, to, files });
	const lead = queuedPreviewLead(behind);
	const skipped = denied > 0 ? ` ${denied} ${denied === 1 ? 'note was' : 'notes were'} left out because Decaf denied that path.` : '';
	return {
		text: `${lead}A preview is waiting to rename ${from} to ${to} on ${files.length} ${files.length === 1 ? 'note' : 'notes'}.${skipped} The notes are not changed yet.`,
		proposed: true,
	};
}

async function replacePropertyValue(
	app: App,
	chatPath: string,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
	rules: readonly PermissionRule[],
): Promise<{ text: string; proposed: boolean }> {
	const rawProperty = argString(args, 'property');
	const rawFrom = argString(args, 'from');
	const rawTo = argString(args, 'to');
	if (rawProperty === null || rawFrom === null || rawTo === null) return { text: 'Pass a property, a value, and the new value.', proposed: false };
	const checked = replaceNotePropertyValue('---\nkeep: 1\n---\n', rawProperty, rawFrom, rawTo);
	if ('error' in checked && !skipsPropertyValue(checked.error)) return { text: checked.error, proposed: false };
	const property = rawProperty.trim();
	const from = rawFrom.trim();
	const to = rawTo.trim();
	const files: { path: string; before: string; after: string }[] = [];
	let denied = 0;
	for (const file of app.vault.getMarkdownFiles()) {
		if (inVaultConfig(app, file.path)) continue;
		if (leaveNoteReason(app, file, chatPath)) continue;
		const frontmatter = app.metadataCache.getFileCache(file)?.frontmatter;
		if (!frontmatterHas(frontmatter, property)) continue;
		if (deniedAbsolute(rules, vaultFileAbsolute(app, file.path), vaultRoots(app))) {
			denied += 1;
			continue;
		}
		const before = await noteText(app, file);
		const changed = replaceNotePropertyValue(before, property, from, to);
		if ('error' in changed) {
			if (skipsPropertyValue(changed.error)) continue;
			return { text: `${file.path}: ${changed.error}`, proposed: false };
		}
		files.push({ path: file.path, before, after: changed.text });
		if (files.length > PROPERTY_RENAME_LIMIT) return { text: `That value is on more than ${PROPERTY_RENAME_LIMIT} notes. Narrow the change.`, proposed: false };
	}
	if (files.length === 0 && denied > 0) return { text: 'Decaf denied that path.', proposed: false };
	if (files.length === 0) return { text: `No notes have ${property} equal to ${from}.`, proposed: false };
	const behind = onProposal({ kind: 'property-replace', property, from, to, files });
	const lead = queuedPreviewLead(behind);
	const skipped = denied > 0 ? ` ${denied} ${denied === 1 ? 'note was' : 'notes were'} left out because Decaf denied that path.` : '';
	return {
		text: `${lead}A preview is waiting to change ${property} from ${from} to ${to} on ${files.length} ${files.length === 1 ? 'note' : 'notes'}.${skipped} The notes are not changed yet.`,
		proposed: true,
	};
}

function skipsPropertyValue(error: string): boolean {
	return error.startsWith('That note has no ') || error.includes(' is not ');
}

function frontmatterHas(frontmatter: { [key: string]: unknown } | undefined, name: string): boolean {
	if (!frontmatter) return false;
	const wanted = name.trim().toLowerCase();
	return Object.keys(frontmatter).some((key) => key !== 'position' && key.toLowerCase() === wanted);
}

async function renameTag(
	app: App,
	chatPath: string,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
	rules: readonly PermissionRule[],
): Promise<{ text: string; proposed: boolean }> {
	const planned = tagRenameSteps(args);
	if ('error' in planned) return { text: planned.error, proposed: false };
	const steps = planned.steps;
	const first = steps[0];
	if (!first) return { text: 'Pass a rename.', proposed: false };
	const merges = tagRenameMerges(steps, vaultTagNames(app));
	const files: { path: string; before: string; after: string }[] = [];
	let denied = 0;
	for (const file of app.vault.getMarkdownFiles()) {
		if (inVaultConfig(app, file.path)) continue;
		if (leaveNoteReason(app, file, chatPath)) continue;
		const cache = app.metadataCache.getFileCache(file);
		const indexed = getAllTags(cache ?? {}) ?? [];
		const aliases = tagAliasNames(cache?.frontmatter?.aliases, cache?.frontmatter?.alias);
		if (!noteUsesRename([...indexed, ...aliases], steps)) continue;
		if (deniedAbsolute(rules, vaultFileAbsolute(app, file.path), vaultRoots(app))) {
			denied += 1;
			continue;
		}
		const before = await noteText(app, file);
		const changed = renameNoteTagsMany(before, steps);
		if ('error' in changed) continue;
		files.push({ path: file.path, before, after: changed.text });
		if (files.length > TAG_RENAME_LIMIT) {
			const noun = steps.length === 1 ? 'That tag is' : 'Those tags are';
			return { text: `${noun} on more than ${TAG_RENAME_LIMIT} notes. Narrow the rename.`, proposed: false };
		}
	}
	if (files.length === 0 && denied > 0) return { text: 'Decaf denied that path.', proposed: false };
	if (files.length === 0) return { text: steps.length === 1 ? `No notes use ${first.from}.` : 'No notes use those tags.', proposed: false };
	const behind = onProposal({
		kind: 'tag-rename',
		from: first.from,
		to: first.to,
		files,
		changes: steps.map((step) => ({ from: step.from, to: step.to })),
		merges,
	});
	const lead = queuedPreviewLead(behind);
	const action = steps.length === 1 ? `rename ${first.from} to ${first.to}` : `rename ${steps.length} tags`;
	const merge = merges.length > 0 ? ` This merges into ${merges.join(', ')} and cannot be undone.` : '';
	const skipped = denied > 0 ? ` ${denied} ${denied === 1 ? 'note was' : 'notes were'} left out because Decaf denied that path.` : '';
	return {
		text: `${lead}A preview is waiting to ${action} on ${files.length} ${files.length === 1 ? 'note' : 'notes'}.${merge}${skipped} The notes are not changed yet.`,
		proposed: true,
	};
}

async function setTags(
	app: App,
	chatPath: string,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
	rules: readonly PermissionRule[],
): Promise<{ text: string; proposed: boolean }> {
	const plan = planTagEdit(args);
	if ('error' in plan) return { text: plan.error, proposed: false };
	const summary = describeTagEdit({ add: plan.add, remove: plan.remove, nested: plan.nested });
	if (typeof summary !== 'string') return { text: summary.error, proposed: false };
	if (plan.target.kind === 'paths') return setTagsOnPaths(app, chatPath, plan.add, plan.remove, plan.nested, plan.target.paths, summary, onProposal, rules);
	return setTagsOnQuery(app, plan.add, plan.remove, plan.nested, plan.target.query, plan.target.folder, summary, onProposal, rules);
}

async function setTagsOnPaths(
	app: App,
	chatPath: string,
	add: readonly string[],
	remove: readonly string[],
	nested: boolean,
	paths: readonly string[],
	summary: string,
	onProposal: (proposal: NoteProposal) => number,
	rules: readonly PermissionRule[],
): Promise<{ text: string; proposed: boolean }> {
	const files: TagEditFile[] = [];
	for (const raw of paths) {
		const located = locateVaultFile(app, chatPath, raw);
		if ('error' in located) return { text: located.error, proposed: false };
		const file = located.file;
		if (files.some((item) => item.path === file.path)) continue;
		if (file.extension !== 'md') return { text: 'Decaf edits Markdown notes in the vault.', proposed: false };
		const blocked = leaveNoteReason(app, file, chatPath);
		if (blocked) return { text: blocked, proposed: false };
		const denied = deniedNamedPath(app, rules, file.path);
		if (denied) return { text: denied, proposed: false };
		const before = await noteText(app, file);
		const changed = changeNoteTags(before, { add, remove, nested });
		if ('error' in changed) return { text: paths.length > 1 ? `${file.path}: ${changed.error}` : changed.error, proposed: false };
		files.push({ path: file.path, before, after: changed.text, summary: changed.summary });
	}
	return proposeTagFiles(onProposal, files, summary, 0);
}

async function setTagsOnQuery(
	app: App,
	add: readonly string[],
	remove: readonly string[],
	nested: boolean,
	query: TagQuery,
	folder: string | null,
	summary: string,
	onProposal: (proposal: NoteProposal) => number,
	rules: readonly PermissionRule[],
): Promise<{ text: string; proposed: boolean }> {
	let scope: string | null = null;
	if (folder) {
		const parsed = vaultFolder(folder, app.vault.configDir);
		if ('error' in parsed) return { text: parsed.error, proposed: false };
		if (!(app.vault.getAbstractFileByPath(parsed.folder) instanceof TFolder)) return { text: 'That path is not a folder.', proposed: false };
		scope = parsed.folder;
	}
	const matched = vaultTaggedNotes(app).filter((note) => (!scope || pathInFolder(note.path, scope)) && noteMatches(note, query));
	const files: TagEditFile[] = [];
	let denied = 0;
	for (const note of matched.sort((left, right) => left.path.localeCompare(right.path))) {
		const file = app.vault.getAbstractFileByPath(note.path);
		if (!(file instanceof TFile)) continue;
		if (deniedNamedPath(app, rules, file.path)) {
			denied += 1;
			continue;
		}
		const before = await noteText(app, file);
		const changed = changeNoteTags(before, { add, remove, nested });
		if ('error' in changed) continue;
		files.push({ path: file.path, before, after: changed.text, summary: changed.summary });
		if (files.length > TAG_RENAME_LIMIT) return { text: `That change is on more than ${TAG_RENAME_LIMIT} notes. Narrow it.`, proposed: false };
	}
	if (files.length === 0 && denied > 0 && denied === matched.length) return { text: 'Decaf denied that path.', proposed: false };
	if (files.length === 0) {
		const skipped = denied > 0 ? ` ${denied} ${denied === 1 ? 'note was' : 'notes were'} left out because Decaf denied that path.` : '';
		return { text: matched.length === 0 ? 'No notes match.' : `No notes need that change.${skipped}`, proposed: false };
	}
	return proposeTagFiles(onProposal, files, summary, denied);
}

interface TagEditFile {
	path: string;
	before: string;
	after: string;
	summary: string;
}

function proposeTagFiles(
	onProposal: (proposal: NoteProposal) => number,
	files: readonly TagEditFile[],
	summary: string,
	denied: number,
): { text: string; proposed: boolean } {
	const first = files[0];
	if (!first) return { text: 'No notes need that change.', proposed: false };
	if (files.length === 1) {
		const behind = onProposal({ kind: 'tags', path: first.path, before: first.before, after: first.after, summary: first.summary });
		const lead = queuedPreviewLead(behind);
		return {
			text: `${lead}A preview is waiting for ${first.path}. ${first.summary} The user accepts or rejects it in the chat. The note is not changed yet.`,
			proposed: true,
		};
	}
	const behind = onProposal({ kind: 'tags', path: first.path, before: first.before, after: first.after, summary, files: files.map((file) => ({ path: file.path, before: file.before, after: file.after })) });
	const lead = queuedPreviewLead(behind);
	const skipped = denied > 0 ? ` ${denied} ${denied === 1 ? 'note was' : 'notes were'} left out because Decaf denied that path.` : '';
	return {
		text: `${lead}A preview is waiting to change tags on ${files.length} notes. ${summary}${skipped} The notes are not changed yet.`,
		proposed: true,
	};
}

async function tagPage(
	app: App,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
	rules: readonly PermissionRule[],
): Promise<{ text: string; proposed: boolean }> {
	const single = argStrings(args, 'tag');
	const many = argStrings(args, 'tags');
	if (single === null || many === null) return { text: 'Pass tags as text.', proposed: false };
	const tags: string[] = [];
	const seen = new Set<string>();
	for (const name of [...single, ...many]) {
		if (!name.trim()) continue;
		const parsed = canonicalTag(name);
		if ('error' in parsed) return { text: parsed.error, proposed: false };
		const key = tagKey(parsed.tag);
		if (seen.has(key)) return { text: `Name ${parsed.tag} once.`, proposed: false };
		seen.add(key);
		tags.push(parsed.tag);
	}
	if (tags.length === 0) return { text: 'Name a tag.', proposed: false };
	if (tags.length > TAG_PAGE_LIMIT) return { text: `Pass at most ${TAG_PAGE_LIMIT} tags.`, proposed: false };
	let folder = '';
	const rawFolder = argString(args, 'folder')?.trim() ?? '';
	if (rawFolder) {
		const parsed = vaultFolder(rawFolder, app.vault.configDir);
		if ('error' in parsed) return { text: parsed.error, proposed: false };
		const existing = app.vault.getAbstractFileByPath(parsed.folder);
		if (existing && !(existing instanceof TFolder)) return { text: 'That path is not a folder.', proposed: false };
		folder = parsed.folder;
	}
	const index = tagAliasIndex(app);
	const lines: string[] = [];
	const pages: { tag: string; path: string; content: string }[] = [];
	const reserved = new Set<string>();
	for (const tag of tags) {
		const found = [...(index.get(tagKey(tag)) ?? [])].sort((left, right) => left.localeCompare(right));
		if (found.length > 0) {
			lines.push(`${tag}: ${found.join(', ')}`);
			continue;
		}
		const desired = noteCreatePath(tagPagePath(folder, tag), app.vault.configDir);
		if ('error' in desired) return { text: desired.error, proposed: false };
		const free = spareNotePath(desired.path, (candidate) => reserved.has(candidate) || Boolean(app.vault.getAbstractFileByPath(candidate)));
		if (!free) return { text: `${tag} needs a free path.`, proposed: false };
		const named = noteCreatePath(free, app.vault.configDir);
		if ('error' in named) return { text: named.error, proposed: false };
		const blocked = deniedNamedPath(app, rules, named.path);
		if (blocked) return { text: blocked, proposed: false };
		reserved.add(named.path);
		pages.push({ tag, path: named.path, content: tagPageBody(tag) });
		const collision = named.path === desired.path ? '' : ` (${desired.path} already exists)`;
		lines.push(`${tag}: ${named.path}${collision}`);
	}
	if (pages.length === 0) return { text: lines.join('\n'), proposed: false };
	const behind = onProposal({ kind: 'tag-pages', pages });
	const lead = queuedPreviewLead(behind);
	const count = pages.length === 1 ? '1 tag page' : `${pages.length} tag pages`;
	return {
		text: `${lines.join('\n')}\n\n${lead}A preview is waiting to create ${count}. Accept leaves the new notes closed. Accept and Open opens them. The notes are not created yet.`,
		proposed: true,
	};
}

function tagAliasIndex(app: App): Map<string, string[]> {
	const index = new Map<string, string[]>();
	for (const file of app.vault.getMarkdownFiles()) {
		if (inVaultConfig(app, file.path)) continue;
		if (skipVaultList(app, file)) continue;
		const frontmatter = app.metadataCache.getFileCache(file)?.frontmatter;
		for (const alias of tagAliasNames(frontmatter?.aliases, frontmatter?.alias)) {
			const key = tagKey(alias);
			const list = index.get(key) ?? [];
			list.push(file.path);
			index.set(key, list);
		}
	}
	return index;
}

function vaultTagNames(app: App): string[] {
	const names: string[] = [];
	for (const note of vaultTaggedNotes(app)) {
		names.push(...note.tags);
		if (note.frontmatter) names.push(...tagAliasNames(note.frontmatter.aliases, note.frontmatter.alias));
	}
	return names;
}

function noteTags(app: App, chatPath: string, args: Record<string, unknown>): string {
	const located = locateNote(app, chatPath, args);
	if (typeof located === 'string') return located;
	const cache = app.metadataCache.getFileCache(located);
	const frontmatter = cache?.frontmatterPosition;
	const start = frontmatter?.start.line;
	const end = frontmatter?.end.line;
	const items: NoteTag[] = (cache?.tags ?? []).map((item) => {
		const line = item.position.start.line;
		const where = frontmatter && start !== undefined && end !== undefined && line >= start && line <= end ? 'frontmatter' : 'body';
		return { tag: item.tag, where };
	});
	return formatNoteTags(located.path, items);
}

function notesWithTag(app: App, args: Record<string, unknown>): string {
	const untagged = argFlag(args, 'untagged', false);
	const nested = argFlag(args, 'nested', true);
	const match = argString(args, 'match')?.trim().toLowerCase() === 'all' ? 'all' : 'any';
	const names = [...(argStrings(args, 'tag') ?? []), ...(argStrings(args, 'tags') ?? [])];
	if (argStrings(args, 'tag') === null || argStrings(args, 'tags') === null) return 'Pass tags as text.';
	const tags: string[] = [];
	for (const name of names) {
		if (!name.trim()) continue;
		const parsed = canonicalTag(name);
		if ('error' in parsed) return parsed.error;
		tags.push(parsed.tag);
	}
	let exclude: string | null = null;
	const rawExclude = argString(args, 'exclude');
	if (rawExclude && rawExclude.trim()) {
		const parsed = canonicalTag(rawExclude);
		if ('error' in parsed) return parsed.error;
		exclude = parsed.tag;
	}
	if (!untagged && tags.length === 0) return 'Pass a tag, or set untagged to true.';
	const query: TagQuery = { tags, untagged, nested, exclude, match };
	return formatTaggedNotes(vaultTaggedNotes(app), query);
}

function vaultTaggedNotes(app: App): TaggedNote[] {
	const notes: TaggedNote[] = [];
	for (const file of app.vault.getMarkdownFiles()) {
		if (inVaultConfig(app, file.path)) continue;
		if (skipVaultList(app, file)) continue;
		const cache = app.metadataCache.getFileCache(file);
		const tags = (getAllTags(cache ?? {}) ?? []).map((tag) => tag.replace(/^#/, ''));
		const frontmatter = cache?.frontmatter ? { ...cache.frontmatter } : null;
		if (frontmatter) delete frontmatter.position;
		notes.push({ path: file.path, tags, frontmatter });
	}
	return notes;
}

function findNotes(app: App, args: Record<string, unknown>): string {
	const query = argString(args, 'query')?.trim() ?? '';
	if (!query) return 'Name a note.';
	const notes: NamedNote[] = [];
	for (const file of app.vault.getMarkdownFiles()) {
		if (inVaultConfig(app, file.path) || isDecafProjectFile(app, file)) continue;
		const frontmatter = app.metadataCache.getFileCache(file)?.frontmatter;
		notes.push({ path: file.path, aliases: aliasNames(frontmatter?.aliases, frontmatter?.alias) });
	}
	return findNamedNotes(notes, query);
}

function aliasNames(aliases: unknown, alias: unknown): string[] {
	const values = [aliases, alias].flatMap((value) => unknownList(value));
	return values.filter((value): value is string => typeof value === 'string' && value.trim().length > 0);
}

function unknownList(value: unknown): unknown[] {
	if (!isUnknownArray(value)) return [value];
	return value;
}

function isUnknownArray(value: unknown): value is unknown[] {
	return Array.isArray(value);
}

function listProperties(app: App, args: Record<string, unknown>): string {
	const property = argString(args, 'property')?.trim() ?? '';
	const prefix = argString(args, 'prefix')?.trim() ?? '';
	const notes = propertyNotes(app);
	if (property) return formatPropertyValues(notes, property);
	return formatPropertyNames(notes, prefix || null);
}

function notesWithProperty(app: App, args: Record<string, unknown>): string {
	const property = argString(args, 'property')?.trim() ?? '';
	if (!property) return 'Name a property.';
	const missing = argFlag(args, 'missing', false);
	const value = argString(args, 'value');
	const match: PropertyMatch = { property, value: missing ? null : value, missing };
	let scope: string | null = null;
	const folder = argString(args, 'folder')?.trim() ?? '';
	if (folder) {
		const parsed = vaultFolder(folder, app.vault.configDir);
		if ('error' in parsed) return parsed.error;
		if (!(app.vault.getAbstractFileByPath(parsed.folder) instanceof TFolder)) return 'That path is not a folder.';
		scope = parsed.folder;
	}
	const notes = propertyNotes(app).filter((note) => !scope || pathInFolder(note.path, scope));
	return formatPropertyNotes(notes, match, scope);
}

function propertyNotes(app: App): PropertyNote[] {
	const notes: PropertyNote[] = [];
	for (const file of app.vault.getMarkdownFiles()) {
		if (inVaultConfig(app, file.path)) continue;
		if (skipVaultList(app, file)) continue;
		const frontmatter = app.metadataCache.getFileCache(file)?.frontmatter;
		const copy = frontmatter ? { ...frontmatter } : null;
		if (copy) delete copy.position;
		notes.push({ path: file.path, frontmatter: copy });
	}
	return notes;
}

function listTags(app: App, args: Record<string, unknown>): string {
	const raw = argString(args, 'prefix');
	let prefix: string | null = null;
	if (raw && raw.trim()) {
		const parsed = canonicalTag(raw);
		if ('error' in parsed) return parsed.error;
		prefix = parsed.tag;
	}
	return formatTagList(mergeTagCounts(vaultTaggedNotes(app).map((note) => [...note.tags])), prefix);
}

function recentNotes(app: App): string {
	const changed: DatedPath[] = [];
	const created: DatedPath[] = [];
	for (const file of app.vault.getMarkdownFiles()) {
		if (inVaultConfig(app, file.path) || isDecafProjectFile(app, file)) continue;
		changed.push({ path: file.path, time: file.stat.mtime });
		created.push({ path: file.path, time: file.stat.ctime });
	}
	return formatRecent(recentOpened(app), changed, created, app.vault.configDir);
}

function recentOpened(app: App): string[] | null {
	const getRecentFiles = (app.workspace as { getRecentFiles?: () => unknown }).getRecentFiles;
	if (typeof getRecentFiles !== 'function') return null;
	const value = getRecentFiles.call(app.workspace);
	if (!Array.isArray(value)) return null;
	return value.filter((item): item is string => typeof item === 'string');
}

function headingLinks(app: App, chatPath: string, args: Record<string, unknown>): string {
	const heading = argString(args, 'heading')?.trim() ?? '';
	if (!heading) return 'Name a heading.';
	const located = locateNote(app, chatPath, args);
	if (typeof located === 'string') return located;
	const rows: HeadingLink[] = [];
	for (const file of app.vault.getMarkdownFiles()) {
		if (inVaultConfig(app, file.path)) continue;
		const cache = app.metadataCache.getFileCache(file);
		const refs = [...(cache?.links ?? []), ...(cache?.embeds ?? [])];
		for (const ref of refs) {
			const matched = linkHeading(ref.link, heading);
			if (!matched) continue;
			const dest = app.metadataCache.getFirstLinkpathDest(linkPath(ref.link), file.path);
			if (dest?.path !== located.path) continue;
			rows.push({ source: file.path, heading: matched });
			break;
		}
	}
	return formatHeadingLinks(rows, heading);
}

function unresolvedLinks(app: App): string {
	const rows: MissingLink[] = [];
	const map = app.metadataCache.unresolvedLinks;
	for (const source of Object.keys(map)) {
		if (inVaultConfig(app, source)) continue;
		const names = map[source] ?? {};
		for (const name of Object.keys(names)) rows.push({ source, name });
	}
	return formatUnresolved(rows);
}

async function noteMetadata(app: App, chatPath: string, args: Record<string, unknown>): Promise<string> {
	const notePath = argString(args, 'path');
	if (notePath === null || !notePath.trim()) return 'Pass a path.';
	const located = locateVaultFile(app, chatPath, notePath);
	if ('error' in located) return located.error;
	if (located.file.extension !== 'md') return 'Pass a Markdown note.';
	const cache = app.metadataCache.getFileCache(located.file);
	let text: string;
	try {
		text = await app.vault.cachedRead(located.file);
	} catch {
		return `Could not read ${located.file.path}.`;
	}
	const frontmatter = cache?.frontmatter ? { ...cache.frontmatter } : null;
	const tags = (getAllTags(cache ?? {}) ?? []).map((tag) => tag.replace(/^#/, ''));
	const links: string[] = [];
	for (const ref of [...(cache?.links ?? []), ...(cache?.embeds ?? [])]) {
		const dest = app.metadataCache.getFirstLinkpathDest(linkPath(ref.link), located.file.path);
		links.push(dest?.path ?? ref.link);
	}
	return formatNoteMetadata({
		path: located.file.path,
		size: located.file.stat.size,
		created: formatStamp('YYYY-MM-DD HH:mm', located.file.stat.ctime),
		modified: formatStamp('YYYY-MM-DD HH:mm', located.file.stat.mtime),
		words: wordCount(text),
		headings: cache?.headings?.length ?? 0,
		frontmatter: frontmatterRows(frontmatter),
		tags,
		aliases: aliasNames(frontmatter?.aliases, frontmatter?.alias),
		links,
	});
}

function openNoteTabs(app: App, rules: readonly PermissionRule[]): string {
	const active = app.workspace.getActiveFile();
	const vault = vaultBasePath(app);
	const notes: OpenNote[] = [];
	for (const leaf of app.workspace.getLeavesOfType('markdown')) {
		const view = leaf.view;
		const file = view instanceof MarkdownView ? view.file : null;
		if (!(file instanceof TFile) || skipVaultList(app, file)) continue;
		if (inVaultConfig(app, file.path)) continue;
		if (vault && deniedAbsolute(rules, path.resolve(vault, file.path), [vault])) continue;
		notes.push({ path: file.path, active: file.path === active?.path });
	}
	return formatOpenNotes(notes, app.vault.configDir);
}

function listFiles(app: App, args: Record<string, unknown>, rules: readonly PermissionRule[]): string {
	const named = listFolder(argString(args, 'path') ?? '', app.vault.configDir);
	if ('error' in named) return named.error;
	if (named.folder) {
		const blocked = deniedNamedPath(app, rules, named.folder);
		if (blocked) return blocked;
	}
	const abstract = named.folder ? app.vault.getAbstractFileByPath(named.folder) : app.vault.getRoot();
	if (abstract instanceof TFile) return 'Pass a folder.';
	if (!(abstract instanceof TFolder)) return 'That folder is missing.';
	const entries: ListedFile[] = [];
	for (const child of abstract.children) {
		if (inVaultConfig(app, child.path)) continue;
		if (deniedNamedPath(app, rules, child.path)) continue;
		if (child instanceof TFolder) {
			entries.push({ name: child.name, kind: 'folder', size: null });
			continue;
		}
		if (child instanceof TFile) entries.push({ name: child.name, kind: 'file', size: child.stat.size });
	}
	const body = formatFileList(entries, app.vault.configDir);
	if (body === 'That folder is empty.') return named.folder ? `${named.folder} is empty.` : 'The vault is empty.';
	const label = named.folder ? `In ${named.folder}` : 'In the vault';
	return `${label}:\n${body}`;
}

function inVaultConfig(app: App, filePath: string): boolean {
	return pathInConfigDir(filePath, app.vault.configDir);
}

function listingVaultRoot(name: string, raw: string, configDir: string): boolean {
	if (name !== 'list_files' && name !== 'excalidraw_list') return false;
	const folder = listFolder(raw, configDir);
	return !('error' in folder) && folder.folder === '';
}

function folderTree(app: App, args: Record<string, unknown>): string {
	const named = vaultFolder(argString(args, 'path') ?? '', app.vault.configDir);
	if ('error' in named) return named.error;
	const abstract = app.vault.getAbstractFileByPath(named.folder);
	if (abstract instanceof TFile) return 'Pass a folder.';
	if (!(abstract instanceof TFolder)) return 'That folder is missing.';
	const entries: TreeEntry[] = [];
	collectTree(abstract, entries, app.vault.configDir);
	const body = formatTree(entries, app.vault.configDir);
	if (body === 'Nothing is below that folder.') return body;
	return `Below ${named.folder}:\n${body}`;
}

function collectTree(folder: TFolder, entries: TreeEntry[], configDir: string): void {
	for (const child of folder.children) {
		if (child instanceof TFolder) {
			if (pathInConfigDir(child.path, configDir)) continue;
			entries.push({ path: child.path, kind: 'folder' });
			collectTree(child, entries, configDir);
			continue;
		}
		if (child instanceof TFile && child.extension === 'md') entries.push({ path: child.path, kind: 'note' });
	}
}

function orphanNotes(app: App): string {
	const links: { source: string; destination: string }[] = [];
	const map = app.metadataCache.resolvedLinks;
	for (const source of Object.keys(map)) {
		const destinations = map[source] ?? {};
		for (const destination of Object.keys(destinations)) links.push({ source, destination });
	}
	const notes: string[] = [];
	for (const file of app.vault.getMarkdownFiles()) {
		if (skipVaultList(app, file)) continue;
		notes.push(file.path);
	}
	return formatOrphans(orphanPaths(notes, links, app.vault.configDir), app.vault.configDir);
}

function folderLinks(app: App, args: Record<string, unknown>): string {
	const named = vaultFolder(argString(args, 'path') ?? '', app.vault.configDir);
	if ('error' in named) return named.error;
	const folder = named.folder;
	if (!(app.vault.getAbstractFileByPath(folder) instanceof TFolder)) return 'That folder is missing.';
	const nested = argFlag(args, 'nested', false);
	const destinations: string[] = [];
	for (const file of app.vault.getMarkdownFiles()) {
		if (!noteInFolder(file.path, folder, nested, app.vault.configDir)) continue;
		const resolved = app.metadataCache.resolvedLinks[file.path] ?? {};
		for (const destination of Object.keys(resolved)) destinations.push(destination);
	}
	const body = formatFolderLinks(destinations, app.vault.configDir);
	if (body === 'No links out of that folder.') return body;
	const scope = nested ? `${folder} and the folders under it` : folder;
	return `Links from ${scope}:\n${body}`;
}

function listLinks(app: App, chatPath: string, args: Record<string, unknown>): string {
	const located = locateNote(app, chatPath, args);
	if (typeof located === 'string') return located;
	const resolved = app.metadataCache.resolvedLinks[located.path] ?? {};
	const unresolved = app.metadataCache.unresolvedLinks[located.path] ?? {};
	const destinations = Object.keys(resolved);
	const missing = Object.keys(unresolved);
	if (destinations.length === 0 && missing.length === 0) return `No links from ${located.path}.`;
	const lines = [`Links from ${located.path}:`];
	for (const destination of destinations) lines.push(`- ${destination}`);
	for (const name of missing) lines.push(`- unresolved: ${name}`);
	return lines.join('\n');
}

function listBacklinks(app: App, chatPath: string, args: Record<string, unknown>): string {
	const located = locateNote(app, chatPath, args);
	if (typeof located === 'string') return located;
	const hits: string[] = [];
	const links = app.metadataCache.resolvedLinks;
	for (const source of Object.keys(links)) {
		const destinations = links[source];
		if (destinations && destinations[located.path]) hits.push(source);
	}
	if (hits.length === 0) return `No backlinks to ${located.path}.`;
	return [`Backlinks to ${located.path}:`, ...hits.map((hit) => `- ${hit}`)].join('\n');
}

async function proposeEdit(
	app: App,
	chatPath: string,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
): Promise<{ text: string; proposed: boolean }> {
	const notePath = argString(args, 'path');
	const parsedHunks = readHunkList(args.hunks);
	if (parsedHunks && 'error' in parsedHunks) return { text: parsedHunks.error, proposed: false };
	let hunks: EditHunk[] | null = parsedHunks;
	if (!hunks) {
		const oldString = argString(args, 'old_string');
		const newString = argString(args, 'new_string');
		if (notePath === null || oldString === null || newString === null) return { text: 'Pass path, old_string, and new_string.', proposed: false };
		hunks = [{ oldString: normalizeNewlines(oldString), newString: normalizeNewlines(newString) }];
	} else if (notePath === null) {
		return { text: 'Pass a path.', proposed: false };
	}
	const located = locateVaultFile(app, chatPath, notePath);
	if ('error' in located) return { text: located.error, proposed: false };
	const file = located.file;
	if (file.extension !== 'md') return { text: 'Decaf edits Markdown notes in the vault.', proposed: false };
	const blocked = leaveNoteReason(app, file, chatPath);
	if (blocked) return { text: blocked, proposed: false };
	const current = await noteText(app, file);
	const settled = settleHunks(current, hunks, file.path);
	if ('error' in settled) return { text: settled.error, proposed: false };
	if (settled.text === current) {
		const planned = planHunks(current, hunks, file.path);
		return { text: 'error' in planned ? planned.error : 'That edit is already in the note.', proposed: false };
	}
	const first = hunks[0];
	if (!first) return { text: 'Pass at least one passage.', proposed: false };
	const stored = hunks.map((hunk) => ({ oldString: hunk.oldString, newString: hunk.newString }));
	const behind = onProposal({
		kind: 'edit',
		path: file.path,
		oldString: first.oldString,
		newString: first.newString,
		...(stored.length > 1 ? { hunks: stored } : {}),
	});
	const lead = queuedPreviewLead(behind);
	const count = stored.length > 1 ? `${stored.length} passages. ` : '';
	return {
		text: `${lead}A preview is waiting for ${file.path}. ${count}The user accepts or rejects it in the chat. The note is not changed yet. Describe the change in your reply.`,
		proposed: true,
	};
}

async function setProperty(
	app: App,
	chatPath: string,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
): Promise<{ text: string; proposed: boolean }> {
	const rawPath = argString(args, 'path');
	if (rawPath === null || !rawPath.trim()) return { text: 'Pass a path.', proposed: false };
	const edits = propertyEdits(args);
	if ('error' in edits) return { text: edits.error, proposed: false };
	const located = locateVaultFile(app, chatPath, rawPath);
	if ('error' in located) return { text: located.error, proposed: false };
	const file = located.file;
	if (file.extension !== 'md') return { text: 'Decaf edits Markdown notes in the vault.', proposed: false };
	const blocked = leaveNoteReason(app, file, chatPath);
	if (blocked) return { text: blocked, proposed: false };
	const before = await noteText(app, file);
	const changed = setNoteProperties(before, edits.edits);
	if ('error' in changed) return { text: changed.error, proposed: false };
	const behind = onProposal({ kind: 'property', path: file.path, summary: changed.summary, before, after: changed.text });
	const lead = queuedPreviewLead(behind);
	return {
		text: `${lead}A preview is waiting for ${file.path}. ${changed.summary} The user accepts or rejects it in the chat. The note is not changed yet.`,
		proposed: true,
	};
}

async function askUserQuestion(
	args: Record<string, unknown>,
	ask: ((question: UserQuestion) => Promise<string>) | undefined,
	isStopped?: () => boolean,
): Promise<string> {
	const question = argString(args, 'question');
	if (question === null || !question.trim()) return 'Pass a question.';
	if (question.trim().length > 2000) return 'That question is too long.';
	if (!ask) return 'This chat cannot ask a question right now.';
	if (isStopped?.()) return 'Stopped.';
	const answer = await ask({ question: question.trim(), choices: [], allowCustom: true });
	if (isStopped?.()) return 'Stopped.';
	return answer;
}

async function askUserChoice(
	args: Record<string, unknown>,
	ask: ((question: UserQuestion) => Promise<string>) | undefined,
	isStopped?: () => boolean,
): Promise<string> {
	const question = argString(args, 'question') ?? '';
	const choices = argStrings(args, 'choices');
	if (choices === null) return 'Pass the choices as a list of text.';
	const named = args.allow_custom === undefined ? 'allow_custom_answer' : 'allow_custom';
	const built = choiceQuestion(question, choices, argFlag(args, named, true));
	if ('error' in built) return built.error;
	if (!ask) return 'This chat cannot ask a question right now.';
	if (isStopped?.()) return 'Stopped.';
	const answer = await ask(built);
	if (isStopped?.()) return 'Stopped.';
	return answer;
}

async function generateImage(
	app: App,
	chatPath: string,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
	rules: readonly PermissionRule[],
	account: ImageAccount | undefined,
	isStopped?: () => boolean,
): Promise<ToolOutput> {
	const prompt = argString(args, 'prompt');
	if (prompt === null || !prompt.trim()) return 'Pass a prompt.';
	if (!account) return 'This chat has no account for image generation.';
	if (isStopped?.()) return 'Stopped.';
	const generated = await requestGeneratedImage(account, prompt);
	if ('error' in generated) return generated.error;
	if (isStopped?.()) return 'Stopped.';
	const rawPath = argString(args, 'path');
	const chosen = rawPath && rawPath.trim()
		? rawPath
		: defaultImagePath(formatStamp('YYYY-MM-DD HHmmss'), generated.extension);
	const named = imageSavePath(chosen, generated.extension, app.vault.configDir);
	if ('error' in named) return named.error;
	const imageReason = existingNoteReason(app, named.path, chatPath);
	if (imageReason) return imageReason;
	if (pathInConfigDir(named.path, app.vault.configDir)) return CONFIG_PATH_ERROR;
	const blocked = deniedNamedPath(app, rules, named.path);
	if (blocked) return blocked;
	if (app.vault.getAbstractFileByPath(named.path)) return 'That path already exists.';
	const behind = onProposal({ kind: 'image', path: named.path, bytes: generated.bytes, prompt: prompt.trim() });
	const lead = queuedPreviewLead(behind);
	const size = contextBudgetLabel(generated.bytes.byteLength);
	return {
		text: `${lead}A preview is waiting to save ${named.path} (${size}). Generated with ${generated.model}. The user accepts or rejects it in the chat. The file is not saved yet. The image is attached for visual analysis.`,
		images: [{ path: named.path, mime: generated.mime, base64: bytesToBase64(generated.bytes) }],
	};
}

async function viewImage(
	app: App,
	chatPath: string,
	args: Record<string, unknown>,
	rules: readonly PermissionRule[],
): Promise<ToolOutput> {
	const rawPath = argString(args, 'path');
	if (rawPath === null || !rawPath.trim()) return 'Pass a path.';
	const cleaned = cleanNotePath(rawPath);
	const direct = cleaned ? app.vault.getAbstractFileByPath(normalizePath(cleaned)) : null;
	if (direct instanceof TFolder) return 'Pass a file. A folder stays put.';
	const located = locateVaultFile(app, chatPath, rawPath);
	if ('error' in located) return located.error;
	const file = located.file;
	if (inVaultConfig(app, file.path)) return CONFIG_PATH_ERROR;
	const blocked = deniedNamedPath(app, rules, file.path);
	if (blocked) return blocked;
	const early = imageRefusal(file.extension, file.stat.size);
	if (early) return early;
	const bytes = new Uint8Array(await app.vault.readBinary(file));
	const refusal = imageRefusal(file.extension, bytes.byteLength);
	if (refusal) return refusal;
	const mime = imageMime(file.extension);
	if (!mime) return 'That file is not an image. Pass png, jpg, gif, webp, svg, or bmp.';
	const size = contextBudgetLabel(bytes.byteLength);
	return {
		text: `Image ${file.path}, ${file.extension}, ${size}. It is attached for visual analysis.`,
		images: [{ path: file.path, mime, base64: bytesToBase64(bytes) }],
	};
}

async function deleteNote(
	app: App,
	chatPath: string,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
	rules: readonly PermissionRule[],
): Promise<{ text: string; proposed: boolean }> {
	const rawPath = argString(args, 'path');
	if (rawPath === null || !rawPath.trim()) return { text: 'Pass a path.', proposed: false };
	const cleaned = cleanNotePath(rawPath);
	const direct = cleaned ? app.vault.getAbstractFileByPath(normalizePath(cleaned)) : null;
	if (direct instanceof TFolder) return { text: 'Pass a file. A folder stays put.', proposed: false };
	const located = locateVaultFile(app, chatPath, rawPath);
	if ('error' in located) return { text: located.error, proposed: false };
	const file = located.file;
	const blocked = leaveNoteReason(app, file, chatPath) ?? projectStayReason(app, file);
	if (blocked) return { text: blocked, proposed: false };
	if (inVaultConfig(app, file.path)) return { text: CONFIG_PATH_ERROR, proposed: false };
	const blockedPath = deniedNamedPath(app, rules, file.path);
	if (blockedPath) return { text: blockedPath, proposed: false };
	const behind = onProposal({ kind: 'trash', path: file.path });
	const lead = queuedPreviewLead(behind);
	return {
		text: `${lead}A preview is waiting to move ${file.path} to the trash. Accept follows the Deleted files setting. The user accepts or rejects it in the chat. The file is not moved yet.`,
		proposed: true,
	};
}

async function moveNote(
	app: App,
	chatPath: string,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
	rules: readonly PermissionRule[],
): Promise<{ text: string; proposed: boolean }> {
	const rawPath = argString(args, 'path') ?? argString(args, 'from');
	const rawTo = argString(args, 'to');
	if (rawPath === null || !rawPath.trim()) return { text: 'Pass a path.', proposed: false };
	if (rawTo === null || !rawTo.trim()) return { text: 'Name the new path.', proposed: false };
	const located = locateVaultFile(app, chatPath, rawPath);
	if ('error' in located) return { text: located.error, proposed: false };
	const file = located.file;
	const blocked = leaveNoteReason(app, file, chatPath) ?? projectStayReason(app, file);
	if (blocked) return { text: blocked, proposed: false };
	if (inVaultConfig(app, file.path)) return { text: CONFIG_PATH_ERROR, proposed: false };
	const blockedSource = deniedNamedPath(app, rules, file.path);
	if (blockedSource) return { text: blockedSource, proposed: false };
	const destination = movePath(rawTo, file.extension, app.vault.configDir);
	if ('error' in destination) return { text: destination.error, proposed: false };
	const blockedDestination = deniedNamedPath(app, rules, destination.path);
	if (blockedDestination) return { text: blockedDestination, proposed: false };
	if (destination.path === file.path) return { text: 'That file is already at that path.', proposed: false };
	const destinationReason = existingNoteReason(app, destination.path, chatPath);
	if (destinationReason) return { text: destinationReason, proposed: false };
	if (app.vault.getAbstractFileByPath(destination.path)) return { text: 'That path already exists.', proposed: false };
	const links: { source: string; destination: string }[] = [];
	const map = app.metadataCache.resolvedLinks;
	for (const source of Object.keys(map)) {
		const destinations = map[source] ?? {};
		for (const dest of Object.keys(destinations)) {
			if (!destinations[dest]) continue;
			links.push({ source, destination: dest });
		}
	}
	const count = incomingLinkCount(file.path, links, app.vault.configDir);
	const behind = onProposal({ kind: 'move', path: file.path, destination: destination.path, links: count });
	const lead = queuedPreviewLead(behind);
	const linked = count === 1 ? '1 note links to it.' : `${count} notes link to it.`;
	return {
		text: `${lead}A preview is waiting to move ${file.path} to ${destination.path}. ${linked} The user accepts or rejects it in the chat. The file is not moved yet.`,
		proposed: true,
	};
}

async function insertText(
	app: App,
	chatPath: string,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
): Promise<{ text: string; proposed: boolean }> {
	const rawPath = argString(args, 'path');
	const addition = argString(args, 'text');
	if (rawPath === null || !rawPath.trim()) return { text: 'Pass a path.', proposed: false };
	if (addition === null) return { text: 'Pass the text to insert.', proposed: false };
	const line = argLine(args);
	if (line === null) return { text: 'Pass a line number, starting at 1.', proposed: false };
	const located = locateVaultFile(app, chatPath, rawPath);
	if ('error' in located) return { text: located.error, proposed: false };
	const file = located.file;
	if (file.extension !== 'md') return { text: 'Decaf edits Markdown notes in the vault.', proposed: false };
	const blocked = leaveNoteReason(app, file, chatPath);
	if (blocked) return { text: blocked, proposed: false };
	const before = await noteText(app, file);
	const changed = insertAtLine(before, line, addition);
	if ('error' in changed) return { text: changed.error, proposed: false };
	const behind = onProposal({ kind: 'edit', path: file.path, oldString: changed.oldString, newString: changed.newString });
	const lead = queuedPreviewLead(behind);
	return {
		text: `${lead}A preview is waiting to insert text before line ${changed.line} in ${file.path}. The user accepts or rejects it in the chat. The note is not changed yet.`,
		proposed: true,
	};
}

async function appendNote(
	app: App,
	chatPath: string,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
): Promise<{ text: string; proposed: boolean }> {
	const rawPath = argString(args, 'path');
	const addition = argString(args, 'text');
	if (rawPath === null || !rawPath.trim()) return { text: 'Pass a path.', proposed: false };
	if (addition === null) return { text: 'Pass the text to append.', proposed: false };
	const located = locateVaultFile(app, chatPath, rawPath);
	if ('error' in located) return { text: located.error, proposed: false };
	const file = located.file;
	if (file.extension !== 'md') return { text: 'Decaf edits Markdown notes in the vault.', proposed: false };
	const blocked = leaveNoteReason(app, file, chatPath);
	if (blocked) return { text: blocked, proposed: false };
	const before = await noteText(app, file);
	const changed = appendNoteText(before, addition, argString(args, 'heading'));
	if ('error' in changed) return { text: changed.error, proposed: false };
	const behind = onProposal({ kind: 'append', path: file.path, where: changed.where, addition: normalizeNewlines(addition).trim(), before, after: changed.text });
	const lead = queuedPreviewLead(behind);
	return {
		text: `${lead}A preview is waiting to add text ${changed.where} in ${file.path}. The user accepts or rejects it in the chat. The note is not changed yet.`,
		proposed: true,
	};
}

function dailyNote(app: App): string {
	const today = todayDaily(app);
	if ('error' in today) return today.error;
	if (today.exists) return `Today's daily note is ${today.path}.`;
	return `Today's daily note would be ${today.path}. It is not created yet.`;
}

async function createDailyNote(
	app: App,
	chatPath: string,
	onProposal: (proposal: NoteProposal) => number,
): Promise<{ text: string; proposed: boolean }> {
	const today = todayDaily(app);
	if ('error' in today) return { text: today.error, proposed: false };
	if (today.exists) return { text: `Today's daily note already exists at ${today.path}.`, proposed: false };
	const dailyReason = existingNoteReason(app, today.path, chatPath);
	if (dailyReason) return { text: dailyReason, proposed: false };
	let content = '';
	let templateNote = '';
	if (today.template) {
		const template = templateFile(app, today.template);
		if (!template) templateNote = ` The template ${today.template} is missing, so the note is empty.`;
		else {
			try {
				content = normalizeNewlines(await app.vault.cachedRead(template));
			} catch {
				return { text: `The template ${today.template} could not be read.`, proposed: false };
			}
			if (isNewChat(content)) return { text: 'That template is a Decaf chat. Leave the chat note unchanged.', proposed: false };
			if (isNewRoot(content)) return { text: 'That template is a Decaf root. Leave the root note unchanged.', proposed: false };
		}
	}
	if (content.length > CONTEXT_LIMIT) return { text: 'That note is too long.', proposed: false };
	const behind = onProposal({ kind: 'create', path: today.path, content, place: 'tab' });
	const lead = queuedPreviewLead(behind);
	return {
		text: `${lead}A preview is waiting for today's daily note at ${today.path}.${templateNote} The user accepts or rejects it in the chat. The note is not created yet. Accept leaves it closed. Accept and Open opens it in a new tab. Undo does not remove the new note.`,
		proposed: true,
	};
}

function todayDaily(app: App): { path: string; exists: boolean; template: string } | { error: string } {
	const plugin = corePlugin(app, 'daily-notes');
	if (!plugin.enabled) return { error: 'Daily notes is off.' };
	if (!plugin.instance) return { error: 'Daily notes is enabled and has not loaded.' };
	const options = (plugin.instance as { options?: { format?: string; folder?: string; template?: string } }).options ?? {};
	const format = options.format?.trim() || 'YYYY-MM-DD';
	const folder = options.folder?.trim() || '';
	const named = dailyNotePath(folder, formatStamp(format), app.vault.configDir);
	if ('error' in named) return named;
	return {
		path: named.path,
		exists: app.vault.getAbstractFileByPath(named.path) instanceof TFile,
		template: options.template?.trim() || '',
	};
}

function templateFile(app: App, template: string): TFile | null {
	const cleaned = cleanNotePath(template);
	const direct = app.vault.getAbstractFileByPath(normalizePath(cleaned));
	if (direct instanceof TFile) return direct;
	if (!cleaned.toLowerCase().endsWith('.md')) {
		const withMd = app.vault.getAbstractFileByPath(normalizePath(`${cleaned}.md`));
		if (withMd instanceof TFile) return withMd;
	}
	return null;
}

function noteHeadings(app: App, chatPath: string, args: Record<string, unknown>): string {
	const rawPath = argString(args, 'path');
	if (rawPath === null || !rawPath.trim()) return 'Pass a path.';
	const located = locateVaultFile(app, chatPath, rawPath);
	if ('error' in located) return located.error;
	const file = located.file;
	if (file.extension !== 'md') return 'Pass a note.';
	const items = app.metadataCache.getFileCache(file)?.headings ?? [];
	const body = formatHeadings(items.map((item) => ({ level: item.level, heading: item.heading })));
	if (body === 'This note has no headings.') return body;
	return `Headings in ${file.path}:\n${body}`;
}

async function noteTasks(app: App, chatPath: string, args: Record<string, unknown>): Promise<string> {
	const rawPath = argString(args, 'path');
	if (rawPath === null || !rawPath.trim()) return 'Pass a path.';
	const located = locateVaultFile(app, chatPath, rawPath);
	if ('error' in located) return located.error;
	const file = located.file;
	if (file.extension !== 'md') return 'Pass a note.';
	const text = await noteText(app, file);
	const items = app.metadataCache.getFileCache(file)?.listItems ?? [];
	const marks: TaskMark[] = [];
	for (const item of items) {
		if (item.task === undefined) continue;
		marks.push({ line: item.position.start.line, mark: item.task });
	}
	const body = formatTasks(taskRows(text.split('\n'), marks));
	if (body === 'This note has no tasks.') return body;
	return `Tasks in ${file.path}:\n${body}`;
}

async function setTask(
	app: App,
	chatPath: string,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
): Promise<{ text: string; proposed: boolean }> {
	const rawPath = argString(args, 'path');
	const line = argLine(args);
	const done = argDone(args);
	if (rawPath === null || !rawPath.trim()) return { text: 'Pass a path.', proposed: false };
	if (line === null) return { text: 'Pass the line number from note_tasks.', proposed: false };
	if (done === null) return { text: 'Pass done as true or false.', proposed: false };
	const located = locateVaultFile(app, chatPath, rawPath);
	if ('error' in located) return { text: located.error, proposed: false };
	const file = located.file;
	if (file.extension !== 'md') return { text: 'Decaf edits Markdown notes in the vault.', proposed: false };
	const blocked = leaveNoteReason(app, file, chatPath);
	if (blocked) return { text: blocked, proposed: false };
	const before = await noteText(app, file);
	const source = before.split('\n')[line - 1];
	if (source === undefined) return { text: 'That line is not in the note.', proposed: false };
	const changed = setTaskLine(source, done);
	if ('error' in changed) return { text: changed.error, proposed: false };
	const edit = uniqueLineEdit(before, line, changed.text);
	if ('error' in edit) return { text: edit.error, proposed: false };
	const behind = onProposal({ kind: 'edit', path: file.path, oldString: edit.oldString, newString: edit.newString });
	const lead = queuedPreviewLead(behind);
	const action = done ? 'done' : 'open';
	return {
		text: `${lead}A preview is waiting for ${file.path}. It marks line ${line} ${action}. The user accepts or rejects it in the chat. The note is not changed yet.`,
		proposed: true,
	};
}

function argLine(args: Record<string, unknown>): number | null {
	const value = args.line;
	if (typeof value === 'number' && Number.isInteger(value) && value > 0) return value;
	if (typeof value === 'string' && /^\d+$/.test(value.trim())) {
		const parsed = Number(value.trim());
		return parsed > 0 ? parsed : null;
	}
	return null;
}

function argDone(args: Record<string, unknown>): boolean | null {
	const value = args.done;
	if (typeof value === 'boolean') return value;
	if (typeof value === 'string') {
		const text = value.trim().toLowerCase();
		if (text === 'true') return true;
		if (text === 'false') return false;
	}
	return null;
}

async function readBase(app: App, chatPath: string, args: Record<string, unknown>): Promise<string> {
	const rawPath = argString(args, 'path');
	if (rawPath === null || !rawPath.trim()) return 'Pass a path.';
	const located = locateVaultFile(app, chatPath, rawPath);
	if ('error' in located) return located.error;
	const file = located.file;
	if (file.extension !== 'base') return 'Pass a base file.';
	const text = normalizeNewlines(await app.vault.cachedRead(file));
	let data: unknown;
	try {
		data = parseYaml(text);
	} catch {
		data = null;
	}
	return formatBaseFile(data, text);
}

function proposeBase(
	app: App,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
): { text: string; proposed: boolean } {
	const rawPath = argString(args, 'path');
	const content = argString(args, 'content');
	if (rawPath === null || content === null) return { text: 'Pass path and content.', proposed: false };
	const named = baseCreatePath(rawPath, app.vault.configDir);
	if ('error' in named) return { text: named.error, proposed: false };
	const place = tabPlace(argString(args, 'place'));
	if (typeof place !== 'string') return { text: place.error, proposed: false };
	const body = normalizeNewlines(content);
	if (body.length > CONTEXT_LIMIT) return { text: 'That base is too long.', proposed: false };
	const parsed = yamlObject(body);
	if ('error' in parsed) return { text: parsed.error, proposed: false };
	if (app.vault.getAbstractFileByPath(named.path)) return { text: `${named.path} already exists. Call edit_base to change it.`, proposed: false };
	const behind = onProposal({ kind: 'create', path: named.path, content: body, place });
	const lead = queuedPreviewLead(behind);
	return {
		text: `${lead}A preview is waiting for a new base at ${named.path}. The user accepts or rejects it in the chat. The file is not created yet. Accept leaves it closed. Accept and Open opens it ${placeLabel(place)}. Describe the base in your reply.`,
		proposed: true,
	};
}

async function editBase(
	app: App,
	chatPath: string,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
): Promise<{ text: string; proposed: boolean }> {
	const rawPath = argString(args, 'path');
	const oldString = argString(args, 'old_string');
	const newString = argString(args, 'new_string');
	if (rawPath === null || oldString === null || newString === null) return { text: 'Pass path, old_string, and new_string.', proposed: false };
	const named = baseCreatePath(rawPath, app.vault.configDir);
	if ('error' in named) return { text: named.error, proposed: false };
	const located = locateVaultFile(app, chatPath, named.path);
	if ('error' in located) return { text: located.error === 'That note is missing.' ? 'That base is missing.' : located.error, proposed: false };
	const file = located.file;
	if (file.extension !== 'base') return { text: 'Pass a base file.', proposed: false };
	const old = normalizeNewlines(oldString);
	const next = normalizeNewlines(newString);
	if (!old) return { text: 'old_string is empty. Include the passage to replace.', proposed: false };
	if (old === next) return { text: 'old_string and new_string are the same.', proposed: false };
	const current = normalizeNewlines(await app.vault.cachedRead(file));
	const found = soleIndex(current, old);
	if ('error' in found) {
		if (found.error === 'missing') return { text: `That passage is not in ${file.path}. Read the base and pass the exact text.`, proposed: false };
		return { text: `That passage appears more than once in ${file.path}. Include more surrounding text so it matches once.`, proposed: false };
	}
	const updated = current.slice(0, found.index) + next + current.slice(found.index + old.length);
	const parsed = yamlObject(updated);
	if ('error' in parsed) {
		const text = parsed.error === 'That base is not valid YAML.' ? 'That change would not leave valid YAML.' : 'That change would not leave a YAML object.';
		return { text, proposed: false };
	}
	const behind = onProposal({ kind: 'edit', path: file.path, oldString: old, newString: next });
	const lead = queuedPreviewLead(behind);
	return {
		text: `${lead}A preview is waiting for ${file.path}. The user accepts or rejects it in the chat. The base is not changed yet. Describe the change in your reply.`,
		proposed: true,
	};
}

function yamlObject(text: string): { value: Record<string, unknown> } | { error: string } {
	let parsed: unknown;
	try {
		parsed = parseYaml(text);
	} catch {
		return { error: 'That base is not valid YAML.' };
	}
	if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { error: 'A base is a YAML object.' };
	return { value: parsed as Record<string, unknown> };
}

async function readCanvas(app: App, chatPath: string, args: Record<string, unknown>): Promise<string> {
	const rawPath = argString(args, 'path');
	if (rawPath === null || !rawPath.trim()) return 'Pass a path.';
	const located = locateVaultFile(app, chatPath, rawPath);
	if ('error' in located) return located.error;
	const file = located.file;
	if (file.extension !== 'canvas') return 'Pass a canvas file.';
	try {
		return formatCanvas(await app.vault.cachedRead(file));
	} catch {
		return 'That canvas could not be read.';
	}
}

function listBookmarks(app: App): string {
	const items = bookmarkItems(app);
	if ('error' in items) return items.error;
	return formatBookmarks(items.items);
}

function setBookmark(
	app: App,
	chatPath: string,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
): { text: string; proposed: boolean } {
	const rawPath = argString(args, 'path');
	if (rawPath === null || !rawPath.trim()) return { text: 'Pass a path.', proposed: false };
	const items = bookmarkItems(app);
	if ('error' in items) return { text: items.error, proposed: false };
	const target = bookmarkTarget(app, chatPath, rawPath);
	if ('error' in target) return { text: target.error, proposed: false };
	const remove = argFlag(args, 'remove', false);
	const present = hasBookmark(items.items, target.path);
	if (remove && !present) return { text: `${target.path} is not bookmarked.`, proposed: false };
	if (!remove && present) return { text: `${target.path} is already bookmarked.`, proposed: false };
	const behind = onProposal({ kind: 'bookmark', action: remove ? 'remove' : 'add', path: target.path, bookmarkType: target.bookmarkType });
	const lead = queuedPreviewLead(behind);
	const verb = remove ? 'remove the bookmark for' : 'bookmark';
	return {
		text: `${lead}A preview is waiting to ${verb} ${target.path}. The user accepts or rejects it in the chat. Bookmarks are not changed yet.`,
		proposed: true,
	};
}

function bookmarkItems(app: App): { items: BookmarkRecord[] } | { error: string } {
	const plugin = corePlugin(app, 'bookmarks');
	if (!plugin.enabled) return { error: 'Bookmarks is off.' };
	const instance = plugin.instance as { items?: unknown } | undefined;
	if (!instance || !Array.isArray(instance.items)) return { error: 'Bookmarks is enabled and has not loaded.' };
	return { items: instance.items as BookmarkRecord[] };
}

function bookmarkTarget(app: App, chatPath: string, raw: string): { path: string; bookmarkType: 'file' | 'folder' } | { error: string } {
	const cleaned = cleanNotePath(raw);
	if (!cleaned) return { error: 'Name a note.' };
	const direct = app.vault.getAbstractFileByPath(normalizePath(cleaned));
	if (direct instanceof TFolder) return { path: direct.path, bookmarkType: 'folder' };
	if (direct instanceof TFile) return { path: direct.path, bookmarkType: 'file' };
	const located = locateVaultFile(app, chatPath, raw);
	if ('error' in located) return located;
	return { path: located.file.path, bookmarkType: 'file' };
}

function proposePdf(
	app: App,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
): { text: string; proposed: boolean } {
	const url = argString(args, 'url');
	const rawPath = argString(args, 'path');
	if (url === null || !url.trim()) return { text: 'Pass a url.', proposed: false };
	if (rawPath === null || !rawPath.trim()) return { text: 'Pass a path.', proposed: false };
	const parsed = publicUrl(url);
	if (!parsed.ok) return { text: parsed.error, proposed: false };
	const named = pdfSavePath(rawPath, app.vault.configDir);
	if ('error' in named) return { text: named.error, proposed: false };
	if (app.vault.getAbstractFileByPath(named.path)) return { text: `${named.path} already exists.`, proposed: false };
	const behind = onProposal({ kind: 'pdf', path: named.path, url: parsed.url });
	const lead = queuedPreviewLead(behind);
	return {
		text: `${lead}A preview is waiting to save a PDF at ${named.path}. The user accepts or rejects it in the chat. The file is not saved yet.`,
		proposed: true,
	};
}

function proposeCreate(
	app: App,
	chatPath: string,
	args: Record<string, unknown>,
	onProposal: (proposal: NoteProposal) => number,
): { text: string; proposed: boolean } {
	const rawPath = argString(args, 'path');
	const content = argString(args, 'content');
	if (rawPath === null || content === null) return { text: 'Pass path and content.', proposed: false };
	const named = noteCreatePath(rawPath, app.vault.configDir);
	if ('error' in named) return { text: named.error, proposed: false };
	const place = tabPlace(argString(args, 'place'));
	if (typeof place !== 'string') return { text: place.error, proposed: false };
	const body = normalizeNewlines(content);
	if (body.length > CONTEXT_LIMIT) return { text: 'That note is too long.', proposed: false };
	const drafted = draftedNoteReason(body);
	if (drafted) return { text: drafted, proposed: false };
	const createReason = existingNoteReason(app, named.path, chatPath);
	if (createReason) return { text: createReason, proposed: false };
	if (app.vault.getAbstractFileByPath(named.path)) return { text: `${named.path} already exists. Call open_tab to show it, or propose_edit to change it.`, proposed: false };
	const behind = onProposal({ kind: 'create', path: named.path, content: body, place });
	const lead = queuedPreviewLead(behind);
	return {
		text: `${lead}A preview is waiting for a new note at ${named.path}. The user accepts or rejects it in the chat. The note is not created yet. Accept leaves it closed. Accept and Open opens it ${placeLabel(place)}. Describe the note in your reply.`,
		proposed: true,
	};
}

async function proposeProjectCreate(app: App, args: Record<string, unknown>, onProposal: (proposal: NoteProposal) => number): Promise<{ text: string; proposed: boolean }> {
	const name = argString(args, 'name')?.trim() ?? '';
	if (!name) return { text: 'Pass a project name.', proposed: false };
	const body = argString(args, 'content') ?? '';
	let plan: { path: string; folder: string | null };
	try {
		plan = planProjectCreate(app, name);
	} catch (error) {
		return { text: error instanceof Error ? error.message : 'That project could not be planned.', proposed: false };
	}
	const behind = onProposal({ kind: 'project', action: 'create', path: plan.path, name, folder: plan.folder, content: body, preview: plan.folder ? `${plan.folder}\n${plan.path}` : plan.path });
	const lead = queuedPreviewLead(behind);
	return { text: `${lead}A preview is waiting to create the project ${plan.path}. The user accepts or rejects it in the chat. The note is not created yet.`, proposed: true };
}

async function proposeProjectAdopt(app: App, chatPath: string, args: Record<string, unknown>, onProposal: (proposal: NoteProposal) => number): Promise<{ text: string; proposed: boolean }> {
	const rawPath = argString(args, 'path');
	if (rawPath === null || !rawPath.trim()) return { text: 'Pass a path.', proposed: false };
	const located = locateVaultFile(app, chatPath, rawPath);
	if ('error' in located) return { text: located.error, proposed: false };
	const markdown = await noteText(app, located.file);
	const marked = alreadyMarkedReason(markdown);
	if (marked) return { text: marked, proposed: false };
	const behind = onProposal({ kind: 'project', action: 'adopt', path: located.file.path, name: located.file.basename, folder: null, content: '', preview: located.file.path });
	const lead = queuedPreviewLead(behind);
	return { text: `${lead}A preview is waiting to make ${located.file.path} a project. The user accepts or rejects it in the chat. The note is not changed yet.`, proposed: true };
}

async function proposeChatProject(app: App, chatPath: string, args: Record<string, unknown>, onProposal: (proposal: NoteProposal) => number): Promise<{ text: string; proposed: boolean }> {
	const rawChat = argString(args, 'path')?.trim() || chatPath;
	const located = locateVaultFile(app, chatPath, rawChat);
	if ('error' in located) return { text: located.error, proposed: false };
	if (!isDecafChatFile(app, located.file)) return { text: 'That note is not a Decaf chat.', proposed: false };
	const before = await noteText(app, located.file);
	const rawProject = argString(args, 'project');
	const clear = rawProject === null || !rawProject.trim() || rawProject.trim().toLowerCase() === 'none';
	let projectPath: string | null = null;
	let after = setChatProject(before, null);
	let move = false;
	if (!clear) {
		const project = locateVaultFile(app, chatPath, rawProject ?? '');
		if ('error' in project) return { text: project.error, proposed: false };
		if (!isDecafProjectFile(app, project.file)) return { text: 'That note is not a Decaf project.', proposed: false };
		projectPath = project.file.path;
		const link = app.metadataCache.fileToLinktext(project.file, located.file.path);
		after = setChatProject(before, link || project.file.basename);
		move = argFlag(args, 'move', false) && projectFolderForChat(app, project.file) !== null;
	}
	const behind = onProposal({ kind: 'chat-project', path: located.file.path, projectPath, move, before, after });
	const lead = queuedPreviewLead(behind);
	const action = clear ? `leave ${located.file.path} with no project` : `file ${located.file.path} in ${projectPath}`;
	return { text: `${lead}A preview is waiting to ${action}. The user accepts or rejects it in the chat. The chat is not changed yet.`, proposed: true };
}

async function openTab(app: App, chatPath: string, anchor: WorkspaceLeaf, args: Record<string, unknown>): Promise<string> {
	const rawPath = argString(args, 'path');
	if (rawPath === null || !rawPath.trim()) return 'Pass a path.';
	const located = locateVaultFile(app, chatPath, rawPath);
	if ('error' in located) return located.error;
	const place = tabPlace(argString(args, 'place'));
	if (typeof place !== 'string') return place.error;
	const result = await openVaultFile(app, anchor, located.file, place);
	if (result === 'already') return `Already open: ${located.file.path}.`;
	return `Opened ${located.file.path} ${placeLabel(place)}. The chat keeps focus.`;
}

function placeLabel(place: 'left' | 'right' | 'tab'): string {
	if (place === 'left') return 'to the left of this chat';
	if (place === 'right') return 'to the right of this chat';
	return 'in a new tab';
}

function isNewChat(content: string): boolean {
	return frontmatterKind(content) === 'chat';
}

function isNewRoot(content: string): boolean {
	return frontmatterKind(content) === 'root';
}

function draftedNoteReason(content: string): string | null {
	const kind = frontmatterKind(content);
	if (kind === 'chat') return 'That note is a Decaf chat. Leave the chat note unchanged.';
	if (kind === 'root') return 'That file is a Decaf root. Leave the root note unchanged.';
	if (kind === 'project') return 'That note is a Decaf project. Use create_project.';
	return null;
}

function skipVaultList(app: App, file: TFile): boolean {
	return isDecafChatFile(app, file) || isDecafRootFile(app, file) || isDecafProjectFile(app, file);
}

function existingNoteReason(app: App, filePath: string, chatPath: string): string | null {
	if (filePath === chatPath) return 'That file is a Decaf chat. Leave the chat note unchanged.';
	const file = app.vault.getAbstractFileByPath(filePath);
	if (!(file instanceof TFile)) return null;
	return leaveNoteReason(app, file, chatPath);
}

function frontmatterKind(content: string): string | null {
	const match = /^---\n([\s\S]*?)\n---/.exec(content.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n'));
	const line = match?.[1]?.split('\n').find((item) => /^decaf\s*:/.test(item));
	if (!line) return null;
	const value = line.slice(line.indexOf(':') + 1).trim();
	return value || null;
}

function locateNote(app: App, chatPath: string, args: Record<string, unknown>): TFile | string {
	const notePath = argString(args, 'path');
	if (notePath === null || !notePath.trim()) return 'Pass a path.';
	const located = locateVaultFile(app, chatPath, notePath);
	if ('error' in located) return located.error;
	if (located.file.extension !== 'md') return 'Links are kept for Markdown notes.';
	return located.file;
}

async function readOutsideFile(
	absoluteRaw: string,
	allowedRoots: readonly string[],
	heading: string | null,
	page: number | null,
	rules: readonly PermissionRule[],
	ask: (prompt: PermissionPrompt) => Promise<PermissionVerdict>,
	includeChildren = true,
): Promise<string> {
	const absolute = path.resolve(absoluteRaw);
	const decision = decidePath(rules, absolute, allowedRoots);
	if (decision === 'deny') return 'Decaf denied that path.';
	if (decision === 'ask') {
		const answer = await ask({
			kind: 'path',
			subject: absolute,
			detail: 'Allow reads this file once. A rule in Decaf settings skips this prompt next time.',
		});
		if (answer === 'stopped') return 'Stopped.';
		if (answer !== 'allow') return 'The user denied that path.';
	}
	let real: string;
	try {
		real = await realpath(absolute);
	} catch {
		return 'That file is missing.';
	}
	const again = decidePath(rules, real, allowedRoots);
	if (again === 'deny') return 'Decaf denied that path.';
	if (again !== 'allow' && normalizePermissionPath(real) !== normalizePermissionPath(absolute)) return 'That path is outside the paths Decaf may read.';
	return readDiskFile(real, heading, page, includeChildren);
}

async function readDiskFile(realTarget: string, heading: string | null, page: number | null, includeChildren = true): Promise<string> {
	const info = await lstat(realTarget).catch(() => null);
	if (!info) return 'That file is missing.';
	if (info.isDirectory()) return 'That path is a folder.';
	if (!info.isFile()) return 'That path is not a file.';
	if (info.size > FILE_LIMIT) return 'That file is too large to read whole.';
	const extension = path.extname(realTarget).slice(1).toLowerCase();
	if (extension === 'pdf') return readPdfBytes(await fileBytes(realTarget), heading, page);
	if (BINARY_EXT.has(extension)) return `Decaf reads text. That file is a ${extension} file.`;
	const bytes = await readFile(realTarget);
	if (bytes.includes(0)) return 'That file is not text.';
	return formatRead(normalizeNewlines(bytes.toString('utf8')), heading?.trim() ? heading : null, false, CONTEXT_LIMIT, includeChildren);
}

async function gateDomain(
	url: string | null,
	rules: readonly PermissionRule[],
	ask: (prompt: PermissionPrompt) => Promise<PermissionVerdict>,
): Promise<string | null> {
	if (url === null || !url.trim()) return null;
	const parsed = publicUrl(url);
	if (!parsed.ok) return parsed.error;
	const decision = decideDomain(rules, parsed.hostname);
	if (decision === 'deny') return `Decaf denied ${parsed.hostname}.`;
	if (decision === 'allow') return null;
	const answer = await ask({
		kind: 'domain',
		subject: parsed.hostname,
		detail: `Fetch ${parsed.url}. Allow reads it once. A rule in Decaf settings skips this prompt next time.`,
	});
	if (answer === 'stopped') return 'Stopped.';
	if (answer !== 'allow') return `The user denied ${parsed.hostname}.`;
	return null;
}

async function runCommandTool(
	app: App,
	roots: ToolRoot[],
	args: Record<string, unknown>,
	rules: readonly PermissionRule[],
	ask: (prompt: PermissionPrompt) => Promise<PermissionVerdict>,
	whenStopped?: () => Promise<void>,
	isStopped?: () => boolean,
): Promise<string> {
	const command = argString(args, 'command');
	if (command === null) return 'Pass a command.';
	const text = command.trim();
	if (!text) return 'Pass a command.';
	if (text.length > 4000) return 'That command is too long.';
	const danger = dangerousCommandReason(text);
	if (danger) return danger;
	const cwd = commandCwd(app, roots, argString(args, 'root')?.trim() ?? '');
	if ('error' in cwd) return cwd.error;
	if (deniedAbsolute(rules, cwd.path, [cwd.path])) return 'Decaf denied that path.';
	const decision = decideCommand(rules, text);
	if (decision === 'deny') return 'Decaf denied that command.';
	if (decision === 'ask') {
		const answer = await ask({
			kind: 'command',
			subject: text,
			detail: `Starts in ${cwd.path}. Allow runs it once. A rule in Decaf settings skips this prompt next time.`,
		});
		if (answer === 'stopped') return 'Stopped.';
		if (answer !== 'allow') return 'The user denied that command.';
	}
	if (isStopped?.()) return 'Stopped.';
	return runProcess(text, cwd.path, undefined, whenStopped?.());
}

function commandCwd(app: App, roots: ToolRoot[], rootId: string): { path: string } | { error: string } {
	if (!rootId || rootId === 'vault') {
		const vault = vaultBasePath(app);
		if (!vault) return { error: 'The vault has no folder on this computer.' };
		return { path: vault };
	}
	const root = roots.find((item) => item.id === rootId);
	if (!root) return { error: `This chat has no root named "${rootId}".` };
	if (root.problem) return { error: root.problem };
	if (!root.path) return { error: `The root "${rootId}" has no folder on this computer.` };
	return { path: root.path };
}

function deniedNamedPath(app: App, rules: readonly PermissionRule[], raw: string): string | null {
	const cleaned = cleanNotePath(raw);
	if (!cleaned) return null;
	const absolute = isAbsolutePath(cleaned) ? path.resolve(cleaned) : vaultFileAbsolute(app, cleaned);
	return deniedAbsolute(rules, absolute, vaultRoots(app));
}

function deniedAbsolute(rules: readonly PermissionRule[], absolute: string, allowedRoots: readonly string[]): string | null {
	if (!absolute) return null;
	return decidePath(rules, absolute, allowedRoots) === 'deny' ? 'Decaf denied that path.' : null;
}

function vaultRoots(app: App): string[] {
	const vault = vaultBasePath(app);
	return vault ? [vault] : [];
}

function allowedRootPaths(app: App, roots: ToolRoot[]): string[] {
	return [...vaultRoots(app), ...roots.flatMap((root) => root.path ? [root.path] : [])];
}

function vaultFileAbsolute(app: App, relative: string): string {
	const vault = vaultBasePath(app);
	return vault ? path.resolve(vault, relative) : relative;
}

function insideVault(app: App, absoluteRaw: string): boolean {
	const vault = vaultBasePath(app);
	if (!vault) return false;
	const relative = path.relative(vault, path.resolve(absoluteRaw));
	return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}

function isAbsolutePath(value: string): boolean {
	return path.win32.isAbsolute(value) || path.posix.isAbsolute(value);
}

function hitPath(hit: string): string {
	const mark = hit.indexOf(':');
	return mark < 0 ? hit : hit.slice(0, mark);
}

function locateVaultFile(app: App, chatPath: string, raw: string): { file: TFile } | { error: string } {
	const cleaned = cleanNotePath(raw);
	if (!cleaned) return { error: 'Name a note.' };
	if (path.isAbsolute(cleaned)) {
		const vault = vaultBasePath(app);
		if (!vault) return { error: 'That path is outside the vault.' };
		const relative = path.relative(vault, path.resolve(cleaned));
		if (relative.startsWith('..') || path.isAbsolute(relative)) return { error: 'That path is outside the vault.' };
		const file = fileByPath(app, chatPath, relative.split(path.sep).join('/'));
		return file ? { file } : { error: 'That note is missing.' };
	}
	const file = fileByPath(app, chatPath, cleaned);
	return file ? { file } : { error: 'That note is missing.' };
}

function fileByPath(app: App, chatPath: string, relative: string): TFile | null {
	const normalized = normalizePath(relative);
	const direct = app.vault.getAbstractFileByPath(normalized);
	if (direct instanceof TFile) return direct;
	if (!normalized.toLowerCase().endsWith('.md')) {
		const withMd = app.vault.getAbstractFileByPath(normalizePath(`${normalized}.md`));
		if (withMd instanceof TFile) return withMd;
	}
	return app.metadataCache.getFirstLinkpathDest(normalized.replace(/\.md$/i, ''), chatPath);
}

async function noteText(app: App, file: TFile): Promise<string> {
	let value: string | null = null;
	app.workspace.iterateAllLeaves((leaf) => {
		if (value !== null || leaf.isDeferred) return;
		const view = leaf.view;
		if (view instanceof MarkdownView && view.file?.path === file.path) {
			try {
				value = view.editor.getValue();
			} catch {
				value = null;
			}
		}
	});
	if (value !== null) return normalizeNewlines(value);
	const live = liveNoteText(app, file);
	if (live !== null) return normalizeNewlines(live);
	return normalizeNewlines(await app.vault.cachedRead(file));
}

async function toolRoots(app: App, markdown: string, sourcePath: string): Promise<ToolRoot[]> {
	const machine = machineName(app.loadLocalStorage(MACHINE_KEY));
	const vault = vaultBasePath(app);
	const project = await projectMarkdownsForChat(app, markdown, sourcePath);
	const extra = extraRootsForChat(app, markdown, project, sourcePath, machine, vault);
	if ('error' in extra) return [];
	return extra.roots.filter((root) => root.id.length > 0).map((root) => ({
		id: root.id,
		path: root.problem ? null : root.folder,
		problem: root.problem ?? root.pathProblem,
	}));
}

async function codeProjectTool(
	app: App,
	chatPath: string,
	markdown: string,
	settings: DecafSettings,
	args: Record<string, unknown>,
	rules: readonly PermissionRule[],
): Promise<string> {
	const located = await locateCodeRoot(app, markdown, settings, chatPath, argString(args, 'root')?.trim() ?? '');
	if ('error' in located) return located.error;
	const rootReal = await realpath(located.folder).catch(() => '');
	if (!rootReal) return 'That root folder is missing.';
	if (deniedAbsolute(rules, rootReal, [rootReal])) return 'Decaf denied that path.';
	const files = await readProjectFiles(rootReal);
	if ('error' in files) return files.error;
	const read = readCodeProject(files);
	if ('error' in read) return read.error;
	return formatCodeProject(read);
}

async function codeDiagnoseTool(
	app: App,
	chatPath: string,
	markdown: string,
	settings: DecafSettings,
	args: Record<string, unknown>,
	rules: readonly PermissionRule[],
	whenStopped?: () => Promise<void>,
	isStopped?: () => boolean,
): Promise<string> {
	const located = await locateCodeRoot(app, markdown, settings, chatPath, argString(args, 'root')?.trim() ?? '');
	if ('error' in located) return located.error;
	const rootReal = await realpath(located.folder).catch(() => '');
	if (!rootReal) return 'That root folder is missing.';
	if (deniedAbsolute(rules, rootReal, [rootReal])) return 'Decaf denied that path.';
	const pathArg = argString(args, 'path')?.trim() ?? '';
	let filter = '';
	if (pathArg) {
		const problem = relativeFileProblem(pathArg);
		if (problem) return problem;
		const placed = await placeInRoot(rootReal, pathArg);
		if ('error' in placed) return placed.error;
		const info = await lstat(placed.absolute).catch(() => null);
		if (!info) return 'That file is missing.';
		if (deniedAbsolute(rules, placed.absolute, [rootReal])) return 'Decaf denied that path.';
		filter = pathArg.split(/[\\/]+/).join('/');
	}
	const files = await readProjectFiles(rootReal);
	if ('error' in files) return files.error;
	const read = readCodeProject(files);
	if ('error' in read) return read.error;
	const check = read.project.check;
	if (!check) return 'This project has no check command.';
	const shown = commandText(check);
	const danger = dangerousCommandReason(shown);
	if (danger) return danger;
	if (rules.some((rule) => rule.kind === 'command' && rule.effect === 'deny' && commandMatches(rule.pattern, shown))) return 'Decaf denied that command.';
	if (isStopped?.()) return 'Stopped.';
	const result = await runArgv(check.program, check.args, rootReal, { whenStopped: whenStopped?.() });
	if (result.error === 'stopped') return 'Stopped.';
	if (result.error === 'timeout') return 'The command timed out.';
	if (result.error === 'start') return 'That program could not start.';
	const ignoreCase = process.platform === 'win32';
	const parsed = parseDiagnostics(result.output).map((item) => ({ ...item, file: diagnosticFile(item.file, rootReal) }));
	const items = filter ? parsed.filter((item) => sameCodePath(item.file, filter, ignoreCase)) : parsed;
	if (items.length === 0) {
		if (result.status === 0 && parsed.length === 0) return `${shown}\nNo problems.`;
		if (parsed.length > 0) return `${shown}\nNo problems in that path.`;
		const output = result.output.trim();
		const status = result.status === null ? 'unknown' : String(result.status);
		return output ? `${shown}\nexit ${status}\n${output}` : `${shown}\nexit ${status}\n(no output)`;
	}
	return `${shown}\n${formatDiagnostics(items)}`;
}

async function codeFormatTool(
	app: App,
	chatPath: string,
	markdown: string,
	settings: DecafSettings,
	args: Record<string, unknown>,
	rules: readonly PermissionRule[],
	onProposal: (proposal: NoteProposal) => number,
	whenStopped?: () => Promise<void>,
	isStopped?: () => boolean,
): Promise<string> {
	const located = await locateCodeRoot(app, markdown, settings, chatPath, argString(args, 'root')?.trim() ?? '');
	if ('error' in located) return located.error;
	if (located.writes === 'refuse') return 'This root refuses Decaf file saves.';
	const rootReal = await realpath(located.folder).catch(() => '');
	if (!rootReal) return 'That root folder is missing.';
	if (deniedAbsolute(rules, rootReal, [rootReal])) return 'Decaf denied that path.';
	const relative = typeof args.path === 'string' ? args.path : '';
	const problem = relativeFileProblem(relative);
	if (problem) return problem;
	const placed = await placeInRoot(rootReal, relative);
	if ('error' in placed) return placed.error;
	const info = await lstat(placed.absolute).catch(() => null);
	if (!info) return 'That file is missing.';
	if (!info.isFile()) return 'That path is not a file.';
	if (info.size > 1_000_000) return 'That file is too long.';
	if (deniedAbsolute(rules, placed.absolute, [rootReal])) return 'Decaf denied that path.';
	const bytes = await readFile(placed.absolute);
	if (bytes.includes(0)) return 'That file is not text.';
	const current = bytes.toString('utf8');
	const files = await readProjectFiles(rootReal);
	if ('error' in files) return files.error;
	const read = readCodeProject(files);
	if ('error' in read) return read.error;
	const format = read.project.format;
	if (!format) return 'This project has no single-file formatter.';
	const launch = await formatterLaunch(rootReal, format, relative);
	const shown = commandText({ program: launch.program, args: launch.args });
	const danger = dangerousCommandReason(shown);
	if (danger) return danger;
	if (rules.some((rule) => rule.kind === 'command' && rule.effect === 'deny' && (commandMatches(rule.pattern, shown) || commandMatches(rule.pattern, format.label)))) return 'Decaf denied that command.';
	if (isStopped?.()) return 'Stopped.';
	const result = await runArgv(launch.program, launch.args, rootReal, {
		stdin: format.mode === 'stdin' ? current : undefined,
		maxOutput: 1_000_000,
		whenStopped: whenStopped?.(),
	});
	if (result.error === 'stopped') return 'Stopped.';
	if (result.error === 'timeout') return 'The command timed out.';
	if (result.error === 'start') return 'That program could not start.';
	if (result.truncated) return 'The formatter output was too long.';
	if (result.status !== 0) {
		const detail = result.stderr || result.stdout.trim();
		return detail ? `${format.label}\n${detail}` : `${format.label}\nThe formatter failed.`;
	}
	const formatted = result.stdout;
	if (!formatted && current) return 'The formatter returned nothing.';
	if (formatted === current) return 'That file is already formatted.';
	const proposal: FileWrite = {
		kind: 'file',
		title: `Format ${relative}`,
		body: 'This formats one source file and does not commit.',
		note: 'Accept writes this file. Undo does not remove it, and this does not commit.',
		preview: previewFileText(formatted),
		rootFolder: located.folder,
		relative,
		before: current,
		after: formatted,
		hunks: null,
	};
	const behind = onProposal(proposal);
	return `${queuedPreviewLead(behind)}A preview is waiting to format ${relative}. The file is not written yet.`;
}

async function formatterLaunch(rootReal: string, format: CodeFormat, relative: string): Promise<{ program: string; args: string[] }> {
	const local = await localFormatter(rootReal, format);
	if (local) return { program: local.program, args: [...local.args, relative, ...format.trailing] };
	return { program: format.program, args: formatArgv(format, relative) };
}

async function localFormatter(rootReal: string, format: CodeFormat): Promise<{ program: string; args: string[] } | null> {
	const parsed = npxPackage(format);
	if (!parsed) return null;
	const packageDir = path.join(rootReal, 'node_modules', ...parsed.name.split('/'));
	const manifest = await realpath(path.join(packageDir, 'package.json')).catch(() => '');
	if (!manifest || !resolveInside(rootReal, manifest)) return null;
	const bytes = await readFile(manifest).catch(() => null);
	if (!bytes || bytes.includes(0)) return null;
	const relativeBin = nodeBinPath(bytes.toString('utf8'), parsed.command);
	if (!relativeBin) return null;
	const bin = await existingTool(rootReal, path.join(packageDir, relativeBin));
	if (!bin) return null;
	if (/\.(?:js|cjs|mjs)$/i.test(bin)) return { program: 'node', args: [bin, ...parsed.flags] };
	return { program: bin, args: [...parsed.flags] };
}

async function existingTool(rootReal: string, absolute: string): Promise<string | null> {
	const candidates = [absolute];
	if (process.platform === 'win32' && !absolute.toLowerCase().endsWith('.exe')) candidates.push(`${absolute}.exe`);
	for (const candidate of candidates) {
		const real = await realpath(candidate).catch(() => '');
		if (!real || !resolveInside(rootReal, real)) continue;
		const info = await lstat(real).catch(() => null);
		if (info?.isFile()) return real;
	}
	return null;
}

async function codeTestTool(
	app: App,
	chatPath: string,
	markdown: string,
	settings: DecafSettings,
	args: Record<string, unknown>,
	rules: readonly PermissionRule[],
	ask: (prompt: PermissionPrompt) => Promise<PermissionVerdict>,
	whenStopped?: () => Promise<void>,
	isStopped?: () => boolean,
): Promise<string> {
	const located = await locateCodeRoot(app, markdown, settings, chatPath, argString(args, 'root')?.trim() ?? '');
	if ('error' in located) return located.error;
	const rootReal = await realpath(located.folder).catch(() => '');
	if (!rootReal) return 'That root folder is missing.';
	if (deniedAbsolute(rules, rootReal, [rootReal])) return 'Decaf denied that path.';
	const files = await readProjectFiles(rootReal);
	if ('error' in files) return files.error;
	const read = readCodeProject(files);
	if ('error' in read) return read.error;
	const command = testCommand(read.project, argString(args, 'target')?.trim() ?? '');
	if ('error' in command) return command.error;
	const shown = commandText(command);
	const danger = dangerousCommandReason(shown);
	if (danger) return danger;
	const decision = decideCommand(rules, shown);
	if (decision === 'deny') return 'Decaf denied that command.';
	if (decision === 'ask') {
		const answer = await ask({
			kind: 'command',
			subject: shown,
			detail: `Starts in ${rootReal}. Allow runs it once. A rule in Decaf settings skips this prompt next time.`,
		});
		if (answer === 'stopped') return 'Stopped.';
		if (answer !== 'allow') return 'The user denied that command.';
	}
	if (isStopped?.()) return 'Stopped.';
	const result = await runArgv(command.program, command.args, rootReal, { maxOutput: 1_000_000, whenStopped: whenStopped?.() });
	if (result.error === 'stopped') return 'Stopped.';
	if (result.error === 'timeout') return 'The command timed out.';
	if (result.error === 'start') return 'That program could not start.';
	return formatTestResult(shown, result.status, result.output);
}

async function locateCodeRoot(app: App, markdown: string, settings: DecafSettings, chatPath: string, rootId: string): Promise<{ folder: string; writes: 'allow' | 'refuse' } | { error: string }> {
	if (!rootId) return { error: 'Pass a root.' };
	if (rootId === 'vault') return { error: 'The running vault is not a code root.' };
	const loaded = await loadGitRoots(app, markdown, settings, chatPath);
	if ('error' in loaded) return loaded;
	const record = loaded.roots.find((item) => item.id === rootId);
	if (!record) return { error: `This chat has no root named "${rootId}".` };
	if (record.problem) return { error: record.problem };
	if (!record.folder) return { error: record.pathProblem ?? `The root "${rootId}" has no folder on this computer.` };
	if (record.type !== 'code') return { error: 'This root is not code.' };
	return { folder: record.folder, writes: record.writes };
}

async function readProjectFiles(rootReal: string): Promise<Record<string, string> | { error: string }> {
	const files: Record<string, string> = {};
	for (const name of CODE_PROJECT_FILES) {
		const absolute = path.join(rootReal, name);
		const real = await realpath(absolute).catch(() => '');
		if (!real) continue;
		if (!resolveInside(rootReal, real)) return { error: `${name} points outside the root.` };
		const info = await lstat(real).catch(() => null);
		if (!info?.isFile()) continue;
		if (name === 'tsconfig.json') {
			files[name] = '';
			continue;
		}
		if (info.size > 1_000_000) return { error: `${name} is too long.` };
		const bytes = await readFile(real).catch(() => null);
		if (!bytes) return { error: `${name} could not be read.` };
		if (bytes.includes(0)) return { error: `${name} is not text.` };
		files[name] = bytes.toString('utf8');
	}
	return files;
}

async function writeRootFile(
	name: string,
	app: App,
	chatPath: string,
	markdown: string,
	settings: DecafSettings,
	args: Record<string, unknown>,
	rules: readonly PermissionRule[],
	onProposal: (proposal: NoteProposal) => number,
): Promise<string> {
	const rootId = argString(args, 'root')?.trim() ?? '';
	if (!rootId) return 'Pass a root.';
	if (rootId === 'vault') return 'The running vault uses create_note and propose_edit.';
	const loaded = await loadGitRoots(app, markdown, settings, chatPath);
	if ('error' in loaded) return loaded.error;
	const record = loaded.roots.find((item) => item.id === rootId);
	if (!record) return `This chat has no root named "${rootId}".`;
	if (record.problem) return record.problem;
	if (!record.folder) return record.pathProblem ?? `The root "${rootId}" has no folder on this computer.`;
	if (name === 'write_code' && record.type !== 'code') return 'This root is not code. Use write_file.';
	if (name === 'write_file' && record.type === 'code') return 'This root is code. Use write_code.';
	if (record.writes === 'refuse') return 'This root refuses Decaf file saves.';
	const relative = typeof args.path === 'string' ? args.path : '';
	const placed = await placeInRoot(record.folder, relative);
	if ('error' in placed) return placed.error;
	const rootReal = await realpath(record.folder).catch(() => record.folder ?? '');
	if (deniedAbsolute(rules, placed.absolute, [rootReal])) return 'Decaf denied that path.';
	if (args.text !== undefined && typeof args.text !== 'string') return 'Pass text.';
	const text = typeof args.text === 'string' ? normalizeNewlines(args.text) : null;
	const hunks = readHunkList(args.hunks);
	if (hunks && 'error' in hunks) return hunks.error;
	const info = await lstat(placed.absolute).catch(() => null);
	if (info && !info.isFile()) return 'That path is not a file.';
	const exists = Boolean(info?.isFile());
	let current = '';
	if (exists) {
		const bytes = await readFile(placed.absolute);
		if (bytes.includes(0)) return 'That file is not text.';
		current = normalizeNewlines(bytes.toString('utf8'));
	}
	const planned = planRootWrite({ exists, current, text, hunks, relative });
	if ('error' in planned) return planned.error;
	const source = name === 'write_code';
	const proposal: FileWrite = {
		kind: 'file',
		title: source ? `Write source ${relative}` : `Write ${relative}`,
		body: source ? 'This writes source in a code root and does not commit.' : 'This writes a text file and does not commit.',
		note: 'Accept writes this file. Undo does not remove it, and this does not commit.',
		preview: previewFileText(planned.after),
		rootFolder: record.folder,
		relative,
		before: exists ? current : null,
		after: planned.after,
		hunks: planned.hunks,
	};
	const behind = onProposal(proposal);
	return `${queuedPreviewLead(behind)}A preview is waiting to write ${relative}. The file is not written yet.`;
}
