// Draws the root Git tab with Obsidian buttons, pulldowns, and checkboxes.

import { askConfirm, askRemote, askTag, askText } from './confirm';
import {
	addGitRemote,
	applyGitHunk,
	commitGitClient,
	commitGitVariant,
	createGitBranch,
	deleteGitBranch,
	deleteGitFile,
	discardGitFile,
	discardGitPaths,
	fetchGitClient,
	fetchGitRemote,
	findGitLogHits,
	loadGitBranches,
	loadGitClient,
	loadGitFiles,
	loadGitLog,
	loadGitRemotes,
	loadGitTags,
	pruneGitRemote,
	pullGitClient,
	pushGitClient,
	pushGitTag,
	readGitClientBlame,
	readGitClientDiff,
	readGitClientShow,
	readGitFilesBlame,
	readGitFilesContent,
	readGitFilesDiff,
	readGitFilesHistory,
	renameGitFile,
	readGitLogDetail,
	readGitLogRangeDiff,
	removeGitRemote,
	renameGitBranch,
	renameGitRemote,
	runGitClientMore,
	runGitClientRead,
	setGitRemoteUrl,
	stageGitPaths,
	checkoutGitTag,
	createGitTag,
	deleteGitTag,
	switchGitBranch,
	switchGitRemoteBranch,
	unstageGitPaths,
	usualGitRemote,
	type GitClientSnapshot,
	type GitLogLoad,
} from './git-client';
import { GIT_BRANCH_LOG_LIMIT, formatGitBranchDistance, gitBranchCreateStart, type GitBranchGroups, type GitBranchRef } from './git-branches';
import { gitRemoteDefaultSelection, gitRemoteNamed, type GitRemoteRef } from './git-remotes';
import { GIT_TAG_DIR_KEY, GIT_TAG_SORT_KEY, formatGitTagDate, gitTagDefaultDir, gitTagDefaultSelection, gitTagDir, gitTagNameWidth, gitTagNamed, gitTagSort, sortGitTags, type GitTagDir, type GitTagRef, type GitTagSort } from './git-tags';
import {
	filterGitFilesTree,
	gitFilesBlameAuthorChars,
	gitFilesCutNote,
	gitFilesDiffOther,
	gitFilesEscapeHtml,
	gitFilesFileIcon,
	gitFilesFilterOpens,
	gitFilesFolderIcon,
	gitFilesHistoryStep,
	gitFilesHtmlLines,
	gitFilesIsWorkTree,
	gitFilesLanguage,
	gitFilesMarkLabel,
	gitFilesNextMatch,
	gitFilesRevLabel,
	gitFilesSizeLabel,
	gitFilesSourceLines,
	gitFilesTree,
	gitFilesView,
	type GitFilesBlameLine,
	type GitFilesEntry,
	type GitFilesHistoryCommit,
	type GitFilesHtmlNode,
	type GitFilesView,
} from './git-files';
import type { GitFilesLoad } from './git-client';
import { redactGitRemoteText } from './git-args';
import {
	GIT_CLIENT_TABS,
	emptyGitLogQuery,
	formatGitLogDate,
	gitStatusQuiet,
	gitLogAllOpen,
	gitLogChildren,
	gitLogDetailLead,
	gitLogColorWanted,
	gitLogFindMatches,
	gitLogHeadGraph,
	gitLogJump,
	gitLogKinds,
	gitLogParent,
	gitLogSplitShare,
	nextGitLogLimit,
	type GitClientInnerTab,
	type GitLogFindField,
	type GitLogKind,
	type GitLogOrder,
	type GitLogQuery,
} from './git-log';
import { gitDiffLineKind, gitDiffView, gitPathCheckState, gitSectionAllChecked, gitSectionTargets, gitUntrackedTree, hunkPatch, fileRowActions, hunkActions, sectionToolbarActions, type GitFileSection, type GitStatusFile, type GitUntrackedEntry } from './git-status-view';
import type { PermissionRule } from './permissions';
import { loadPrism, setIcon, type App } from 'obsidian';

export interface GitClientUiState {
	checked: Set<string>;
	openDiffs: Record<string, GitOpenDiff>;
	openingDiffs: Set<string>;
	openCommit: string | null;
	commitText: string;
	message: string;
	amend: boolean;
	commitKind: 'commit' | 'reword' | 'extend' | 'fixup' | 'squash';
	force: boolean;
	more: string;
	fields: Record<string, string>;
	checks: Record<string, boolean>;
	output: string;
	error: string;
	folds: Record<string, boolean>;
	busy: boolean;
	inner: GitClientInnerTab;
	log: GitLogQuery;
	logJump: string;
	logMatch: number;
	logHits: string[];
	logDetail: string;
	logFiles: { path: string; text: string }[];
	logBranches: string[];
	logOpenFiles: Set<string>;
	logMark: string | null;
	logNote: string;
	logScroll: number;
	logDetailScroll: number;
	logSplit: number;
	logMount: GitLogMount | null;
	statusMount: GitStatusMount | null;
	clientMount: GitClientMount | null;
	branchSelected: string | null;
	branchReady: boolean;
	branchOpenCommit: string | null;
	branchDetail: string;
	branchFiles: { path: string; text: string }[];
	branchOpenFiles: Set<string>;
	branchListScroll: number;
	branchCommitScroll: number;
	branchDetailScroll: number;
	branchSplit: number;
	branchMount: GitBranchMount | null;
	remoteSelected: string | null;
	remoteReady: boolean;
	remoteListScroll: number;
	remoteMount: GitRemoteMount | null;
	tagSelected: string | null;
	tagReady: boolean;
	tagSortReady: boolean;
	tagSort: GitTagSort;
	tagDir: GitTagDir;
	tagListScroll: number;
	tagMount: GitTagMount | null;
	filesRev: string;
	filesSelected: string | null;
	filesOpenDirs: Set<string>;
	filesFilter: string;
	filesIgnored: boolean;
	filesView: GitFilesView;
	filesDiffOther: string;
	filesSplit: number;
	filesTreeScroll: number;
	filesDetailScroll: number;
	filesComplete: string;
	filesMount: GitFilesMount | null;
}

interface GitOpenDiff {
	diff: string;
	hunks: { header: string; patch: string }[];
	blame: string;
}

interface GitLogMount {
	app: App;
	folder: string;
	rules: readonly PermissionRule[];
	loaded: GitClientSnapshot;
	log: GitLogLoad;
	pane: HTMLElement;
	split: HTMLElement;
	redraw: () => Promise<void>;
}

interface GitStatusMount {
	app: App;
	folder: string;
	rules: readonly PermissionRule[];
	panel: HTMLElement;
	redraw: () => Promise<void>;
}

interface GitBranchMount {
	app: App;
	folder: string;
	rules: readonly PermissionRule[];
	loaded: GitClientSnapshot;
	groups: GitBranchGroups;
	log: GitLogLoad | null;
	panel: HTMLElement;
	list: HTMLElement;
	split: HTMLElement;
	redraw: () => Promise<void>;
}

interface GitRemoteMount {
	app: App;
	folder: string;
	rules: readonly PermissionRule[];
	remotes: GitRemoteRef[];
	panel: HTMLElement;
	list: HTMLElement;
	detail: HTMLElement;
	redraw: () => Promise<void>;
}

interface GitTagMount {
	app: App;
	folder: string;
	rules: readonly PermissionRule[];
	tags: GitTagRef[];
	panel: HTMLElement;
	actions: HTMLElement;
	list: HTMLElement;
	redraw: () => Promise<void>;
}

interface GitFilesMount {
	app: App;
	folder: string;
	rules: readonly PermissionRule[];
	loaded: GitFilesLoad;
	panel: HTMLElement;
	tree: HTMLElement;
	split: HTMLElement;
	detail: HTMLElement | null;
	redraw: () => Promise<void>;
}

interface GitClientMount {
	app: App;
	folder: string;
	rules: readonly PermissionRule[];
	panel: HTMLElement;
	tabs: HTMLElement;
	body: HTMLElement;
	panes: Record<GitClientInnerTab, HTMLElement>;
	drawn: Record<GitClientInnerTab, boolean>;
	drawing: Record<GitClientInnerTab, Promise<void> | null>;
	loaded: GitClientSnapshot;
	redraw: () => Promise<void>;
}

export function emptyGitClientUi(): GitClientUiState {
	return {
		checked: new Set(),
		openDiffs: {},
		openingDiffs: new Set(),
		openCommit: null,
		commitText: '',
		message: '',
		amend: false,
		commitKind: 'commit',
		force: false,
		more: '',
		fields: {},
		checks: {},
		output: '',
		error: '',
		folds: {},
		busy: false,
		inner: 'status',
		log: emptyGitLogQuery(),
		logJump: '',
		logMatch: 0,
		logHits: [],
		logDetail: '',
		logFiles: [],
		logBranches: [],
		logOpenFiles: new Set(),
		logMark: null,
		logNote: '',
		logScroll: 0,
		logDetailScroll: 0,
		logSplit: 0.5,
		logMount: null,
		statusMount: null,
		clientMount: null,
		branchSelected: null,
		branchReady: false,
		branchOpenCommit: null,
		branchDetail: '',
		branchFiles: [],
		branchOpenFiles: new Set(),
		branchListScroll: 0,
		branchCommitScroll: 0,
		branchDetailScroll: 0,
		branchSplit: 0.5,
		branchMount: null,
		remoteSelected: null,
		remoteReady: false,
		remoteListScroll: 0,
		remoteMount: null,
		tagSelected: null,
		tagReady: false,
		tagSortReady: false,
		tagSort: 'date',
		tagDir: 'desc',
		tagListScroll: 0,
		tagMount: null,
		filesRev: '',
		filesSelected: null,
		filesOpenDirs: new Set(),
		filesFilter: '',
		filesIgnored: false,
		filesView: 'contents',
		filesDiffOther: 'HEAD',
		filesSplit: 0.5,
		filesTreeScroll: 0,
		filesDetailScroll: 0,
		filesComplete: '',
		filesMount: null,
	};
}

export async function drawGitClientTab(
	app: App,
	panel: HTMLElement,
	folder: string,
	rules: readonly PermissionRule[],
	state: GitClientUiState,
	redraw: () => Promise<void>,
): Promise<void> {
	const loaded = await loadGitClient(folder, rules);
	if ('error' in loaded) {
		panel.createDiv({ cls: 'decaf-project-error', text: loaded.error });
		return;
	}
	panel.addClass('is-git');
	drawHead(panel, loaded, state.error, () => {
		void refreshGit(state, 'full', redraw);
	});
	const tabs = drawInnerTabs(panel, state, redraw);
	const body = panel.createDiv({ cls: 'decaf-git-body' });
	const panes = {
		status: body.createDiv({ cls: 'decaf-git-pane', attr: { 'data-git-inner': 'status' } }),
		files: body.createDiv({ cls: 'decaf-git-pane is-files', attr: { 'data-git-inner': 'files' } }),
		log: body.createDiv({ cls: 'decaf-git-pane is-log', attr: { 'data-git-inner': 'log' } }),
		branches: body.createDiv({ cls: 'decaf-git-pane is-branches', attr: { 'data-git-inner': 'branches' } }),
		tags: body.createDiv({ cls: 'decaf-git-pane is-tags', attr: { 'data-git-inner': 'tags' } }),
		remotes: body.createDiv({ cls: 'decaf-git-pane is-remotes', attr: { 'data-git-inner': 'remotes' } }),
		rest: body.createDiv({ cls: 'decaf-git-pane', attr: { 'data-git-inner': 'rest' } }),
	};
	panes.status.addClass('is-off');
	panes.files.addClass('is-off');
	panes.log.addClass('is-off');
	panes.branches.addClass('is-off');
	panes.tags.addClass('is-off');
	panes.remotes.addClass('is-off');
	panes.rest.addClass('is-off');
	state.clientMount = {
		app,
		folder,
		rules,
		panel,
		tabs,
		body,
		panes,
		drawn: { status: false, files: false, log: false, branches: false, tags: false, remotes: false, rest: false },
		drawing: { status: null, files: null, log: null, branches: null, tags: null, remotes: null, rest: null },
		loaded,
		redraw,
	};
	state.statusMount = null;
	state.logMount = null;
	state.branchMount = null;
	state.remoteMount = null;
	state.tagMount = null;
	state.filesMount = null;
	await paintGitInner(state);
}

function drawInnerTabs(panel: HTMLElement, state: GitClientUiState, redraw: () => Promise<void>): HTMLElement {
	const tabs = panel.createDiv({
		cls: 'decaf-project-tabs decaf-git-tabs',
		attr: { role: 'tablist', 'aria-label': 'Git' },
	});
	for (const tab of GIT_CLIENT_TABS) {
		const selected = tab.id === state.inner;
		const button = tabs.createEl('button', {
			cls: selected ? 'decaf-project-tab is-active' : 'decaf-project-tab',
			text: tab.label,
			attr: {
				type: 'button',
				role: 'tab',
				id: `decaf-git-tab-${tab.id}`,
				'aria-selected': selected ? 'true' : 'false',
			},
		});
		button.addEventListener('click', () => {
			if (state.inner === tab.id) return;
			state.inner = tab.id;
			void switchGitInner(state, redraw);
		});
	}
	return tabs;
}

async function switchGitInner(state: GitClientUiState, redraw: () => Promise<void>): Promise<void> {
	if (!await paintGitInner(state)) await redraw();
}

function liveClientMount(state: GitClientUiState): GitClientMount | null {
	const mount = state.clientMount;
	if (!mount || !mount.panel.isConnected || !mount.tabs.isConnected || !mount.body.isConnected) return null;
	if (!mount.panes.status.isConnected || !mount.panes.files.isConnected || !mount.panes.log.isConnected || !mount.panes.branches.isConnected || !mount.panes.tags.isConnected || !mount.panes.remotes.isConnected || !mount.panes.rest.isConnected) return null;
	return mount;
}

function paintInnerTabs(tabs: HTMLElement, inner: GitClientInnerTab): void {
	for (const button of Array.from(tabs.querySelectorAll('.decaf-project-tab'))) {
		if (!button.instanceOf(HTMLElement)) continue;
		const selected = button.getAttribute('id') === `decaf-git-tab-${inner}`;
		button.toggleClass('is-active', selected);
		button.setAttribute('aria-selected', selected ? 'true' : 'false');
	}
}

async function paintGitInner(state: GitClientUiState): Promise<boolean> {
	const mount = liveClientMount(state);
	if (!mount) return false;
	const inner = state.inner;
	paintInnerTabs(mount.tabs, inner);
	mount.panel.toggleClass('is-git-log', inner === 'log' || inner === 'branches' || inner === 'files');
	showInnerPanes(mount, inner);
	await drawInnerPane(state, mount, inner);
	const live = liveClientMount(state);
	if (!live) return true;
	const now = state.inner;
	paintInnerTabs(live.tabs, now);
	live.panel.toggleClass('is-git-log', now === 'log' || now === 'branches' || now === 'files');
	showInnerPanes(live, now);
	if (now !== inner) await drawInnerPane(state, live, now);
	return true;
}

function showInnerPanes(mount: GitClientMount, inner: GitClientInnerTab): void {
	for (const tab of GIT_CLIENT_TABS) {
		mount.panes[tab.id].toggleClass('is-off', tab.id !== inner);
	}
}

async function drawInnerPane(state: GitClientUiState, mount: GitClientMount, inner: GitClientInnerTab): Promise<void> {
	if (mount.drawn[inner]) return;
	const pending = mount.drawing[inner];
	if (pending) {
		await pending;
		return;
	}
	const work = fillInnerPane(state, mount, inner);
	mount.drawing[inner] = work;
	try {
		await work;
		if (mount.panes[inner].isConnected) mount.drawn[inner] = true;
	} finally {
		if (mount.drawing[inner] === work) mount.drawing[inner] = null;
	}
}

async function fillInnerPane(state: GitClientUiState, mount: GitClientMount, inner: GitClientInnerTab): Promise<void> {
	const pane = mount.panes[inner];
	pane.empty();
	if (inner === 'log') {
		const hold = pane.createDiv({ cls: 'decaf-git-hold' });
		await drawLog(mount.app, hold, mount.folder, mount.rules, mount.loaded, state, mount.redraw);
		return;
	}
	if (inner === 'status') {
		drawStatus(mount.app, pane, mount.folder, mount.rules, mount.loaded, state, mount.redraw);
		state.statusMount = { app: mount.app, folder: mount.folder, rules: mount.rules, panel: pane, redraw: mount.redraw };
		return;
	}
	if (inner === 'files') {
		const hold = pane.createDiv({ cls: 'decaf-git-hold' });
		await drawFilesTab(mount.app, hold, mount.folder, mount.rules, state, mount.redraw);
		return;
	}
	if (inner === 'branches') {
		const hold = pane.createDiv({ cls: 'decaf-git-hold' });
		await drawBranches(mount.app, hold, mount.folder, mount.rules, mount.loaded, state, mount.redraw);
		return;
	}
	if (inner === 'tags') {
		const hold = pane.createDiv({ cls: 'decaf-git-hold' });
		await drawTags(mount.app, hold, mount.folder, mount.rules, state, mount.redraw);
		return;
	}
	if (inner === 'remotes') {
		const hold = pane.createDiv({ cls: 'decaf-git-hold' });
		await drawRemotes(mount.app, hold, mount.folder, mount.rules, state, mount.redraw);
		return;
	}
	drawRest(mount.app, pane, mount.folder, mount.rules, state, mount.redraw);
}

type GitRefresh = 'full' | 'status' | 'files' | 'log' | 'branches' | 'tags' | 'remotes' | 'rest' | 'write-status' | 'write-all';

async function refreshGit(state: GitClientUiState, kind: GitRefresh, redraw: () => Promise<void>): Promise<void> {
	let mount = liveClientMount(state);
	if (!mount) {
		await redraw();
		return;
	}
	if (kind === 'full' || kind === 'write-status' || kind === 'write-all') {
		const loaded = await loadGitClient(mount.folder, mount.rules);
		mount = liveClientMount(state);
		if (!mount) {
			await redraw();
			return;
		}
		if ('error' in loaded) {
			if (kind === 'full') {
				await redraw();
				return;
			}
			state.error = loaded.error;
			paintGitHead(state);
			return;
		}
		mount.loaded = loaded;
		if (state.logMount) state.logMount.loaded = loaded;
		paintGitHead(state);
		if (kind === 'write-status' || kind === 'write-all') {
			await refreshOpenDiffs(state, mount);
			mount = liveClientMount(state);
			if (!mount) {
				await redraw();
				return;
			}
			pruneChecked(state, mount.loaded);
		}
	} else {
		paintGitHead(state);
	}
	if (kind === 'full' || kind === 'write-all') {
		for (const tab of GIT_CLIENT_TABS) {
			if (mount.drawn[tab.id] || tab.id === state.inner) await redrawGitPane(state, tab.id);
		}
		return;
	}
	if (kind === 'write-status' || kind === 'status') {
		if (mount.drawn.status || state.inner === 'status') await redrawGitPane(state, 'status');
		if (kind === 'write-status' && mount.drawn.rest) await redrawGitPane(state, 'rest');
		return;
	}
	if (kind === 'files') {
		if (mount.drawn.files || state.inner === 'files') await redrawGitPane(state, 'files');
		return;
	}
	if (kind === 'log') {
		if (mount.drawn.log || state.inner === 'log') await redrawGitPane(state, 'log');
		return;
	}
	if (kind === 'branches') {
		if (mount.drawn.branches || state.inner === 'branches') await redrawGitPane(state, 'branches');
		return;
	}
	if (kind === 'tags') {
		if (mount.drawn.tags || state.inner === 'tags') await redrawGitPane(state, 'tags');
		return;
	}
	if (kind === 'remotes') {
		if (mount.drawn.remotes || state.inner === 'remotes') await redrawGitPane(state, 'remotes');
		return;
	}
	if (mount.drawn.rest || state.inner === 'rest') await redrawGitPane(state, 'rest');
}

function paintGitHead(state: GitClientUiState): boolean {
	const mount = liveClientMount(state);
	if (!mount) return false;
	const headers = mount.panel.querySelector('.decaf-git-headers');
	if (!headers?.instanceOf(HTMLElement)) return false;
	fillHeaders(headers, mount.loaded, state.error);
	return true;
}

async function redrawGitPane(state: GitClientUiState, inner: GitClientInnerTab): Promise<void> {
	if (inner === 'files') {
		await redrawFilesPane(state);
		return;
	}
	const mount = liveClientMount(state);
	if (!mount) return;
	const pending = mount.drawing[inner];
	if (pending) await pending;
	const live = liveClientMount(state);
	if (!live) return;
	const pane = live.panes[inner];
	const scroll = pane.scrollTop;
	live.drawn[inner] = false;
	if (inner === 'status') state.statusMount = null;
	if (inner === 'log') state.logMount = null;
	if (inner === 'branches') state.branchMount = null;
	if (inner === 'tags') state.tagMount = null;
	if (inner === 'remotes') state.remoteMount = null;
	await drawInnerPane(state, live, inner);
	const after = liveClientMount(state);
	if (inner !== 'log' && inner !== 'branches' && inner !== 'tags' && inner !== 'remotes' && after) after.panes[inner].scrollTop = scroll;
}

async function redrawFilesPane(state: GitClientUiState): Promise<void> {
	const mount = liveClientMount(state);
	if (!mount) return;
	const pending = mount.drawing.files;
	if (pending) await pending;
	const live = liveClientMount(state);
	if (!live) return;
	const pane = live.panes.files;
	const work = paintFilesPane(state, live, pane);
	live.drawing.files = work;
	try {
		await work;
		if (pane.isConnected) live.drawn.files = true;
	} finally {
		if (live.drawing.files === work) live.drawing.files = null;
	}
}

async function paintFilesPane(state: GitClientUiState, mount: GitClientMount, pane: HTMLElement): Promise<void> {
	const loaded = await loadGitFiles(mount.folder, state.filesRev, state.filesIgnored, mount.rules);
	const live = liveClientMount(state);
	if (!live || live.panes.files !== pane || !pane.isConnected) return;
	pane.empty();
	state.filesMount = null;
	const hold = pane.createDiv({ cls: 'decaf-git-hold' });
	await paintFilesTab(live.app, hold, live.folder, live.rules, loaded, state, live.redraw);
}

async function refreshOpenDiffs(state: GitClientUiState, mount: GitClientMount): Promise<void> {
	for (const key of Object.keys(state.openDiffs)) {
		const parsed = parseCheckKey(key);
		const shown = state.openDiffs[key];
		if (!parsed || !shown) {
			delete state.openDiffs[key];
			continue;
		}
		const files = sectionFiles(mount.loaded, parsed.section);
		if (!files.some((file) => file.path === parsed.path)) {
			delete state.openDiffs[key];
			continue;
		}
		const next = await loadFileDiff(mount.folder, mount.rules, parsed.path, parsed.section);
		if (shown.blame) next.blame = shown.blame;
		state.openDiffs[key] = next;
	}
}

function pruneChecked(state: GitClientUiState, loaded: GitClientSnapshot): void {
	for (const key of [...state.checked]) {
		const parsed = parseCheckKey(key);
		if (!parsed || !sectionFiles(loaded, parsed.section).some((file) => file.path === parsed.path)) state.checked.delete(key);
	}
}

function sectionFiles(loaded: GitClientSnapshot, section: GitFileSection): GitStatusFile[] {
	if (section === 'conflict') return loaded.status.conflicts;
	if (section === 'untracked') return loaded.status.untracked;
	if (section === 'unstaged') return loaded.status.unstaged;
	return loaded.status.staged;
}

function parseCheckKey(key: string): { section: GitFileSection; path: string } | null {
	const cut = key.indexOf(':');
	if (cut < 0) return null;
	const section = key.slice(0, cut);
	if (section !== 'conflict' && section !== 'untracked' && section !== 'unstaged' && section !== 'staged') return null;
	return { section, path: key.slice(cut + 1) };
}

function drawStatus(app: App, panel: HTMLElement, folder: string, rules: readonly PermissionRule[], loaded: GitClientSnapshot, state: GitClientUiState, redraw: () => Promise<void>): void {
	drawToolbar(app, panel, folder, rules, loaded, state, redraw);
	drawCommit(panel, folder, rules, state, redraw);
	if (loaded.conflict) drawConflict(app, panel, folder, rules, loaded, state, redraw);
	if (!loaded.bare) {
		drawFiles(app, panel, folder, rules, 'Conflicts', 'conflict', loaded.status.conflicts, state, redraw);
		drawUntracked(app, panel, folder, rules, loaded.status.untracked, state, redraw);
		drawFiles(app, panel, folder, rules, 'Unstaged changes', 'unstaged', loaded.status.unstaged, state, redraw);
		drawFiles(app, panel, folder, rules, 'Staged changes', 'staged', loaded.status.staged, state, redraw);
	}
	drawStashes(app, panel, folder, rules, loaded, state, redraw);
	drawCommits(panel, folder, rules, 'Unpushed', loaded.unpushed, state, redraw);
	drawCommits(panel, folder, rules, 'Unpulled', loaded.unpulled, state, redraw);
	if (gitStatusQuiet(loaded)) panel.createDiv({ cls: 'decaf-git-header-note', text: 'The working tree is clean.' });
	if (state.output) panel.createEl('pre', { cls: 'decaf-git-output', text: state.output });
}

function drawRest(app: App, panel: HTMLElement, folder: string, rules: readonly PermissionRule[], state: GitClientUiState, redraw: () => Promise<void>): void {
	drawMore(app, panel, folder, rules, state, redraw);
	if (state.output) panel.createEl('pre', { cls: 'decaf-git-output', text: state.output });
}

function drawHead(panel: HTMLElement, loaded: GitClientSnapshot, error: string, refresh: () => void): void {
	const box = panel.createDiv({ cls: 'decaf-git-head' });
	const headers = box.createDiv({ cls: 'decaf-git-headers' });
	fillHeaders(headers, loaded, error);
	box.createEl('button', { text: 'Refresh', attr: { type: 'button' } }).addEventListener('click', () => refresh());
}

function fillHeaders(headers: HTMLElement, loaded: GitClientSnapshot, error: string): void {
	headers.empty();
	if (error) drawHeaderLine(headers, { label: 'Error', name: '', detail: error, warning: true });
	for (const line of loaded.headers) drawHeaderLine(headers, line);
	if (loaded.bare) headers.createDiv({ cls: 'decaf-git-header-note', text: 'Bare repository.' });
	if (loaded.linked) headers.createDiv({ cls: 'decaf-git-header-note', text: 'Linked work tree.' });
}

function drawHeaderLine(parent: HTMLElement, line: { label: string; name: string; detail: string; warning: boolean }): void {
	const row = parent.createDiv({ cls: line.warning ? 'decaf-git-header is-warning' : 'decaf-git-header' });
	row.createDiv({ cls: 'decaf-git-header-label', text: line.label });
	const body = row.createDiv({ cls: 'decaf-git-header-body' });
	if (line.name) body.createDiv({ cls: 'decaf-git-header-name', text: line.name });
	if (line.detail) body.createDiv({ cls: 'decaf-git-header-detail', text: line.detail });
}

async function drawLog(
	app: App,
	panel: HTMLElement,
	folder: string,
	rules: readonly PermissionRule[],
	loaded: GitClientSnapshot,
	state: GitClientUiState,
	redraw: () => Promise<void>,
): Promise<void> {
	const log = await loadGitLog(folder, state.log, rules);
	if (!panel.isConnected) return;
	if ('error' in log) {
		panel.createDiv({ cls: 'decaf-project-error', text: log.error });
		return;
	}
	if (state.log.find.trim() && (state.log.findKind === 'paths' || state.log.findKind === 'changes')) {
		const hits = await findGitLogHits(folder, state.log, log.facts, rules);
		if (!panel.isConnected) return;
		state.logHits = 'error' in hits ? [] : [...hits];
		if ('error' in hits) state.logNote = hits.error;
	} else {
		const commits = log.rows.flatMap((row) => row.commit ? [row.commit] : []);
		state.logHits = gitLogFindMatches(commits, state.log, null);
	}
	if (state.logMatch >= state.logHits.length) state.logMatch = 0;
	const body = panel.createDiv({ cls: 'decaf-git-log-body' });
	drawLogControls(body, folder, rules, log, state, redraw);
	if (log.note || state.logNote) body.createDiv({ cls: 'decaf-git-header-note', text: state.logNote || log.note });
	const split = body.createDiv({ cls: 'decaf-git-log-split' });
	const pane = split.createDiv({ cls: 'decaf-git-log-pane' });
	if (state.log.kind === 'shortlog') drawShortlog(pane, log, state, redraw);
	else if (state.log.kind === 'cherry') drawCherry(pane, folder, rules, log, state, redraw);
	else if (state.log.kind === 'reflog-current' || state.log.kind === 'reflog-other' || state.log.kind === 'reflog-head') drawReflog(pane, folder, rules, log, state, redraw);
	else drawLogRows(pane, folder, rules, log, state, redraw);
	pane.scrollTop = state.logScroll;
	pane.addEventListener('scroll', () => {
		state.logScroll = pane.scrollTop;
	});
	if (state.openCommit) {
		split.addClass('is-split');
		const detail = split.createDiv({ cls: 'decaf-git-log-detail' });
		bindLogSplit(split, detail, state);
		await drawLogDetail(app, detail, folder, rules, loaded, log, state, redraw);
		if (!panel.isConnected) return;
		detail.scrollTop = state.logDetailScroll;
		detail.addEventListener('scroll', () => {
			state.logDetailScroll = detail.scrollTop;
		});
	}
	const selected = pane.querySelector('.decaf-git-log-row.is-selected');
	if (selected?.instanceOf(HTMLElement)) scrollLogRowIntoPane(pane, selected);
	if (panel.isConnected) state.logMount = { app, folder, rules, loaded, log, pane, split, redraw };
}

function bindLogSplit(split: HTMLElement, detail: HTMLElement, state: GitClientUiState): void {
	const apply = (share: number) => {
		state.logSplit = gitLogSplitShare(share);
		split.setCssProps({ '--decaf-git-log-detail': `${state.logSplit * 100}%` });
	};
	apply(state.logSplit);
	const handle = split.createDiv({
		cls: 'decaf-git-log-resize',
		attr: {
			role: 'separator',
			'aria-orientation': 'horizontal',
			'aria-label': 'Resize the commit detail',
			title: 'Drag to resize',
		},
	});
	split.insertBefore(handle, detail);
	handle.addEventListener('pointerdown', (event) => {
		if (event.button !== 0) return;
		event.preventDefault();
		const startY = event.clientY;
		const startShare = state.logSplit;
		const height = split.getBoundingClientRect().height;
		handle.setPointerCapture(event.pointerId);
		split.ownerDocument.body.classList.add('decaf-resizing-git-log');
		const move = (ev: PointerEvent) => {
			if (height <= 0) return;
			apply(startShare + (startY - ev.clientY) / height);
		};
		const finish = (ev: PointerEvent) => {
			handle.removeEventListener('pointermove', move);
			handle.removeEventListener('pointerup', finish);
			handle.removeEventListener('pointercancel', finish);
			split.ownerDocument.body.classList.remove('decaf-resizing-git-log');
			if (handle.hasPointerCapture(ev.pointerId)) handle.releasePointerCapture(ev.pointerId);
		};
		handle.addEventListener('pointermove', move);
		handle.addEventListener('pointerup', finish);
		handle.addEventListener('pointercancel', finish);
	});
}

function drawLogControls(panel: HTMLElement, folder: string, rules: readonly PermissionRule[], log: GitLogLoad, state: GitClientUiState, redraw: () => Promise<void>): void {
	const refreshLog = () => {
		void refreshGit(state, 'log', redraw);
	};
	const box = panel.createDiv({ cls: 'decaf-git-log-controls' });
	const show = box.createDiv({ cls: 'decaf-git-toolbar' });
	show.createSpan({ text: 'Show' });
	const kind = show.createEl('select');
	for (const choice of gitLogKinds(log.facts)) {
		const option = kind.createEl('option', { text: choice.label });
		option.value = choice.id;
	}
	kind.value = state.log.kind;
	kind.addEventListener('change', () => {
		if (isLogKind(kind.value)) state.log.kind = kind.value;
		refreshLog();
	});
	show.createEl('button', { text: 'Reload', attr: { type: 'button' } }).addEventListener('click', () => {
		refreshLog();
	});

	if (state.log.kind === 'other' || state.log.kind === 'reflog-other' || state.log.kind === 'shortlog') logField(box, 'Revisions', state.log.revs, (value) => {
		state.log.revs = value;
	}, refreshLog);
	if (state.log.kind === 'matching-branches' || state.log.kind === 'matching-tags') logField(box, 'Pattern', state.log.pattern, (value) => {
		state.log.pattern = value;
	}, refreshLog);
	if (state.log.kind === 'merged') {
		logField(box, 'Commit', state.log.mergedCommit, (value) => {
			state.log.mergedCommit = value;
		}, refreshLog);
		logField(box, 'Merged into', state.log.mergedInto, (value) => {
			state.log.mergedInto = value;
		}, refreshLog);
	}
	if (state.log.kind === 'cherry') {
		logField(box, 'Head', state.log.cherryHead, (value) => {
			state.log.cherryHead = value;
		}, refreshLog);
		logField(box, 'Upstream', state.log.cherryUpstream, (value) => {
			state.log.cherryUpstream = value;
		}, refreshLog);
	}

	const find = box.createDiv({ cls: 'decaf-git-toolbar' });
	const findKind = find.createEl('select');
	for (const choice of [
		{ value: 'containing', label: 'Containing' },
		{ value: 'paths', label: 'Touching paths' },
		{ value: 'changes', label: 'Adding or removing' },
	]) {
		const option = findKind.createEl('option', { text: choice.label });
		option.value = choice.value;
	}
	findKind.value = state.log.findKind;
	findKind.addEventListener('change', () => {
		if (findKind.value === 'containing' || findKind.value === 'paths' || findKind.value === 'changes') state.log.findKind = findKind.value;
		refreshLog();
	});
	const findText = find.createEl('input', { attr: { type: 'text', placeholder: 'Find' } });
	findText.value = state.log.find;
	findText.addEventListener('keydown', (event) => {
		if (event.key !== 'Enter') return;
		state.log.find = findText.value;
		state.logMatch = 0;
		refreshLog();
	});
	if (state.log.findKind === 'containing') {
		const field = find.createEl('select');
		for (const choice of [
			{ value: 'all', label: 'All fields' },
			{ value: 'headline', label: 'Headlines' },
			{ value: 'comment', label: 'Comments' },
			{ value: 'author', label: 'Author' },
			{ value: 'committer', label: 'Committer' },
		]) {
			const option = field.createEl('option', { text: choice.label });
			option.value = choice.value;
		}
		field.value = state.log.findField;
		field.addEventListener('change', () => {
			if (isFindField(field.value)) state.log.findField = field.value;
			refreshLog();
		});
	}
	find.createEl('button', { text: 'Find', attr: { type: 'button' } }).addEventListener('click', () => {
		state.log.find = findText.value;
		state.logMatch = 0;
		refreshLog();
	});
	find.createEl('button', { text: 'Previous', attr: { type: 'button' } }).addEventListener('click', () => {
		void jumpMatch(folder, rules, state, redraw, -1);
	});
	find.createEl('button', { text: 'Next', attr: { type: 'button' } }).addEventListener('click', () => {
		void jumpMatch(folder, rules, state, redraw, 1);
	});

	const jump = box.createDiv({ cls: 'decaf-git-toolbar' });
	const jumpText = jump.createEl('input', { attr: { type: 'text', placeholder: 'Commit or ref' } });
	jumpText.value = state.logJump;
	jumpText.addEventListener('input', () => {
		state.logJump = jumpText.value;
	});
	jump.createEl('button', { text: 'Go to', attr: { type: 'button' } }).addEventListener('click', () => {
		void goToLogRev(folder, rules, log, state, redraw);
	});

	const limit = box.createDiv({ cls: 'decaf-git-toolbar' });
	limit.createSpan({ text: state.log.limit > 0 ? `${state.log.limit} commits` : 'All commits' });
	limit.createEl('button', { text: 'Double', attr: { type: 'button' } }).addEventListener('click', () => {
		state.log.limit = nextGitLogLimit(state.log.limit, 'double');
		refreshLog();
	});
	limit.createEl('button', { text: 'Half', attr: { type: 'button' } }).addEventListener('click', () => {
		state.log.limit = nextGitLogLimit(state.log.limit, 'half');
		refreshLog();
	});
	limit.createEl('button', { text: state.log.limit > 0 ? 'All' : '256', attr: { type: 'button' } }).addEventListener('click', () => {
		state.log.limit = nextGitLogLimit(state.log.limit, 'toggle');
		refreshLog();
	});

	const filters = foldLog(box, 'Filters', state);
	logField(filters, 'File', state.log.file, (value) => {
		state.log.file = value;
	}, refreshLog);
	logField(filters, 'Author', state.log.author, (value) => {
		state.log.author = value;
	}, refreshLog);
	logField(filters, 'Since', state.log.since, (value) => {
		state.log.since = value;
	}, refreshLog);
	logField(filters, 'Until', state.log.until, (value) => {
		state.log.until = value;
	}, refreshLog);
	logField(filters, 'Message', state.log.grep, (value) => {
		state.log.grep = value;
	}, refreshLog);
	logField(filters, 'Changes', state.log.pickaxe, (value) => {
		state.log.pickaxe = value;
	}, refreshLog);
	logField(filters, 'Occurrences', state.log.occurrences, (value) => {
		state.log.occurrences = value;
	}, refreshLog);
	logField(filters, 'Trace', state.log.trace, (value) => {
		state.log.trace = value;
	}, refreshLog);
	logField(filters, 'Trace file', state.log.traceFile, (value) => {
		state.log.traceFile = value;
	}, refreshLog);
	logCheck(filters, 'Ignore case', state.log.ignoreCase, (value) => {
		state.log.ignoreCase = value;
	}, refreshLog);
	logCheck(filters, 'Invert search', state.log.invertGrep, (value) => {
		state.log.invertGrep = value;
	}, refreshLog);
	const merges = filters.createEl('select');
	for (const choice of [
		{ value: 'all', label: 'All commits' },
		{ value: 'only', label: 'Only merges' },
		{ value: 'omit', label: 'Omit merges' },
	]) {
		const option = merges.createEl('option', { text: choice.label });
		option.value = choice.value;
	}
	merges.value = state.log.merges;
	merges.addEventListener('change', () => {
		if (merges.value === 'all' || merges.value === 'only' || merges.value === 'omit') state.log.merges = merges.value;
		refreshLog();
	});
	logCheck(filters, 'First parent', state.log.firstParent, (value) => {
		state.log.firstParent = value;
	}, refreshLog);
	logCheck(filters, 'Simplify by decoration', state.log.simplifyDecoration, (value) => {
		state.log.simplifyDecoration = value;
	}, refreshLog);
	logCheck(filters, 'Follow renames', state.log.follow, (value) => {
		state.log.follow = value;
	}, refreshLog);
	logCheck(filters, 'Sparse', state.log.sparse, (value) => {
		state.log.sparse = value;
	}, refreshLog);
	logCheck(filters, 'Dense', state.log.dense, (value) => {
		state.log.dense = value;
	}, refreshLog);
	logCheck(filters, 'Ancestry path', state.log.ancestryPath, (value) => {
		state.log.ancestryPath = value;
	}, refreshLog);
	logCheck(filters, 'Full history', state.log.fullHistory, (value) => {
		state.log.fullHistory = value;
	}, refreshLog);
	logCheck(filters, 'Simplify merges', state.log.simplifyMerges, (value) => {
		state.log.simplifyMerges = value;
	}, refreshLog);
	const order = filters.createEl('select');
	for (const choice of [
		{ value: 'default', label: 'Default order' },
		{ value: 'topo', label: 'Topo order' },
		{ value: 'author-date', label: 'Author date' },
		{ value: 'date', label: 'Date order' },
	]) {
		const option = order.createEl('option', { text: choice.label });
		option.value = choice.value;
	}
	order.value = state.log.order;
	order.addEventListener('change', () => {
		if (isLogOrder(order.value)) state.log.order = order.value;
		refreshLog();
	});
	logCheck(filters, 'Reverse', state.log.reverse, (value) => {
		state.log.reverse = value;
	}, refreshLog);
	filters.createEl('button', { text: 'Apply filters', attr: { type: 'button' } }).addEventListener('click', () => {
		refreshLog();
	});

	const display = foldLog(box, 'Display', state);
	logCheck(display, 'Graph', state.log.graph, (value) => {
		state.log.graph = value;
	}, refreshLog);
	logCheck(display, 'Color graph', state.log.colorGraph, (value) => {
		state.log.colorGraph = value;
	}, refreshLog);
	logField(display, 'Graph lanes', state.log.graphLanes, (value) => {
		state.log.graphLanes = value;
	}, refreshLog);
	logCheck(display, 'Refnames', state.log.decorate, (value) => {
		state.log.decorate = value;
	}, refreshLog);
	logCheck(display, 'Signatures', state.log.signatures, (value) => {
		state.log.signatures = value;
	}, refreshLog);
	logCheck(display, 'Header', state.log.header, (value) => {
		state.log.header = value;
	}, refreshLog);
	logCheck(display, 'Diffs', state.log.patch, (value) => {
		state.log.patch = value;
	}, refreshLog);
	logCheck(display, 'Diffstats', state.log.stat, (value) => {
		state.log.stat = value;
	}, refreshLog);
	logCheck(display, 'Author', state.log.showAuthor, (value) => {
		state.log.showAuthor = value;
	}, refreshLog);
	logCheck(display, 'Date', state.log.showDate, (value) => {
		state.log.showDate = value;
	}, refreshLog);
	logCheck(display, 'Hash', state.log.showHash, (value) => {
		state.log.showHash = value;
	}, refreshLog);
	logField(display, 'Context lines', String(state.log.context), (value) => {
		const next = Number(value);
		if (Number.isInteger(next) && next >= 0) state.log.context = next;
	}, refreshLog);
	logCheck(display, 'Ignore space change', state.log.ignoreSpace, (value) => {
		state.log.ignoreSpace = value;
	}, refreshLog);
}

function drawLogRows(panel: HTMLElement, folder: string, rules: readonly PermissionRule[], log: GitLogLoad, state: GitClientUiState, redraw: () => Promise<void>): void {
	const list = panel.createDiv({ cls: gitLogColorWanted(state.log) ? 'decaf-git-log is-color' : 'decaf-git-log' });
	if (log.rows.length === 0) {
		list.createDiv({ cls: 'decaf-empty', text: 'No commits.' });
		return;
	}
	const hits = new Set(state.logHits);
	for (const row of log.rows) {
		if (!row.commit) {
			list.createDiv({ cls: 'decaf-git-log-graph', text: row.graph });
			continue;
		}
		const commit = row.commit;
		const selected = state.openCommit === commit.id;
		const match = hits.has(commit.id);
		const line = list.createDiv({
			cls: ['decaf-git-log-row', 'is-commit', selected ? 'is-selected' : '', match ? 'is-match' : '', commit.head ? 'is-head' : ''].filter((part) => part.length > 0).join(' '),
			attr: { 'data-commit': commit.id },
		});
		drawLogGraph(line, row.graph, commit.head);
		if (commit.notes) line.createSpan({ cls: 'decaf-git-log-note', text: '■' });
		if (state.log.showHash) commitHashLink(line, commit.short, folder, rules, commit.id, state, redraw);
		for (const ref of commit.refs) {
			line.createSpan({ cls: `decaf-git-log-ref is-${ref.kind}${ref.current ? ' is-current' : ''}`, text: ref.name });
		}
		line.createSpan({ cls: 'decaf-git-log-subject', text: commit.subject || '(no subject)' });
		if (state.log.signatures && commit.signature && commit.signature !== 'N') {
			line.createSpan({ cls: `decaf-git-log-sign is-${commit.signature.toLowerCase()}`, text: commit.signature });
		}
		if (state.log.showAuthor) {
			line.createSpan({ cls: 'decaf-git-log-author', text: commit.author, attr: { title: commit.author } });
		}
		if (state.log.showDate) line.createSpan({ cls: 'decaf-git-log-age', text: formatGitLogDate(commit.authorDate) });
		if (state.log.header) {
			list.createDiv({ cls: 'decaf-git-log-header', text: `${commit.author} <${commit.authorEmail}> · ${commit.committer} <${commit.committerEmail}>` });
		}
		if ((state.log.patch || state.log.stat) && commit.extra) drawGitDiff(list, commit.extra);
	}
}

function drawGitDiff(parent: HTMLElement, text: string, onHunk?: (head: HTMLElement, index: number) => void): void {
	const view = gitDiffView(text);
	if (view.files.length === 0) {
		drawDiffLines(parent, text);
		return;
	}
	if (view.lead) drawDiffLines(parent, view.lead);
	let index = 0;
	for (const file of view.files) {
		if (file.preamble.length > 0) drawDiffLines(parent, file.preamble.join('\n'));
		for (const hunk of file.hunks) {
			const block = parent.createDiv({ cls: 'decaf-git-hunk-block' });
			const head = block.createDiv({ cls: 'decaf-git-hunk' });
			head.createEl('h3', { cls: 'decaf-git-hunk-title', text: hunk.header });
			onHunk?.(head, index);
			index += 1;
			if (hunk.lines.length > 0) drawDiffLines(block, hunk.lines.join('\n'));
		}
	}
}

function drawDiffLines(parent: HTMLElement, text: string): void {
	const pre = parent.createEl('pre', { cls: 'decaf-git-diff' });
	for (const line of text.split('\n')) {
		const kind = gitDiffLineKind(line);
		pre.createSpan({
			cls: kind === 'text' ? 'decaf-git-diff-line' : `decaf-git-diff-line is-${kind}`,
			text: line,
		});
	}
}

function drawLogGraph(line: HTMLElement, graph: string, head: boolean): void {
	if (!graph) {
		if (head) line.createSpan({ cls: 'decaf-git-log-head', text: '●' });
		return;
	}
	if (!head) {
		line.createSpan({ cls: 'decaf-git-log-graph', text: graph });
		return;
	}
	const parts = gitLogHeadGraph(graph);
	if (!parts) {
		line.createSpan({ cls: 'decaf-git-log-graph', text: graph });
		line.createSpan({ cls: 'decaf-git-log-head', text: '●' });
		return;
	}
	if (parts.before) line.createSpan({ cls: 'decaf-git-log-graph', text: parts.before });
	line.createSpan({ cls: 'decaf-git-log-head', text: '●' });
	if (parts.after) line.createSpan({ cls: 'decaf-git-log-graph', text: parts.after });
}

function commitHashLink(parent: HTMLElement, text: string, folder: string, rules: readonly PermissionRule[], commit: string, state: GitClientUiState, redraw: () => Promise<void>): void {
	const hash = parent.createEl('button', { cls: 'decaf-git-log-hash', text, attr: { type: 'button' } });
	hash.addEventListener('click', () => {
		void openLogCommit(folder, rules, commit, state, redraw);
	});
}

function drawShortlog(panel: HTMLElement, log: GitLogLoad, state: GitClientUiState, redraw: () => Promise<void>): void {
	const list = panel.createDiv({ cls: 'decaf-git-log' });
	for (const entry of log.shortlog) {
		const row = list.createEl('button', { cls: 'decaf-git-log-row', attr: { type: 'button' } });
		row.createSpan({ cls: 'decaf-git-log-count', text: String(entry.count) });
		row.createSpan({ cls: 'decaf-git-log-subject', text: entry.email ? `${entry.name} <${entry.email}>` : entry.name });
		row.addEventListener('click', () => {
			state.log.author = entry.name;
			state.log.kind = 'current';
			void refreshGit(state, 'log', redraw);
		});
	}
}

function drawCherry(panel: HTMLElement, folder: string, rules: readonly PermissionRule[], log: GitLogLoad, state: GitClientUiState, redraw: () => Promise<void>): void {
	const list = panel.createDiv({ cls: 'decaf-git-log' });
	for (const entry of log.cherry) {
		const row = list.createDiv({
			cls: state.openCommit === entry.id ? 'decaf-git-log-row is-selected' : 'decaf-git-log-row',
			attr: { 'data-commit': entry.id },
		});
		row.createSpan({ cls: 'decaf-git-log-mark', text: entry.mark });
		commitHashLink(row, entry.id, folder, rules, entry.id, state, redraw);
		row.createSpan({ cls: 'decaf-git-log-subject', text: entry.subject });
	}
}

function drawReflog(panel: HTMLElement, folder: string, rules: readonly PermissionRule[], log: GitLogLoad, state: GitClientUiState, redraw: () => Promise<void>): void {
	const list = panel.createDiv({ cls: 'decaf-git-log' });
	for (const entry of log.reflog) {
		const row = list.createDiv({
			cls: state.openCommit === entry.id ? 'decaf-git-log-row is-selected' : 'decaf-git-log-row',
			attr: { 'data-commit': entry.id },
		});
		commitHashLink(row, entry.short, folder, rules, entry.id, state, redraw);
		row.createSpan({ cls: 'decaf-git-log-ref is-other', text: entry.selector });
		row.createSpan({ cls: 'decaf-git-log-subject', text: entry.subject });
	}
}

async function drawLogDetail(
	app: App,
	panel: HTMLElement,
	folder: string,
	rules: readonly PermissionRule[],
	loaded: GitClientSnapshot,
	log: GitLogLoad,
	state: GitClientUiState,
	redraw: () => Promise<void>,
): Promise<void> {
	const commits = log.rows.flatMap((row) => row.commit ? [row.commit] : []);
	const current = commits.find((commit) => commit.id === state.openCommit) ?? null;
	const box = panel;
	box.createDiv({ cls: 'decaf-git-header-name', text: state.openCommit ?? '' });
	if (current) {
		box.createDiv({ text: current.subject });
		box.createDiv({ cls: 'decaf-git-header-detail', text: `${current.author} · ${formatGitLogDate(current.authorDate) || current.authorDate}` });
		if (state.log.header) box.createDiv({ cls: 'decaf-git-header-detail', text: `Committer ${current.committer} · ${formatGitLogDate(current.committerDate) || current.committerDate}` });
		const parents = box.createDiv({ cls: 'decaf-git-toolbar' });
		parents.createSpan({ text: 'Parents' });
		current.parents.forEach((parent, index) => {
			parents.createEl('button', { text: parent.slice(0, 7), attr: { type: 'button' } }).addEventListener('click', () => {
				void openLogCommit(folder, rules, parent, state, redraw);
			});
			void index;
		});
		const children = gitLogChildren(commits, current.id);
		if (children.length > 0) {
			const kids = box.createDiv({ cls: 'decaf-git-toolbar' });
			kids.createSpan({ text: 'Children' });
			for (const child of children) {
				kids.createEl('button', { text: child.short, attr: { type: 'button' } }).addEventListener('click', () => {
					void openLogCommit(folder, rules, child.id, state, redraw);
				});
			}
		}
	}
	if (state.logBranches.length > 0) {
		const refs = box.createDiv({ cls: 'decaf-git-toolbar' });
		refs.createSpan({ text: 'Branches' });
		for (const branch of state.logBranches) {
			refs.createEl('button', { text: branch, attr: { type: 'button' } }).addEventListener('click', () => {
				state.logJump = branch;
				void goToLogRev(folder, rules, log, state, redraw);
			});
		}
	}
	drawLogFiles(box, state, redraw);
	const actions = box.createDiv({ cls: 'decaf-git-toolbar' });
	actions.createEl('button', { text: 'Cherry-pick', attr: { type: 'button' } }).addEventListener('click', () => {
		void run(state, redraw, () => runGitClientMore(folder, 'cherry-pick', { commit: state.openCommit ?? '' }, {}, rules));
	});
	actions.createEl('button', { text: 'Revert', attr: { type: 'button' } }).addEventListener('click', () => {
		void run(state, redraw, () => runGitClientMore(folder, 'revert', { commit: state.openCommit ?? '' }, {}, rules));
	});
	actions.createEl('button', { text: 'Parent', attr: { type: 'button' } }).addEventListener('click', () => {
		const parent = current ? gitLogParent(current) : null;
		if (parent) void openLogCommit(folder, rules, parent, state, redraw);
	});
	const branch = actions.createEl('input', { attr: { type: 'text', placeholder: 'New branch' } });
	branch.value = state.fields.logBranch ?? '';
	branch.addEventListener('input', () => {
		state.fields.logBranch = branch.value;
	});
	actions.createEl('button', { text: 'Create branch', attr: { type: 'button' } }).addEventListener('click', () => {
		void run(state, redraw, () => createGitBranch(folder, state.fields.logBranch ?? '', rules, state.openCommit ?? ''));
	});
	const tag = actions.createEl('input', { attr: { type: 'text', placeholder: 'New tag' } });
	tag.value = state.fields.logTag ?? '';
	tag.addEventListener('input', () => {
		state.fields.logTag = tag.value;
	});
	actions.createEl('button', { text: 'Create tag', attr: { type: 'button' } }).addEventListener('click', () => {
		void run(state, redraw, () => runGitClientMore(folder, 'tag-create', { name: state.fields.logTag ?? '', commit: state.openCommit ?? '' }, {}, rules));
	});
	const reset = actions.createEl('select');
	for (const value of ['soft', 'mixed', 'hard']) {
		const option = reset.createEl('option', { text: value });
		option.value = value;
	}
	reset.value = state.fields.logReset || 'mixed';
	reset.addEventListener('change', () => {
		state.fields.logReset = reset.value;
	});
	actions.createEl('button', { text: 'Reset', attr: { type: 'button' } }).addEventListener('click', () => {
		void (async () => {
			const mode = state.fields.logReset || 'mixed';
			if (mode === 'hard' && !await askConfirm(app, 'Hard reset', 'Hard reset discards uncommitted changes.', 'Reset')) return;
			await run(state, redraw, () => runGitClientMore(folder, 'reset', { to: state.openCommit ?? '', mode }, {}, rules));
		})();
	});
	actions.createEl('button', { text: state.logMark ? 'Diff marked and this' : 'Mark for diff', attr: { type: 'button' } }).addEventListener('click', () => {
		void markOrDiff(folder, rules, state, redraw);
	});
	if (state.logMark) box.createDiv({ cls: 'decaf-git-header-note', text: `Marked ${state.logMark.slice(0, 7)}` });
	void loaded;
}

function drawLogFiles(box: HTMLElement, state: GitClientUiState, redraw: () => Promise<void>): void {
	if (state.logFiles.length === 0) {
		drawGitDiff(box, state.logDetail || '(no diff)');
		return;
	}
	const lead = gitLogDetailLead(state.logDetail);
	if (lead) drawGitDiff(box, lead);
	const files = box.createDiv({ cls: 'decaf-git-log-files' });
	const paths = state.logFiles.map((file) => file.path);
	files.createEl('button', {
		cls: 'decaf-git-log-fold-all',
		text: gitLogAllOpen(paths, state.logOpenFiles) ? 'Fold all' : 'Unfold all',
		attr: { type: 'button' },
	}).addEventListener('click', () => {
		const nowAll = gitLogAllOpen(paths, state.logOpenFiles);
		state.logOpenFiles = nowAll ? new Set() : new Set(paths);
		if (!paintLogFolds(state)) void paintLogDetail(state, redraw);
	});
	for (const file of state.logFiles) {
		const open = state.logOpenFiles.has(file.path);
		const wrap = files.createDiv({ cls: 'decaf-git-file-fold', attr: { 'data-log-file': file.path } });
		const row = wrap.createDiv({ cls: 'decaf-git-file' });
		drawFileFan(row, file.path, open, () => {
			if (state.logOpenFiles.has(file.path)) state.logOpenFiles.delete(file.path);
			else state.logOpenFiles.add(file.path);
			if (!paintLogFolds(state)) void paintLogDetail(state, redraw);
		});
		if (open) drawGitDiff(wrap, file.text || '(no diff)');
	}
}

function paintLogFolds(state: GitClientUiState): boolean {
	const mount = liveLogMount(state);
	if (!mount) return false;
	const detail = mount.split.querySelector('.decaf-git-log-detail');
	if (!detail?.instanceOf(HTMLElement)) return false;
	const paths = state.logFiles.map((file) => file.path);
	const all = detail.querySelector('.decaf-git-log-fold-all');
	if (all?.instanceOf(HTMLElement)) all.setText(gitLogAllOpen(paths, state.logOpenFiles) ? 'Fold all' : 'Unfold all');
	for (const file of state.logFiles) {
		let wrap: HTMLElement | null = null;
		for (const found of Array.from(detail.querySelectorAll('.decaf-git-file-fold'))) {
			if (found.instanceOf(HTMLElement) && found.getAttribute('data-log-file') === file.path) wrap = found;
		}
		if (!wrap) return false;
		const open = state.logOpenFiles.has(file.path);
		const fan = wrap.querySelector('.decaf-git-file-toggle');
		if (fan?.instanceOf(HTMLElement)) paintFan(fan, open);
		const head = wrap.querySelector('.decaf-git-file');
		if (!head) return false;
		for (const child of Array.from(wrap.children)) {
			if (child !== head) child.remove();
		}
		if (open) drawGitDiff(wrap, file.text || '(no diff)');
	}
	return true;
}

async function openLogCommit(folder: string, rules: readonly PermissionRule[], commit: string, state: GitClientUiState, redraw: () => Promise<void>): Promise<void> {
	state.openCommit = commit;
	state.logOpenFiles = new Set();
	state.logDetailScroll = 0;
	const detail = state.logMark && state.logMark !== commit
		? await readGitLogRangeDiff(folder, state.logMark, commit, state.log, rules)
		: await readGitLogDetail(folder, commit, state.log, rules);
	if ('error' in detail) {
		state.logDetail = detail.error;
		state.logFiles = [];
		state.logBranches = [];
	} else {
		state.logDetail = detail.text;
		state.logFiles = detail.files.map((file) => ({
			path: file.newPath || file.oldPath,
			text: [file.preamble.join('\n'), ...file.hunks.map((hunk) => `${hunk.header}\n${hunk.lines.join('\n')}`)].filter((part) => part.length > 0).join('\n'),
		}));
		state.logBranches = detail.branches;
	}
	if (!await paintLogSelection(state)) await refreshGit(state, 'log', redraw);
}

async function paintLogSelection(state: GitClientUiState): Promise<boolean> {
	const mount = liveLogMount(state);
	if (!mount) return false;
	for (const row of Array.from(mount.pane.querySelectorAll('.decaf-git-log-row'))) {
		if (!row.instanceOf(HTMLElement)) continue;
		row.toggleClass('is-selected', row.getAttribute('data-commit') === state.openCommit);
	}
	const selected = mount.pane.querySelector('.decaf-git-log-row.is-selected');
	if (selected?.instanceOf(HTMLElement)) scrollLogRowIntoPane(mount.pane, selected);
	await paintLogDetail(state, mount.redraw);
	return true;
}

function scrollLogRowIntoPane(pane: HTMLElement, row: HTMLElement): void {
	const paneBox = pane.getBoundingClientRect();
	const rowBox = row.getBoundingClientRect();
	if (rowBox.top < paneBox.top) pane.scrollTop -= paneBox.top - rowBox.top;
	else if (rowBox.bottom > paneBox.bottom) pane.scrollTop += rowBox.bottom - paneBox.bottom;
}

async function paintLogDetail(state: GitClientUiState, redraw: () => Promise<void>): Promise<void> {
	const mount = liveLogMount(state);
	if (!mount || !state.openCommit) {
		await refreshGit(state, 'log', redraw);
		return;
	}
	const found = mount.split.querySelector('.decaf-git-log-detail');
	let detail: HTMLElement;
	if (found?.instanceOf(HTMLElement)) {
		detail = found;
	} else {
		mount.split.addClass('is-split');
		detail = mount.split.createDiv({ cls: 'decaf-git-log-detail' });
		bindLogSplit(mount.split, detail, state);
		const pane = detail;
		pane.addEventListener('scroll', () => {
			state.logDetailScroll = pane.scrollTop;
		});
	}
	detail.empty();
	await drawLogDetail(mount.app, detail, mount.folder, mount.rules, mount.loaded, mount.log, state, redraw);
	detail.scrollTop = state.logDetailScroll;
}

function liveLogMount(state: GitClientUiState): GitLogMount | null {
	const mount = state.logMount;
	if (!mount || !mount.pane.isConnected || !mount.split.isConnected) return null;
	return mount;
}

async function markOrDiff(folder: string, rules: readonly PermissionRule[], state: GitClientUiState, redraw: () => Promise<void>): Promise<void> {
	if (!state.openCommit) return;
	if (!state.logMark || state.logMark === state.openCommit) {
		state.logMark = state.openCommit;
		await paintLogDetail(state, redraw);
		return;
	}
	await openLogCommit(folder, rules, state.openCommit, state, redraw);
}

async function goToLogRev(folder: string, rules: readonly PermissionRule[], log: GitLogLoad, state: GitClientUiState, redraw: () => Promise<void>): Promise<void> {
	const commits = log.rows.flatMap((row) => row.commit ? [row.commit] : []);
	const found = gitLogJump(commits, state.logJump);
	if (!found) {
		state.logNote = 'That revision is not in this log.';
		await refreshGit(state, 'log', redraw);
		return;
	}
	state.logNote = '';
	await openLogCommit(folder, rules, found.id, state, redraw);
}

async function jumpMatch(folder: string, rules: readonly PermissionRule[], state: GitClientUiState, redraw: () => Promise<void>, step: number): Promise<void> {
	if (state.logHits.length === 0) return;
	state.logMatch = (state.logMatch + step + state.logHits.length) % state.logHits.length;
	const id = state.logHits[state.logMatch];
	if (!id) return;
	await openLogCommit(folder, rules, id, state, redraw);
}

function foldLog(panel: HTMLElement, title: string, state: GitClientUiState): HTMLElement {
	const open = state.folds[title] === true;
	const wrap = panel.createDiv({ cls: 'decaf-git-section' });
	const heading = wrap.createEl('button', { cls: 'decaf-git-fold', text: `${open ? '▾' : '▸'} ${title}`, attr: { type: 'button' } });
	const body = wrap.createDiv({ cls: 'decaf-git-section-body' });
	if (!open) body.hide();
	heading.addEventListener('click', () => {
		const nowOpen = state.folds[title] === true;
		state.folds[title] = !nowOpen;
		if (nowOpen) body.hide();
		else body.show();
		heading.setText(`${nowOpen ? '▸' : '▾'} ${title}`);
	});
	return body;
}

function logField(parent: HTMLElement, label: string, value: string, set: (value: string) => void, refresh: () => void): void {
	const row = parent.createDiv({ cls: 'decaf-menu-field' });
	row.createSpan({ text: label });
	const input = row.createEl('input', { attr: { type: 'text' } });
	input.value = value;
	input.addEventListener('input', () => set(input.value));
	input.addEventListener('keydown', (event) => {
		if (event.key === 'Enter') refresh();
	});
}

function logCheck(parent: HTMLElement, label: string, value: boolean, set: (value: boolean) => void, refresh: () => void): void {
	const row = parent.createEl('label', { cls: 'decaf-git-check' });
	const box = row.createEl('input', { attr: { type: 'checkbox' } });
	box.checked = value;
	box.addEventListener('change', () => {
		set(box.checked);
		refresh();
	});
	row.createSpan({ text: label });
}

function isLogKind(value: string): value is GitLogKind {
	return [
		'current', 'head', 'related', 'other', 'local', 'all-branches', 'all', 'reflog-objects',
		'matching-branches', 'matching-tags', 'merged', 'reflog-current', 'reflog-other', 'reflog-head',
		'wip-index', 'wip-worktree', 'shortlog', 'cherry',
	].includes(value);
}

function isFindField(value: string): value is GitLogFindField {
	return value === 'all' || value === 'headline' || value === 'comment' || value === 'author' || value === 'committer';
}

function isLogOrder(value: string): value is GitLogOrder {
	return value === 'default' || value === 'topo' || value === 'author-date' || value === 'date';
}


function drawToolbar(app: App, panel: HTMLElement, folder: string, rules: readonly PermissionRule[], loaded: GitClientSnapshot, state: GitClientUiState, redraw: () => Promise<void>): void {
	const row = panel.createDiv({ cls: 'decaf-git-toolbar' });
	row.createEl('button', { text: 'Fetch', attr: { type: 'button' } }).addEventListener('click', () => {
		void run(state, redraw, () => fetchGitClient(folder, rules));
	});
	row.createEl('button', { text: 'Pull', attr: { type: 'button' } }).addEventListener('click', () => {
		void run(state, redraw, () => pullGitClient(folder, rules));
	});
	row.createEl('button', { text: 'Push', attr: { type: 'button' } }).addEventListener('click', () => {
		void (async () => {
			if (state.force && !await askConfirm(app, 'Force push', 'Force-push with --force-with-lease?', 'Force push')) return;
			await run(state, redraw, () => pushGitClient(folder, state.force, rules));
		})();
	});
	const force = row.createEl('label', { cls: 'decaf-git-check' });
	const box = force.createEl('input', { attr: { type: 'checkbox' } });
	box.checked = state.force;
	box.addEventListener('change', () => {
		state.force = box.checked;
	});
	force.createSpan({ text: 'Force with lease' });
	void loaded;
}

function drawCommit(panel: HTMLElement, folder: string, rules: readonly PermissionRule[], state: GitClientUiState, redraw: () => Promise<void>): void {
	const box = panel.createDiv({ cls: 'decaf-git-commit' });
	const area = box.createEl('textarea', { attr: { placeholder: 'Commit message', rows: '3' } });
	area.value = state.message;
	area.addEventListener('input', () => {
		state.message = area.value;
	});
	const row = box.createDiv({ cls: 'decaf-git-toolbar' });
	const kind = row.createEl('select');
	for (const choice of [
		{ value: 'commit', label: 'Commit' },
		{ value: 'reword', label: 'Reword' },
		{ value: 'extend', label: 'Extend' },
		{ value: 'fixup', label: 'Fixup' },
		{ value: 'squash', label: 'Squash' },
	]) {
		const option = kind.createEl('option', { text: choice.label });
		option.value = choice.value;
	}
	kind.value = state.commitKind;
	kind.addEventListener('change', () => {
		if (kind.value === 'commit' || kind.value === 'reword' || kind.value === 'extend' || kind.value === 'fixup' || kind.value === 'squash') state.commitKind = kind.value;
		void refreshGit(state, 'status', redraw);
	});
	const amend = row.createEl('label', { cls: 'decaf-git-check' });
	const boxAmend = amend.createEl('input', { attr: { type: 'checkbox' } });
	boxAmend.checked = state.amend;
	boxAmend.addEventListener('change', () => {
		state.amend = boxAmend.checked;
	});
	amend.createSpan({ text: 'Amend' });
	if (state.commitKind === 'fixup' || state.commitKind === 'squash') {
		const commit = row.createEl('input', { attr: { type: 'text', placeholder: 'Commit' } });
		commit.value = state.fields.commit ?? '';
		commit.addEventListener('input', () => {
			state.fields.commit = commit.value;
		});
	}
	row.createEl('button', { text: state.commitKind === 'commit' ? 'Commit' : labelKind(state.commitKind), attr: { type: 'button' } }).addEventListener('click', () => {
		void run(state, redraw, async () => {
			if (state.commitKind === 'commit') return commitGitClient(folder, state.message, state.amend, rules);
			return commitGitVariant(folder, state.commitKind, state.message, state.fields.commit ?? '', rules);
		});
	});
}

function drawConflict(app: App, panel: HTMLElement, folder: string, rules: readonly PermissionRule[], loaded: GitClientSnapshot, state: GitClientUiState, redraw: () => Promise<void>): void {
	const box = panel.createDiv({ cls: 'decaf-git-conflict' });
	box.createDiv({ text: `A ${loaded.conflict} is in progress.` });
	if (loaded.conflicts.length > 0) box.createDiv({ text: loaded.conflicts.join(', ') });
	const row = box.createDiv({ cls: 'decaf-git-toolbar' });
	row.createEl('button', { text: 'Abort', attr: { type: 'button' } }).addEventListener('click', () => {
		void (async () => {
			if (!await askConfirm(app, 'Abort', `Abort the ${loaded.conflict}?`, 'Abort')) return;
			const action = loaded.conflict === 'merge' ? 'merge-abort' : loaded.conflict === 'rebase' ? 'rebase-abort' : loaded.conflict === 'cherry-pick' ? 'cherry-pick-abort' : 'revert-abort';
			await run(state, redraw, () => runGitClientMore(folder, action, {}, {}, rules));
		})();
	});
	if (loaded.conflict === 'rebase') {
		row.createEl('button', { text: 'Continue', attr: { type: 'button' } }).addEventListener('click', () => {
			void run(state, redraw, () => runGitClientMore(folder, 'rebase-continue', {}, {}, rules));
		});
		row.createEl('button', { text: 'Skip', attr: { type: 'button' } }).addEventListener('click', () => {
			void run(state, redraw, () => runGitClientMore(folder, 'rebase-skip', {}, {}, rules));
		});
	}
}

async function drawBranches(
	app: App,
	panel: HTMLElement,
	folder: string,
	rules: readonly PermissionRule[],
	loaded: GitClientSnapshot,
	state: GitClientUiState,
	redraw: () => Promise<void>,
): Promise<void> {
	const groups = await loadGitBranches(folder, rules);
	if (!panel.isConnected) return;
	if ('error' in groups) {
		panel.createDiv({ cls: 'decaf-project-error', text: groups.error });
		return;
	}
	if (!state.branchReady) {
		state.branchSelected = loaded.currentBranch;
		state.branchReady = true;
	} else if (!state.branchSelected || !branchNamed(groups, state.branchSelected)) {
		state.branchSelected = loaded.currentBranch;
		state.branchOpenCommit = null;
		state.branchOpenFiles = new Set();
	}
	const body = panel.createDiv({ cls: 'decaf-git-branches-body' });
	drawBranchCreate(body, folder, rules, state, redraw);
	const list = body.createDiv({ cls: 'decaf-git-branch-list' });
	drawBranchGroup(app, list, folder, rules, 'Local branches', groups.local, false, state, redraw);
	for (const remote of groups.remotes) {
		drawBranchGroup(app, list, folder, rules, remote.name, remote.branches, true, state, redraw);
	}
	list.scrollTop = state.branchListScroll;
	list.addEventListener('scroll', () => {
		state.branchListScroll = list.scrollTop;
	});
	const split = body.createDiv({ cls: 'decaf-git-log-split' });
	const pane = split.createDiv({ cls: 'decaf-git-log-pane' });
	let log: GitLogLoad | null = null;
	if (state.branchSelected) {
		const query = emptyGitLogQuery();
		query.kind = 'other';
		query.revs = state.branchSelected;
		query.limit = GIT_BRANCH_LOG_LIMIT;
		const loadedLog = await loadGitLog(folder, query, rules);
		if (!panel.isConnected) return;
		if ('error' in loadedLog) pane.createDiv({ cls: 'decaf-project-error', text: loadedLog.error });
		else {
			log = loadedLog;
			drawBranchLogRows(pane, folder, rules, loadedLog, state, redraw);
		}
	}
	pane.scrollTop = state.branchCommitScroll;
	pane.addEventListener('scroll', () => {
		state.branchCommitScroll = pane.scrollTop;
	});
	if (state.branchOpenCommit && log) {
		split.addClass('is-split');
		const detail = split.createDiv({ cls: 'decaf-git-log-detail' });
		bindBranchSplit(split, detail, state);
		drawBranchDetail(detail, log, state, redraw);
		detail.scrollTop = state.branchDetailScroll;
		detail.addEventListener('scroll', () => {
			state.branchDetailScroll = detail.scrollTop;
		});
	}
	if (panel.isConnected) {
		state.branchMount = { app, folder, rules, loaded, groups, log, panel, list, split, redraw };
	}
}

function drawBranchCreate(panel: HTMLElement, folder: string, rules: readonly PermissionRule[], state: GitClientUiState, redraw: () => Promise<void>): void {
	const row = panel.createDiv({ cls: 'decaf-git-toolbar' });
	const name = row.createEl('input', { attr: { type: 'text', placeholder: 'New branch' } });
	name.value = state.fields.branchName ?? '';
	name.addEventListener('input', () => {
		state.fields.branchName = name.value;
	});
	const start = gitBranchCreateStart(state.branchOpenCommit);
	row.createSpan({ cls: 'decaf-git-header-detail', text: start === 'HEAD' ? 'Starts at HEAD' : `Starts at ${start.slice(0, 7)}` });
	row.createEl('button', { text: 'Create branch', attr: { type: 'button' } }).addEventListener('click', () => {
		void run(state, redraw, async () => {
			const branch = (state.fields.branchName ?? '').trim();
			const result = await createGitBranch(folder, branch, rules, gitBranchCreateStart(state.branchOpenCommit));
			if (!('error' in result)) {
				state.branchSelected = branch;
				state.branchOpenCommit = null;
				state.branchOpenFiles = new Set();
				state.fields.branchName = '';
			}
			return result;
		});
	});
}

function drawBranchGroup(
	app: App,
	panel: HTMLElement,
	folder: string,
	rules: readonly PermissionRule[],
	title: string,
	branches: GitBranchRef[],
	remote: boolean,
	state: GitClientUiState,
	redraw: () => Promise<void>,
): void {
	const body = foldSection(panel, title, state, true);
	if (branches.length === 0) {
		body.createDiv({ cls: 'decaf-empty', text: remote ? 'No branches.' : 'No local branches.' });
		return;
	}
	for (const branch of branches) drawBranchRow(app, body, folder, rules, branch, remote, state, redraw);
}

function drawBranchRow(
	app: App,
	panel: HTMLElement,
	folder: string,
	rules: readonly PermissionRule[],
	branch: GitBranchRef,
	remote: boolean,
	state: GitClientUiState,
	redraw: () => Promise<void>,
): void {
	const selected = state.branchSelected === branch.name;
	const row = panel.createDiv({
		cls: ['decaf-git-branch-row', selected ? 'is-selected' : '', branch.current ? 'is-current' : ''].filter((part) => part.length > 0).join(' '),
		attr: { 'data-branch': branch.name },
	});
	row.createEl('button', { cls: 'decaf-git-branch-name', text: branch.name, attr: { type: 'button' } }).addEventListener('click', () => {
		void selectGitBranch(folder, rules, branch.name, state, redraw);
	});
	row.createSpan({ cls: 'decaf-git-branch-subject', text: branch.subject || '(no subject)' });
	row.createSpan({ cls: 'decaf-git-branch-distance', text: formatGitBranchDistance(branch.ahead, branch.behind) });
	if (!branch.current) {
		row.createEl('button', { text: 'Switch', attr: { type: 'button' } }).addEventListener('click', () => {
			void run(state, redraw, () => remote ? switchGitRemoteBranch(folder, branch.name, rules) : switchGitBranch(folder, branch.name, rules));
		});
	}
	if (!remote) {
		row.createEl('button', { text: 'Rename', attr: { type: 'button' } }).addEventListener('click', () => {
			void (async () => {
				const next = await askText(app, 'Rename branch', `Rename ${branch.name}`, branch.name, 'Rename');
				if (next === null) return;
				await run(state, redraw, async () => {
					const result = await renameGitBranch(folder, branch.name, next, rules);
					if (!('error' in result) && state.branchSelected === branch.name) state.branchSelected = next.trim();
					return result;
				});
			})();
		});
		row.createEl('button', { text: 'Delete', attr: { type: 'button' } }).addEventListener('click', () => {
			void (async () => {
				if (!await askConfirm(app, 'Delete branch', `Delete ${branch.name}?`, 'Delete')) return;
				await run(state, redraw, async () => {
					const result = await deleteGitBranch(folder, branch.name, false, rules);
					if (!('error' in result) && state.branchSelected === branch.name) state.branchSelected = null;
					return result;
				});
			})();
		});
	}
}

function drawBranchLogRows(panel: HTMLElement, folder: string, rules: readonly PermissionRule[], log: GitLogLoad, state: GitClientUiState, redraw: () => Promise<void>): void {
	const list = panel.createDiv({ cls: 'decaf-git-log' });
	if (log.rows.length === 0) {
		list.createDiv({ cls: 'decaf-empty', text: 'No commits.' });
		return;
	}
	for (const row of log.rows) {
		if (!row.commit) {
			list.createDiv({ cls: 'decaf-git-log-graph', text: row.graph });
			continue;
		}
		const commit = row.commit;
		const line = list.createDiv({
			cls: ['decaf-git-log-row', 'is-commit', state.branchOpenCommit === commit.id ? 'is-selected' : '', commit.head ? 'is-head' : ''].filter((part) => part.length > 0).join(' '),
			attr: { 'data-commit': commit.id },
		});
		drawLogGraph(line, row.graph, commit.head);
		const hash = line.createEl('button', { cls: 'decaf-git-log-hash', text: commit.short, attr: { type: 'button' } });
		hash.addEventListener('click', () => {
			void openBranchCommit(folder, rules, commit.id, state, redraw);
		});
		for (const ref of commit.refs) {
			line.createSpan({ cls: `decaf-git-log-ref is-${ref.kind}${ref.current ? ' is-current' : ''}`, text: ref.name });
		}
		line.createSpan({ cls: 'decaf-git-log-subject', text: commit.subject || '(no subject)' });
		line.createSpan({ cls: 'decaf-git-log-author', text: commit.author, attr: { title: commit.author } });
		line.createSpan({ cls: 'decaf-git-log-age', text: formatGitLogDate(commit.authorDate) });
	}
}

function drawBranchDetail(panel: HTMLElement, log: GitLogLoad | null, state: GitClientUiState, redraw: () => Promise<void>): void {
	const commits = log?.rows.flatMap((row) => row.commit ? [row.commit] : []) ?? [];
	const current = commits.find((commit) => commit.id === state.branchOpenCommit) ?? null;
	panel.createDiv({ cls: 'decaf-git-header-name', text: state.branchOpenCommit ?? '' });
	if (current) {
		panel.createDiv({ text: current.subject });
		panel.createDiv({ cls: 'decaf-git-header-detail', text: `${current.author} · ${formatGitLogDate(current.authorDate) || current.authorDate}` });
	}
	drawBranchFiles(panel, state, redraw);
}

function drawBranchFiles(box: HTMLElement, state: GitClientUiState, redraw: () => Promise<void>): void {
	if (state.branchFiles.length === 0) {
		drawGitDiff(box, state.branchDetail || '(no diff)');
		return;
	}
	const lead = gitLogDetailLead(state.branchDetail);
	if (lead) drawGitDiff(box, lead);
	const files = box.createDiv({ cls: 'decaf-git-log-files' });
	const paths = state.branchFiles.map((file) => file.path);
	files.createEl('button', {
		cls: 'decaf-git-log-fold-all',
		text: gitLogAllOpen(paths, state.branchOpenFiles) ? 'Fold all' : 'Unfold all',
		attr: { type: 'button' },
	}).addEventListener('click', () => {
		const nowAll = gitLogAllOpen(paths, state.branchOpenFiles);
		state.branchOpenFiles = nowAll ? new Set() : new Set(paths);
		if (!paintBranchFolds(state)) void paintBranchDetail(state, redraw);
	});
	for (const file of state.branchFiles) {
		const open = state.branchOpenFiles.has(file.path);
		const wrap = files.createDiv({ cls: 'decaf-git-file-fold', attr: { 'data-branch-file': file.path } });
		const row = wrap.createDiv({ cls: 'decaf-git-file' });
		drawFileFan(row, file.path, open, () => {
			if (state.branchOpenFiles.has(file.path)) state.branchOpenFiles.delete(file.path);
			else state.branchOpenFiles.add(file.path);
			if (!paintBranchFolds(state)) void paintBranchDetail(state, redraw);
		});
		if (open) drawGitDiff(wrap, file.text || '(no diff)');
	}
}

function paintBranchFolds(state: GitClientUiState): boolean {
	const mount = liveBranchMount(state);
	if (!mount) return false;
	const detail = mount.split.querySelector('.decaf-git-log-detail');
	if (!detail?.instanceOf(HTMLElement)) return false;
	const paths = state.branchFiles.map((file) => file.path);
	const all = detail.querySelector('.decaf-git-log-fold-all');
	if (all?.instanceOf(HTMLElement)) all.setText(gitLogAllOpen(paths, state.branchOpenFiles) ? 'Fold all' : 'Unfold all');
	for (const file of state.branchFiles) {
		let wrap: HTMLElement | null = null;
		for (const found of Array.from(detail.querySelectorAll('.decaf-git-file-fold'))) {
			if (found.instanceOf(HTMLElement) && found.getAttribute('data-branch-file') === file.path) wrap = found;
		}
		if (!wrap) return false;
		const open = state.branchOpenFiles.has(file.path);
		const fan = wrap.querySelector('.decaf-git-file-toggle');
		if (fan?.instanceOf(HTMLElement)) paintFan(fan, open);
		const head = wrap.querySelector('.decaf-git-file');
		if (!head) return false;
		for (const child of Array.from(wrap.children)) {
			if (child !== head) child.remove();
		}
		if (open) drawGitDiff(wrap, file.text || '(no diff)');
	}
	return true;
}

async function selectGitBranch(folder: string, rules: readonly PermissionRule[], branch: string, state: GitClientUiState, redraw: () => Promise<void>): Promise<void> {
	state.branchSelected = branch;
	state.branchOpenCommit = null;
	state.branchOpenFiles = new Set();
	state.branchCommitScroll = 0;
	state.branchDetailScroll = 0;
	if (!await paintBranchSelection(state)) await refreshGit(state, 'branches', redraw);
}

async function openBranchCommit(folder: string, rules: readonly PermissionRule[], commit: string, state: GitClientUiState, redraw: () => Promise<void>): Promise<void> {
	state.branchOpenCommit = commit;
	state.branchOpenFiles = new Set();
	state.branchDetailScroll = 0;
	const detail = await readGitLogDetail(folder, commit, emptyGitLogQuery(), rules);
	if ('error' in detail) {
		state.branchDetail = detail.error;
		state.branchFiles = [];
	} else {
		state.branchDetail = detail.text;
		state.branchFiles = detail.files.map((file) => ({
			path: file.newPath || file.oldPath,
			text: [file.preamble.join('\n'), ...file.hunks.map((hunk) => `${hunk.header}\n${hunk.lines.join('\n')}`)].filter((part) => part.length > 0).join('\n'),
		}));
	}
	if (!await paintBranchCommit(state)) await refreshGit(state, 'branches', redraw);
}

async function paintBranchSelection(state: GitClientUiState): Promise<boolean> {
	const mount = liveBranchMount(state);
	if (!mount || !state.branchSelected) return false;
	for (const row of Array.from(mount.list.querySelectorAll('.decaf-git-branch-row'))) {
		if (!row.instanceOf(HTMLElement)) continue;
		row.toggleClass('is-selected', row.getAttribute('data-branch') === state.branchSelected);
	}
	const query = emptyGitLogQuery();
	query.kind = 'other';
	query.revs = state.branchSelected;
	query.limit = GIT_BRANCH_LOG_LIMIT;
	const loadedLog = await loadGitLog(mount.folder, query, mount.rules);
	const live = liveBranchMount(state);
	if (!live) return false;
	live.log = 'error' in loadedLog ? null : loadedLog;
	live.split.empty();
	live.split.removeClass('is-split');
	const pane = live.split.createDiv({ cls: 'decaf-git-log-pane' });
	if ('error' in loadedLog) pane.createDiv({ cls: 'decaf-project-error', text: loadedLog.error });
	else drawBranchLogRows(pane, live.folder, live.rules, loadedLog, state, live.redraw);
	pane.scrollTop = state.branchCommitScroll;
	pane.addEventListener('scroll', () => {
		state.branchCommitScroll = pane.scrollTop;
	});
	paintBranchStart(state);
	return true;
}

async function paintBranchCommit(state: GitClientUiState): Promise<boolean> {
	const mount = liveBranchMount(state);
	if (!mount || !state.branchOpenCommit) return false;
	for (const row of Array.from(mount.split.querySelectorAll('.decaf-git-log-row'))) {
		if (!row.instanceOf(HTMLElement)) continue;
		row.toggleClass('is-selected', row.getAttribute('data-commit') === state.branchOpenCommit);
	}
	await paintBranchDetail(state, mount.redraw);
	paintBranchStart(state);
	return true;
}

async function paintBranchDetail(state: GitClientUiState, redraw: () => Promise<void>): Promise<void> {
	const mount = liveBranchMount(state);
	if (!mount || !state.branchOpenCommit) {
		await refreshGit(state, 'branches', redraw);
		return;
	}
	const found = mount.split.querySelector('.decaf-git-log-detail');
	let detail: HTMLElement;
	if (found?.instanceOf(HTMLElement)) {
		detail = found;
	} else {
		mount.split.addClass('is-split');
		detail = mount.split.createDiv({ cls: 'decaf-git-log-detail' });
		bindBranchSplit(mount.split, detail, state);
		const pane = detail;
		pane.addEventListener('scroll', () => {
			state.branchDetailScroll = pane.scrollTop;
		});
	}
	detail.empty();
	drawBranchDetail(detail, mount.log, state, redraw);
	detail.scrollTop = state.branchDetailScroll;
}

function paintBranchStart(state: GitClientUiState): void {
	const mount = liveBranchMount(state);
	if (!mount) return;
	const note = mount.panel.querySelector('.decaf-git-toolbar .decaf-git-header-detail');
	if (!note?.instanceOf(HTMLElement)) return;
	const start = gitBranchCreateStart(state.branchOpenCommit);
	note.setText(start === 'HEAD' ? 'Starts at HEAD' : `Starts at ${start.slice(0, 7)}`);
}

function bindBranchSplit(split: HTMLElement, detail: HTMLElement, state: GitClientUiState): void {
	const apply = (share: number) => {
		state.branchSplit = gitLogSplitShare(share);
		split.setCssProps({ '--decaf-git-log-detail': `${state.branchSplit * 100}%` });
	};
	apply(state.branchSplit);
	const handle = split.createDiv({
		cls: 'decaf-git-log-resize',
		attr: {
			role: 'separator',
			'aria-orientation': 'horizontal',
			'aria-label': 'Resize the commit detail',
			title: 'Drag to resize',
		},
	});
	split.insertBefore(handle, detail);
	handle.addEventListener('pointerdown', (event) => {
		if (event.button !== 0) return;
		event.preventDefault();
		const startY = event.clientY;
		const startShare = state.branchSplit;
		const height = split.getBoundingClientRect().height;
		handle.setPointerCapture(event.pointerId);
		split.ownerDocument.body.classList.add('decaf-resizing-git-log');
		const move = (ev: PointerEvent) => {
			if (height <= 0) return;
			apply(startShare + (startY - ev.clientY) / height);
		};
		const finish = (ev: PointerEvent) => {
			handle.removeEventListener('pointermove', move);
			handle.removeEventListener('pointerup', finish);
			handle.removeEventListener('pointercancel', finish);
			split.ownerDocument.body.classList.remove('decaf-resizing-git-log');
			if (handle.hasPointerCapture(ev.pointerId)) handle.releasePointerCapture(ev.pointerId);
		};
		handle.addEventListener('pointermove', move);
		handle.addEventListener('pointerup', finish);
		handle.addEventListener('pointercancel', finish);
	});
}

function liveBranchMount(state: GitClientUiState): GitBranchMount | null {
	const mount = state.branchMount;
	if (!mount || !mount.panel.isConnected || !mount.list.isConnected || !mount.split.isConnected) return null;
	return mount;
}

function branchNamed(groups: GitBranchGroups, name: string): boolean {
	if (groups.local.some((branch) => branch.name === name)) return true;
	return groups.remotes.some((remote) => remote.branches.some((branch) => branch.name === name));
}

async function drawRemotes(
	app: App,
	panel: HTMLElement,
	folder: string,
	rules: readonly PermissionRule[],
	state: GitClientUiState,
	redraw: () => Promise<void>,
): Promise<void> {
	const remotes = await loadGitRemotes(folder, rules);
	if (!panel.isConnected) return;
	if ('error' in remotes) {
		panel.createDiv({ cls: 'decaf-project-error', text: remotes.error });
		return;
	}
	if (!state.remoteReady) {
		state.remoteSelected = gitRemoteDefaultSelection(remotes);
		state.remoteReady = true;
	} else if (!state.remoteSelected || !gitRemoteNamed(remotes, state.remoteSelected)) {
		state.remoteSelected = gitRemoteDefaultSelection(remotes);
	}
	const body = panel.createDiv({ cls: 'decaf-git-remotes-body' });
	const toolbar = body.createDiv({ cls: 'decaf-git-toolbar' });
	toolbar.createEl('button', { text: 'Add remote', attr: { type: 'button' } }).addEventListener('click', () => {
		void (async () => {
			const asked = await askRemote(app, 'Add remote', 'Add');
			if (!asked) return;
			const name = asked.name.trim();
			await run(state, redraw, async () => {
				const added = await addGitRemote(folder, name, asked.url, rules);
				if ('error' in added) return added;
				state.remoteSelected = name;
				return fetchGitRemote(folder, name, rules);
			});
		})();
	});
	const list = body.createDiv({ cls: 'decaf-git-remote-list' });
	if (remotes.length === 0) list.createDiv({ cls: 'decaf-empty', text: 'No remotes.' });
	for (const remote of remotes) drawRemoteRow(list, remote, state, redraw);
	list.scrollTop = state.remoteListScroll;
	list.addEventListener('scroll', () => {
		state.remoteListScroll = list.scrollTop;
	});
	const detail = body.createDiv({ cls: 'decaf-git-remote-detail' });
	drawRemoteDetail(app, detail, folder, rules, remotes, state, redraw);
	if (panel.isConnected) {
		state.remoteMount = { app, folder, rules, remotes, panel, list, detail, redraw };
	}
}

function drawRemoteRow(panel: HTMLElement, remote: GitRemoteRef, state: GitClientUiState, redraw: () => Promise<void>): void {
	const selected = state.remoteSelected === remote.name;
	const row = panel.createDiv({
		cls: ['decaf-git-remote-row', selected ? 'is-selected' : ''].filter((part) => part.length > 0).join(' '),
		attr: { 'data-remote': remote.name },
	});
	row.createEl('button', { cls: 'decaf-git-remote-name', text: remote.name, attr: { type: 'button' } }).addEventListener('click', () => {
		void selectGitRemote(remote.name, state, redraw);
	});
	const urls = row.createDiv({ cls: 'decaf-git-remote-urls' });
	urls.createDiv({ cls: 'decaf-git-remote-url', text: `Fetch ${redactGitRemoteText(remote.fetchUrl)}` });
	urls.createDiv({ cls: 'decaf-git-remote-url', text: `Push ${redactGitRemoteText(remote.pushUrl)}` });
}

function drawRemoteDetail(
	app: App,
	panel: HTMLElement,
	folder: string,
	rules: readonly PermissionRule[],
	remotes: GitRemoteRef[],
	state: GitClientUiState,
	redraw: () => Promise<void>,
): void {
	const remote = state.remoteSelected ? gitRemoteNamed(remotes, state.remoteSelected) : null;
	if (!remote) {
		panel.createDiv({ cls: 'decaf-empty', text: remotes.length === 0 ? 'Add a remote to fetch from it.' : 'Select a remote.' });
		return;
	}
	const actions = panel.createDiv({ cls: 'decaf-git-toolbar' });
	actions.createEl('button', { text: 'Fetch', attr: { type: 'button' } }).addEventListener('click', () => {
		void run(state, redraw, () => fetchGitRemote(folder, remote.name, rules));
	});
	actions.createEl('button', { text: 'Rename', attr: { type: 'button' } }).addEventListener('click', () => {
		void (async () => {
			const next = await askText(app, 'Rename remote', `Rename ${remote.name}`, remote.name, 'Rename');
			if (next === null) return;
			await run(state, redraw, async () => {
				const result = await renameGitRemote(folder, remote.name, next, rules);
				if (!('error' in result) && state.remoteSelected === remote.name) state.remoteSelected = next.trim();
				return result;
			});
		})();
	});
	actions.createEl('button', { text: 'Remove', attr: { type: 'button' } }).addEventListener('click', () => {
		void (async () => {
			if (!await askConfirm(app, 'Remove remote', `Remove ${remote.name}? Its remote-tracking branches go with it. Local branches stay.`, 'Remove')) return;
			await run(state, redraw, async () => {
				const result = await removeGitRemote(folder, remote.name, rules);
				if (!('error' in result) && state.remoteSelected === remote.name) state.remoteSelected = null;
				return result;
			});
		})();
	});
	actions.createEl('button', { text: 'Prune', attr: { type: 'button' } }).addEventListener('click', () => {
		void (async () => {
			if (!await askConfirm(app, 'Prune remote', `Prune stale remote-tracking branches for ${remote.name}?`, 'Prune')) return;
			await run(state, redraw, () => pruneGitRemote(folder, remote.name, rules));
		})();
	});
	actions.createEl('button', { text: 'Change fetch URL', attr: { type: 'button' } }).addEventListener('click', () => {
		void changeRemoteUrl(app, folder, rules, remote, false, state, redraw);
	});
	actions.createEl('button', { text: 'Change push URL', attr: { type: 'button' } }).addEventListener('click', () => {
		void changeRemoteUrl(app, folder, rules, remote, true, state, redraw);
	});
}

async function changeRemoteUrl(
	app: App,
	folder: string,
	rules: readonly PermissionRule[],
	remote: GitRemoteRef,
	push: boolean,
	state: GitClientUiState,
	redraw: () => Promise<void>,
): Promise<void> {
	const current = push ? remote.pushUrl : remote.fetchUrl;
	const shown = redactGitRemoteText(current);
	const next = await askText(app, push ? 'Change push URL' : 'Change fetch URL', remote.name, shown, 'Change');
	if (next === null) return;
	if (next.trim() === shown && shown !== current) {
		state.error = 'Type a new URL. The current URL hides a password.';
		await refreshGit(state, 'remotes', redraw);
		return;
	}
	await run(state, redraw, () => setGitRemoteUrl(folder, remote.name, next, push, rules));
}

async function selectGitRemote(name: string, state: GitClientUiState, redraw: () => Promise<void>): Promise<void> {
	state.remoteSelected = name;
	if (!paintRemoteSelection(state)) await refreshGit(state, 'remotes', redraw);
}

function paintRemoteSelection(state: GitClientUiState): boolean {
	const mount = liveRemoteMount(state);
	if (!mount || !state.remoteSelected) return false;
	for (const row of Array.from(mount.list.querySelectorAll('.decaf-git-remote-row'))) {
		if (!row.instanceOf(HTMLElement)) continue;
		row.toggleClass('is-selected', row.getAttribute('data-remote') === state.remoteSelected);
	}
	mount.detail.empty();
	drawRemoteDetail(mount.app, mount.detail, mount.folder, mount.rules, mount.remotes, state, mount.redraw);
	return true;
}

function liveRemoteMount(state: GitClientUiState): GitRemoteMount | null {
	const mount = state.remoteMount;
	if (!mount || !mount.panel.isConnected || !mount.list.isConnected || !mount.detail.isConnected) return null;
	return mount;
}

async function drawTags(
	app: App,
	panel: HTMLElement,
	folder: string,
	rules: readonly PermissionRule[],
	state: GitClientUiState,
	redraw: () => Promise<void>,
): Promise<void> {
	if (!state.tagSortReady) {
		state.tagSort = gitTagSort(app.loadLocalStorage(GIT_TAG_SORT_KEY));
		state.tagDir = gitTagDir(app.loadLocalStorage(GIT_TAG_DIR_KEY), state.tagSort);
		state.tagSortReady = true;
	}
	const loaded = await loadGitTags(folder, rules);
	if (!panel.isConnected) return;
	if ('error' in loaded) {
		panel.createDiv({ cls: 'decaf-project-error', text: loaded.error });
		return;
	}
	const tags = sortGitTags(loaded, state.tagSort, state.tagDir);
	if (!state.tagReady) {
		state.tagSelected = gitTagDefaultSelection(tags);
		state.tagReady = true;
	} else if (!state.tagSelected || !gitTagNamed(tags, state.tagSelected)) {
		state.tagSelected = gitTagDefaultSelection(tags);
	}
	const body = panel.createDiv({ cls: 'decaf-git-tags-body' });
	const actions = body.createDiv({ cls: 'decaf-git-toolbar' });
	drawTagActions(app, actions, folder, rules, tags, state, redraw);
	drawTagHead(app, body, state, redraw);
	const list = body.createDiv({ cls: 'decaf-git-tag-list' });
	if (tags.length === 0) list.createDiv({ cls: 'decaf-empty', text: 'No tags.' });
	for (const tag of tags) drawTagRow(list, tag, state, redraw);
	fitTagColumns(body, tags);
	list.scrollTop = state.tagListScroll;
	list.addEventListener('scroll', () => {
		state.tagListScroll = list.scrollTop;
	});
	if (panel.isConnected) {
		state.tagMount = { app, folder, rules, tags, panel, actions, list, redraw };
	}
}

function drawTagActions(
	app: App,
	panel: HTMLElement,
	folder: string,
	rules: readonly PermissionRule[],
	tags: GitTagRef[],
	state: GitClientUiState,
	redraw: () => Promise<void>,
): void {
	panel.createEl('button', { text: 'Create tag', attr: { type: 'button' } }).addEventListener('click', () => {
		void (async () => {
			const asked = await askTag(app, 'Create tag', 'Create');
			if (!asked) return;
			const name = asked.name.trim();
			await run(state, redraw, async () => {
				const created = await createGitTag(folder, name, asked.commit, asked.message, rules);
				if (!('error' in created)) state.tagSelected = name;
				return created;
			});
		})();
	});
	const tag = state.tagSelected ? gitTagNamed(tags, state.tagSelected) : null;
	const checkout = panel.createEl('button', { text: 'Checkout', attr: { type: 'button' } });
	const push = panel.createEl('button', { text: 'Push', attr: { type: 'button' } });
	const remove = panel.createEl('button', { text: 'Delete', attr: { type: 'button' } });
	if (!tag) {
		checkout.disabled = true;
		push.disabled = true;
		remove.disabled = true;
		return;
	}
	checkout.addEventListener('click', () => {
		void (async () => {
			if (!await askConfirm(app, 'Checkout tag', `Checkout ${tag.name}? HEAD will be detached at that tag.`, 'Checkout')) return;
			await run(state, redraw, () => checkoutGitTag(folder, tag.name, rules));
		})();
	});
	push.addEventListener('click', () => {
		void pushSelectedTag(app, folder, rules, tag.name, state, redraw);
	});
	remove.addEventListener('click', () => {
		void (async () => {
			if (!await askConfirm(app, 'Delete tag', `Delete ${tag.name}? The deletion stays local.`, 'Delete')) return;
			await run(state, redraw, async () => {
				const result = await deleteGitTag(folder, tag.name, rules);
				if (!('error' in result) && state.tagSelected === tag.name) state.tagSelected = null;
				return result;
			});
		})();
	});
}

function drawTagHead(app: App, body: HTMLElement, state: GitClientUiState, redraw: () => Promise<void>): void {
	const head = body.createDiv({ cls: 'decaf-git-tag-head' });
	const names = head.createDiv({ cls: 'decaf-git-tag-name-head' });
	drawTagSortButton(app, names, 'name', 'Name', state, redraw);
	drawTagSortButton(app, names, 'version', 'Version', state, redraw);
	const dates = head.createDiv({ cls: 'decaf-git-tag-date-head' });
	drawTagSortButton(app, dates, 'date', 'Date', state, redraw);
	head.createSpan({ cls: 'decaf-git-tag-subject-head' });
}

function drawTagSortButton(
	app: App,
	parent: HTMLElement,
	id: GitTagSort,
	label: string,
	state: GitClientUiState,
	redraw: () => Promise<void>,
): void {
	const selected = state.tagSort === id;
	const mark = selected ? (state.tagDir === 'desc' ? ' ↓' : ' ↑') : '';
	parent.createEl('button', {
		cls: selected ? 'decaf-git-tag-sort is-active' : 'decaf-git-tag-sort',
		text: `${label}${mark}`,
		attr: { type: 'button' },
	}).addEventListener('click', () => {
		if (state.tagSort === id) state.tagDir = state.tagDir === 'desc' ? 'asc' : 'desc';
		else {
			state.tagSort = id;
			state.tagDir = gitTagDefaultDir(id);
		}
		app.saveLocalStorage(GIT_TAG_SORT_KEY, state.tagSort);
		app.saveLocalStorage(GIT_TAG_DIR_KEY, state.tagDir);
		void refreshGit(state, 'tags', redraw);
	});
}

function fitTagColumns(body: HTMLElement, tags: readonly GitTagRef[]): void {
	const nameHead = body.querySelector('.decaf-git-tag-name-head');
	const dateHead = body.querySelector('.decaf-git-tag-date-head');
	const nameWidth = gitTagNameWidth(tags);
	if (nameHead && nameHead.instanceOf(HTMLElement)) {
		nameHead.addClass('is-fit');
		const header = Math.ceil(nameHead.scrollWidth);
		nameHead.removeClass('is-fit');
		body.setCssProps({ '--decaf-git-tag-name': `max(${nameWidth}ch, ${header}px)` });
	} else body.setCssProps({ '--decaf-git-tag-name': `${nameWidth}ch` });
	if (dateHead && dateHead.instanceOf(HTMLElement)) {
		dateHead.addClass('is-fit');
		const header = Math.ceil(dateHead.scrollWidth);
		dateHead.removeClass('is-fit');
		body.setCssProps({ '--decaf-git-tag-date': `max(16ch, ${header}px)` });
	} else body.setCssProps({ '--decaf-git-tag-date': '16ch' });
}

function drawTagRow(panel: HTMLElement, tag: GitTagRef, state: GitClientUiState, redraw: () => Promise<void>): void {
	const selected = state.tagSelected === tag.name;
	const row = panel.createDiv({
		cls: ['decaf-git-tag-row', selected ? 'is-selected' : ''].filter((part) => part.length > 0).join(' '),
		attr: { 'data-tag': tag.name },
	});
	row.createEl('button', { cls: 'decaf-git-tag-name', text: tag.name, attr: { type: 'button', title: tag.name } }).addEventListener('click', () => {
		void selectGitTag(tag.name, state, redraw);
	});
	const date = formatGitTagDate(tag.date);
	row.createSpan({ cls: 'decaf-git-tag-date', text: date, attr: { title: date } });
	const subject = tag.subject || '(no subject)';
	row.createSpan({ cls: 'decaf-git-tag-subject', text: subject, attr: { title: subject } });
}

async function pushSelectedTag(
	app: App,
	folder: string,
	rules: readonly PermissionRule[],
	name: string,
	state: GitClientUiState,
	redraw: () => Promise<void>,
): Promise<void> {
	const usual = await usualGitRemote(folder, rules);
	let remote = 'error' in usual ? '' : usual.remote;
	if (!remote) {
		const remotes = await loadGitRemotes(folder, rules);
		if ('error' in remotes) {
			state.error = remotes.error;
			await refreshGit(state, 'tags', redraw);
			return;
		}
		if (remotes.length === 0) {
			state.error = 'That repository has no remote.';
			await refreshGit(state, 'tags', redraw);
			return;
		}
		if (remotes.length === 1) remote = remotes[0]?.name ?? '';
		else {
			const asked = await askText(app, 'Push tag', `Push ${name} to which remote?`, remotes[0]?.name ?? '', 'Push');
			if (asked === null) return;
			remote = asked.trim();
		}
	}
	if (!remote) return;
	if (!await askConfirm(app, 'Push tag', `Push ${name} to ${remote}?`, 'Push')) return;
	await run(state, redraw, () => pushGitTag(folder, name, remote, rules));
}

async function selectGitTag(name: string, state: GitClientUiState, redraw: () => Promise<void>): Promise<void> {
	state.tagSelected = name;
	if (!paintTagSelection(state)) await refreshGit(state, 'tags', redraw);
}

function paintTagSelection(state: GitClientUiState): boolean {
	const mount = liveTagMount(state);
	if (!mount || !state.tagSelected) return false;
	for (const row of Array.from(mount.list.querySelectorAll('.decaf-git-tag-row'))) {
		if (!row.instanceOf(HTMLElement)) continue;
		row.toggleClass('is-selected', row.getAttribute('data-tag') === state.tagSelected);
	}
	mount.actions.empty();
	drawTagActions(mount.app, mount.actions, mount.folder, mount.rules, mount.tags, state, mount.redraw);
	return true;
}

function liveTagMount(state: GitClientUiState): GitTagMount | null {
	const mount = state.tagMount;
	if (!mount || !mount.panel.isConnected || !mount.actions.isConnected || !mount.list.isConnected) return null;
	return mount;
}

async function drawFilesTab(
	app: App,
	panel: HTMLElement,
	folder: string,
	rules: readonly PermissionRule[],
	state: GitClientUiState,
	redraw: () => Promise<void>,
): Promise<void> {
	state.filesView = gitFilesView(state.filesView);
	const loaded = await loadGitFiles(folder, state.filesRev, state.filesIgnored, rules);
	if (!panel.isConnected) return;
	await paintFilesTab(app, panel, folder, rules, loaded, state, redraw);
}

async function paintFilesTab(
	app: App,
	panel: HTMLElement,
	folder: string,
	rules: readonly PermissionRule[],
	loaded: GitFilesLoad | { error: string },
	state: GitClientUiState,
	redraw: () => Promise<void>,
): Promise<void> {
	if (!panel.isConnected) return;
	if ('error' in loaded) {
		panel.createDiv({ cls: 'decaf-project-error', text: loaded.error });
		return;
	}
	if (state.filesSelected && !loaded.paths.includes(state.filesSelected)) state.filesSelected = null;
	const body = panel.createDiv({ cls: 'decaf-git-files-body' });
	drawFilesControls(app, body, folder, rules, loaded, state, redraw);
	const split = body.createDiv({ cls: 'decaf-git-log-split' });
	const tree = split.createDiv({ cls: 'decaf-git-log-pane decaf-git-files-tree' });
	const entries = filterGitFilesTree(gitFilesTree(loaded.paths), state.filesFilter);
	if (entries.length === 0) tree.createDiv({ cls: 'decaf-empty', text: state.filesFilter.trim() ? 'No matching files.' : 'No files.' });
	else drawFilesEntries(tree, entries, loaded, state, redraw);
	tree.scrollTop = state.filesTreeScroll;
	tree.addEventListener('scroll', () => {
		state.filesTreeScroll = tree.scrollTop;
	});
	let detail: HTMLElement | null = null;
	if (state.filesSelected) {
		split.addClass('is-split');
		const shown = split.createDiv({ cls: 'decaf-git-log-detail decaf-git-files-detail' });
		detail = shown;
		bindFilesSplit(split, shown, state);
		await drawFilesDetail(app, shown, folder, rules, loaded, state, redraw);
		if (!panel.isConnected) return;
		shown.scrollTop = state.filesDetailScroll;
		shown.addEventListener('scroll', () => {
			state.filesDetailScroll = shown.scrollTop;
		});
	}
	if (panel.isConnected) {
		state.filesMount = { app, folder, rules, loaded, panel, tree, split, detail, redraw };
	}
}

function drawFilesControls(
	app: App,
	panel: HTMLElement,
	folder: string,
	rules: readonly PermissionRule[],
	loaded: GitFilesLoad,
	state: GitClientUiState,
	redraw: () => Promise<void>,
): void {
	const box = panel.createDiv({ cls: 'decaf-git-files-controls' });
	const revRow = box.createDiv({ cls: 'decaf-git-toolbar' });
	revRow.createSpan({ text: 'Revision' });
	const rev = revRow.createEl('input', { attr: { type: 'text', placeholder: 'Work tree', 'aria-label': 'Revision' } });
	rev.value = gitFilesIsWorkTree(state.filesRev) ? '' : state.filesRev;
	rev.addEventListener('keydown', (event) => {
		if (event.key === 'Tab') {
			event.preventDefault();
			const next = gitFilesNextMatch(rev.value, loaded.refs, state.filesComplete || rev.value);
			if (!next) return;
			state.filesComplete = next;
			rev.value = next === 'Work tree' ? '' : next;
			return;
		}
		if (event.key === 'Enter') {
			state.filesRev = rev.value;
			state.filesComplete = '';
			void refreshGit(state, 'files', redraw);
		}
	});
	rev.addEventListener('input', () => {
		state.filesComplete = '';
	});
	revRow.createEl('button', { text: 'Show', attr: { type: 'button' } }).addEventListener('click', () => {
		state.filesRev = rev.value;
		state.filesComplete = '';
		void refreshGit(state, 'files', redraw);
	});
	const filterRow = box.createDiv({ cls: 'decaf-git-toolbar' });
	filterRow.createSpan({ text: 'Filter' });
	const filter = filterRow.createEl('input', { attr: { type: 'text', 'aria-label': 'Filter' } });
	filter.value = state.filesFilter;
	filter.addEventListener('keydown', (event) => {
		if (event.key !== 'Enter') return;
		state.filesFilter = filter.value;
		void refreshGit(state, 'files', redraw);
	});
	filterRow.createEl('button', { text: 'Filter', attr: { type: 'button' } }).addEventListener('click', () => {
		state.filesFilter = filter.value;
		void refreshGit(state, 'files', redraw);
	});
	const ignored = filterRow.createEl('label', { cls: 'decaf-git-check' });
	const boxCheck = ignored.createEl('input', { attr: { type: 'checkbox' } });
	boxCheck.checked = state.filesIgnored;
	boxCheck.addEventListener('change', () => {
		state.filesIgnored = boxCheck.checked;
		void refreshGit(state, 'files', redraw);
	});
	ignored.createSpan({ text: 'Ignored files' });
}

function drawFilesEntries(
	parent: HTMLElement,
	entries: GitFilesEntry[],
	loaded: GitFilesLoad,
	state: GitClientUiState,
	redraw: () => Promise<void>,
): void {
	const opened = gitFilesFilterOpens(gitFilesTree(loaded.paths), state.filesFilter);
	for (const entry of entries) {
		if (entry.kind === 'dir') drawFilesDir(parent, entry, loaded, state, redraw, opened);
		else drawFilesFile(parent, entry, loaded, state, redraw);
	}
}

function drawFilesDir(
	parent: HTMLElement,
	entry: GitFilesEntry,
	loaded: GitFilesLoad,
	state: GitClientUiState,
	redraw: () => Promise<void>,
	opened: Set<string>,
): void {
	const open = state.filesOpenDirs.has(entry.path) || opened.has(entry.path);
	const wrap = parent.createDiv({ cls: 'decaf-git-dir', attr: { 'data-git-dir': entry.path } });
	const row = wrap.createDiv({ cls: 'decaf-git-file decaf-git-files-dir' });
	const fan = row.createEl('button', {
		cls: 'decaf-git-dir-toggle decaf-git-files-dir-toggle',
		attr: { type: 'button', 'aria-expanded': open ? 'true' : 'false', 'aria-label': entry.path },
	});
	paintFilesFolder(fan, entry.name, open);
	row.createSpan({ cls: 'decaf-git-dir-name', text: `${entry.name}/` });
	const body = wrap.createDiv({ cls: 'decaf-git-dir-body' });
	const fill = () => {
		if (body.childElementCount > 0) return;
		drawFilesEntries(body, entry.children, loaded, state, redraw);
	};
	const toggle = () => {
		const nowOpen = state.filesOpenDirs.has(entry.path) || opened.has(entry.path);
		if (nowOpen) state.filesOpenDirs.delete(entry.path);
		else state.filesOpenDirs.add(entry.path);
		if (nowOpen) body.hide();
		else {
			fill();
			body.show();
		}
		paintFilesFolder(fan, entry.name, !nowOpen);
	};
	fan.addEventListener('click', (event) => {
		event.stopPropagation();
		toggle();
	});
	row.addEventListener('click', toggle);
	if (open) fill();
	else body.hide();
}

function drawFilesFile(
	parent: HTMLElement,
	entry: GitFilesEntry,
	loaded: GitFilesLoad,
	state: GitClientUiState,
	redraw: () => Promise<void>,
): void {
	const selected = state.filesSelected === entry.path;
	const row = parent.createDiv({
		cls: ['decaf-git-file', 'decaf-git-files-file', selected ? 'is-selected' : ''].filter((part) => part.length > 0).join(' '),
		attr: { 'data-git-file': entry.path },
	});
	const name = row.createEl('button', {
		cls: 'decaf-git-files-name',
		attr: { type: 'button', title: entry.path },
	});
	const icon = name.createSpan({ cls: 'decaf-git-files-icon', attr: { 'aria-hidden': 'true' } });
	setIcon(icon, gitFilesFileIcon(entry.path, gitFilesLightTheme(icon)));
	name.createSpan({ text: entry.name });
	name.addEventListener('click', () => {
		void selectGitFile(entry.path, state, redraw);
	});
	if (loaded.workTree) {
		for (const mark of loaded.marks[entry.path] ?? []) {
			row.createSpan({ cls: `decaf-git-files-mark is-${mark}`, text: gitFilesMarkLabel(mark) });
		}
	}
	const size = gitFilesSizeLabel(loaded.sizes[entry.path]);
	if (size) row.createSpan({ cls: 'decaf-git-files-size', text: size });
}

async function drawFilesDetail(
	app: App,
	panel: HTMLElement,
	folder: string,
	rules: readonly PermissionRule[],
	loaded: GitFilesLoad,
	state: GitClientUiState,
	redraw: () => Promise<void>,
): Promise<void> {
	const file = state.filesSelected;
	if (!file) return;
	panel.createDiv({ cls: 'decaf-git-files-path', text: file });
	const actions = panel.createDiv({ cls: 'decaf-git-toolbar' });
	drawFilesViewButton(actions, 'Contents', 'contents', state, redraw);
	drawFilesViewButton(actions, 'Blame', 'blame', state, redraw);
	actions.createEl('button', { text: 'Diff', attr: { type: 'button' } }).addEventListener('click', () => {
		void (async () => {
			const asked = await askText(app, 'Diff', 'Diff against which revision?', gitFilesDiffOther(state.filesRev, state.filesDiffOther), 'Diff', (typed, current) => gitFilesNextMatch(typed, loaded.refs, current));
			if (asked === null) return;
			state.filesDiffOther = asked.trim() || gitFilesDiffOther(state.filesRev, '');
			state.filesView = 'diff';
			if (!await paintFilesDetail(state)) await refreshGit(state, 'files', redraw);
		})();
	});
	drawFilesViewButton(actions, 'History', 'history', state, redraw);
	actions.createEl('button', { text: 'Previous', attr: { type: 'button' } }).addEventListener('click', () => {
		void stepGitFileHistory(folder, rules, -1, state, redraw);
	});
	actions.createEl('button', { text: 'Next', attr: { type: 'button' } }).addEventListener('click', () => {
		void stepGitFileHistory(folder, rules, 1, state, redraw);
	});
	if (loaded.workTree) {
		actions.createEl('button', { text: 'Stage', attr: { type: 'button' } }).addEventListener('click', () => {
			void run(state, redraw, () => stageGitPaths(folder, [file], rules));
		});
		actions.createEl('button', { text: 'Unstage', attr: { type: 'button' } }).addEventListener('click', () => {
			void run(state, redraw, () => unstageGitPaths(folder, [file], rules));
		});
		actions.createEl('button', { text: 'Discard', attr: { type: 'button' } }).addEventListener('click', () => {
			void (async () => {
				if (!await askConfirm(app, 'Discard', `Discard changes in ${file}?`, 'Discard')) return;
				const ignored = (loaded.marks[file] ?? []).includes('ignored');
				await run(state, redraw, () => discardGitFile(folder, file, ignored, rules));
			})();
		});
		actions.createEl('button', { text: 'Rename', attr: { type: 'button' } }).addEventListener('click', () => {
			void (async () => {
				const asked = await askText(app, 'Rename', `Rename ${file} to`, file, 'Rename');
				if (asked === null) return;
				const next = asked.trim();
				if (!next || next === file) return;
				await run(state, redraw, async () => {
					const result = await renameGitFile(folder, file, next, rules);
					if (!('error' in result)) state.filesSelected = next;
					return result;
				});
			})();
		});
		actions.createEl('button', { text: 'Delete', attr: { type: 'button' } }).addEventListener('click', () => {
			void (async () => {
				if (!await askConfirm(app, 'Delete', `Delete ${file}?`, 'Delete')) return;
				await run(state, redraw, async () => {
					const result = await deleteGitFile(folder, file, rules);
					if (!('error' in result) && state.filesSelected === file) state.filesSelected = null;
					return result;
				});
			})();
		});
	}
	if (state.filesView === 'blame') {
		const blame = await readGitFilesBlame(folder, state.filesRev, file, rules);
		if ('error' in blame) {
			panel.createDiv({ cls: 'decaf-project-error', text: blame.error });
			return;
		}
		await drawFilesBlame(panel, folder, rules, file, blame, state, redraw);
		return;
	}
	if (state.filesView === 'diff') {
		const diff = await readGitFilesDiff(folder, state.filesRev, state.filesDiffOther, file, rules);
		if ('error' in diff) {
			panel.createDiv({ cls: 'decaf-project-error', text: diff.error });
			return;
		}
		panel.createDiv({ cls: 'decaf-git-files-path', text: `${gitFilesRevLabel(state.filesRev)} and ${gitFilesRevLabel(state.filesDiffOther)}` });
		drawGitDiff(panel, diff.text);
		return;
	}
	if (state.filesView === 'history') {
		const history = await readGitFilesHistory(folder, state.filesRev, file, rules);
		if ('error' in history) {
			panel.createDiv({ cls: 'decaf-project-error', text: history.error });
			return;
		}
		drawFilesHistory(panel, history, state, redraw);
		return;
	}
	const contents = await readGitFilesContent(folder, state.filesRev, file, rules);
	if ('error' in contents) {
		panel.createDiv({ cls: 'decaf-project-error', text: contents.error });
		return;
	}
	if (contents.kind === 'image') {
		panel.createEl('img', {
			cls: 'decaf-git-files-image',
			attr: { src: `data:${contents.mime};base64,${contents.base64}`, alt: file },
		});
		return;
	}
	if (contents.kind === 'binary') {
		panel.createDiv({ cls: 'decaf-empty', text: contents.text });
		return;
	}
	if (!contents.text) {
		panel.createDiv({ cls: 'decaf-empty', text: '(empty)' });
		return;
	}
	await drawFilesSource(panel, file, contents.text, contents.cut);
}

function drawFilesViewButton(
	parent: HTMLElement,
	label: string,
	view: GitFilesView,
	state: GitClientUiState,
	redraw: () => Promise<void>,
): void {
	parent.createEl('button', {
		cls: state.filesView === view ? 'is-active' : '',
		text: label,
		attr: { type: 'button' },
	}).addEventListener('click', () => {
		state.filesView = view;
		void (async () => {
			if (!await paintFilesDetail(state)) await refreshGit(state, 'files', redraw);
		})();
	});
}

async function drawFilesSource(panel: HTMLElement, file: string, text: string, cut: boolean): Promise<void> {
	const lines = await gitFilesColoredLines(file, text);
	const box = panel.createDiv({ cls: 'decaf-git-files-source' });
	box.setCssProps({ '--decaf-git-files-gutter': `${Math.max(2, String(lines.length).length)}ch` });
	lines.forEach((nodes, index) => {
		const row = box.createDiv({ cls: 'decaf-git-files-line' });
		row.createSpan({ cls: 'decaf-git-files-num', text: String(index + 1) });
		drawGitFilesHtml(row.createSpan({ cls: 'decaf-git-files-code' }), nodes);
	});
	if (cut) panel.createDiv({ cls: 'decaf-git-files-cut', text: gitFilesCutNote() });
}

async function drawFilesBlame(
	panel: HTMLElement,
	folder: string,
	rules: readonly PermissionRule[],
	file: string,
	lines: GitFilesBlameLine[],
	state: GitClientUiState,
	redraw: () => Promise<void>,
): Promise<void> {
	if (lines.length === 0) {
		panel.createDiv({ cls: 'decaf-empty', text: 'No blame.' });
		return;
	}
	const colored = await gitFilesColoredLines(file, lines.map((line) => line.text).join('\n'));
	const box = panel.createDiv({ cls: 'decaf-git-files-blame' });
	box.setCssProps({
		'--decaf-git-files-gutter': `${Math.max(2, String(lines.length).length)}ch`,
		'--decaf-git-files-author': `${gitFilesBlameAuthorChars(lines)}ch`,
	});
	lines.forEach((line, index) => {
		const row = box.createDiv({ cls: 'decaf-git-files-blame-row' });
		row.createSpan({ cls: 'decaf-git-files-num', text: String(index + 1) });
		const hash = row.createEl('button', {
			cls: 'decaf-git-files-blame-commit decaf-git-log-hash',
			text: line.short,
			attr: { type: 'button', title: line.commit },
		});
		hash.addEventListener('click', () => {
			void openFilesBlameCommit(folder, rules, line.commit, state, redraw);
		});
		row.createSpan({ cls: 'decaf-git-files-blame-author', text: line.author, attr: { title: line.author } });
		row.createSpan({ cls: 'decaf-git-files-blame-date', text: line.date });
		drawGitFilesHtml(row.createSpan({ cls: 'decaf-git-files-blame-text' }), colored[index] ?? [{ kind: 'text', text: line.text, cls: '', children: [] }]);
	});
}

async function openFilesBlameCommit(
	folder: string,
	rules: readonly PermissionRule[],
	commit: string,
	state: GitClientUiState,
	redraw: () => Promise<void>,
): Promise<void> {
	state.inner = 'log';
	await switchGitInner(state, redraw);
	const mount = liveLogMount(state);
	const commits = mount ? mount.log.rows.flatMap((row) => row.commit ? [row.commit] : []) : [];
	const found = gitLogJump(commits, commit);
	await openLogCommit(folder, rules, found?.id ?? commit, state, redraw);
}

async function gitFilesColoredLines(file: string, text: string): Promise<GitFilesHtmlNode[][]> {
	const plain = gitFilesHtmlLines(gitFilesEscapeHtml(text));
	const html = await highlightGitFile(file, text);
	const colored = gitFilesHtmlLines(html);
	return colored.length === gitFilesSourceLines(text).length ? colored : plain;
}

async function highlightGitFile(file: string, text: string): Promise<string> {
	const plain = gitFilesEscapeHtml(text);
	const lang = gitFilesLanguage(file);
	if (!lang || !text) return plain;
	try {
		const prism = prismApi(await loadPrism());
		const grammar = prism?.languages[lang];
		if (!prism || !grammar || typeof grammar !== 'object') return plain;
		const html = prism.highlight(text, grammar, lang);
		return typeof html === 'string' ? html : plain;
	} catch {
		return plain;
	}
}

function prismApi(value: unknown): { languages: Record<string, unknown>; highlight: (code: string, grammar: unknown, language: string) => string } | null {
	if (!value || typeof value !== 'object') return null;
	const record = value as { languages?: unknown; highlight?: unknown };
	if (typeof record.highlight !== 'function') return null;
	if (!record.languages || typeof record.languages !== 'object') return null;
	const highlight = record.highlight;
	const languages = record.languages;
	return {
		languages: languages as Record<string, unknown>,
		highlight: (code, grammar, language) => {
			if (!grammar || typeof grammar !== 'object') return '';
			const html = (highlight as (code: string, grammar: object, language: string) => unknown)(code, grammar, language);
			return typeof html === 'string' ? html : '';
		},
	};
}

function drawGitFilesHtml(parent: HTMLElement, nodes: readonly GitFilesHtmlNode[]): void {
	for (const node of nodes) {
		if (node.kind === 'text') {
			parent.appendText(node.text);
			continue;
		}
		drawGitFilesHtml(parent.createSpan({ cls: node.cls }), node.children);
	}
}

function drawFilesHistory(
	panel: HTMLElement,
	history: GitFilesHistoryCommit[],
	state: GitClientUiState,
	redraw: () => Promise<void>,
): void {
	if (history.length === 0) {
		panel.createDiv({ cls: 'decaf-empty', text: 'No history.' });
		return;
	}
	for (const commit of history) {
		const row = panel.createDiv({ cls: 'decaf-git-files-history-row' });
		row.createEl('button', {
			cls: 'decaf-git-files-history-commit',
			text: commit.short,
			attr: { type: 'button', title: commit.id },
		}).addEventListener('click', () => {
			void openGitFileHistory(commit, state, redraw);
		});
		row.createSpan({ cls: 'decaf-git-files-history-date', text: commit.date });
		row.createSpan({ cls: 'decaf-git-files-history-author', text: commit.author, attr: { title: commit.author } });
		row.createSpan({ cls: 'decaf-git-files-history-subject', text: commit.subject || '(no subject)', attr: { title: commit.subject } });
	}
}

async function selectGitFile(path: string, state: GitClientUiState, redraw: () => Promise<void>): Promise<void> {
	state.filesSelected = path;
	state.filesView = 'contents';
	state.filesDetailScroll = 0;
	if (!await paintFilesSelection(state)) await refreshGit(state, 'files', redraw);
}

async function paintFilesSelection(state: GitClientUiState): Promise<boolean> {
	const mount = liveFilesMount(state);
	if (!mount || !state.filesSelected) return false;
	for (const row of Array.from(mount.tree.querySelectorAll('.decaf-git-files-file'))) {
		if (!row.instanceOf(HTMLElement)) continue;
		row.toggleClass('is-selected', row.getAttribute('data-git-file') === state.filesSelected);
	}
	return paintFilesDetail(state);
}

async function paintFilesDetail(state: GitClientUiState): Promise<boolean> {
	const mount = liveFilesMount(state);
	if (!mount) return false;
	if (!state.filesSelected) {
		mount.split.removeClass('is-split');
		mount.detail?.remove();
		mount.detail = null;
		return true;
	}
	mount.split.addClass('is-split');
	let detail = mount.detail;
	if (!detail || !detail.isConnected) {
		detail = mount.split.createDiv({ cls: 'decaf-git-log-detail decaf-git-files-detail' });
		bindFilesSplit(mount.split, detail, state);
		mount.detail = detail;
	}
	detail.empty();
	await drawFilesDetail(mount.app, detail, mount.folder, mount.rules, mount.loaded, state, mount.redraw);
	detail.scrollTop = state.filesDetailScroll;
	return detail.isConnected;
}

async function stepGitFileHistory(
	folder: string,
	rules: readonly PermissionRule[],
	step: -1 | 1,
	state: GitClientUiState,
	redraw: () => Promise<void>,
): Promise<void> {
	const file = state.filesSelected;
	if (!file) return;
	const history = await readGitFilesHistory(folder, state.filesRev, file, rules);
	if ('error' in history) {
		state.error = history.error;
		await refreshGit(state, 'files', redraw);
		return;
	}
	const next = gitFilesHistoryStep(history, state.filesRev, gitFilesIsWorkTree(state.filesRev), step);
	if (!next) return;
	if (next === 'work-tree') {
		state.filesRev = '';
		state.filesView = 'contents';
		await refreshGit(state, 'files', redraw);
		return;
	}
	await openGitFileHistory(next, state, redraw);
}

async function openGitFileHistory(commit: GitFilesHistoryCommit, state: GitClientUiState, redraw: () => Promise<void>): Promise<void> {
	state.filesRev = commit.id;
	state.filesSelected = commit.path;
	state.filesView = 'contents';
	await refreshGit(state, 'files', redraw);
}

function bindFilesSplit(split: HTMLElement, detail: HTMLElement, state: GitClientUiState): void {
	const apply = (share: number) => {
		state.filesSplit = gitLogSplitShare(share);
		split.setCssProps({ '--decaf-git-log-detail': `${state.filesSplit * 100}%` });
	};
	apply(state.filesSplit);
	if (split.querySelector('.decaf-git-log-resize')) return;
	const handle = split.createDiv({
		cls: 'decaf-git-log-resize',
		attr: {
			role: 'separator',
			'aria-orientation': 'horizontal',
			'aria-label': 'Resize the file view',
			title: 'Drag to resize',
		},
	});
	split.insertBefore(handle, detail);
	handle.addEventListener('pointerdown', (event) => {
		if (event.button !== 0) return;
		event.preventDefault();
		const startY = event.clientY;
		const startShare = state.filesSplit;
		const height = split.getBoundingClientRect().height;
		handle.setPointerCapture(event.pointerId);
		split.ownerDocument.body.classList.add('decaf-resizing-git-log');
		const move = (ev: PointerEvent) => {
			if (height <= 0) return;
			apply(startShare + (startY - ev.clientY) / height);
		};
		const finish = (ev: PointerEvent) => {
			handle.removeEventListener('pointermove', move);
			handle.removeEventListener('pointerup', finish);
			handle.removeEventListener('pointercancel', finish);
			split.ownerDocument.body.classList.remove('decaf-resizing-git-log');
			if (handle.hasPointerCapture(ev.pointerId)) handle.releasePointerCapture(ev.pointerId);
		};
		handle.addEventListener('pointermove', move);
		handle.addEventListener('pointerup', finish);
		handle.addEventListener('pointercancel', finish);
	});
}

function liveFilesMount(state: GitClientUiState): GitFilesMount | null {
	const mount = state.filesMount;
	if (!mount || !mount.panel.isConnected || !mount.tree.isConnected || !mount.split.isConnected) return null;
	return mount;
}

function drawUntracked(
	app: App,
	panel: HTMLElement,
	folder: string,
	rules: readonly PermissionRule[],
	files: GitStatusFile[],
	state: GitClientUiState,
	redraw: () => Promise<void>,
): void {
	if (files.length === 0) return;
	const fold = foldSection(panel, 'Untracked files', state, true);
	fold.setAttribute('data-git-section', 'untracked');
	const paths = files.map((file) => file.path);
	const batch = fold.createDiv({ cls: 'decaf-git-toolbar' });
	const allChecked = gitSectionAllChecked(paths, state.checked, 'untracked');
	batch.createEl('button', { cls: 'decaf-git-select-all', text: allChecked ? 'Deselect all' : 'Select all', attr: { type: 'button' } }).addEventListener('click', () => {
		const nowAll = gitSectionAllChecked(paths, state.checked, 'untracked');
		for (const path of paths) {
			const key = checkKey('untracked', path);
			if (nowAll) state.checked.delete(key);
			else state.checked.add(key);
		}
		if (!paintSectionChecks(state, 'untracked', paths)) void refreshGit(state, 'status', redraw);
	});
	for (const action of sectionToolbarActions('untracked')) {
		batch.createEl('button', { text: labelAction(action), attr: { type: 'button' } }).addEventListener('click', () => {
			void runFileAction(app, folder, rules, 'untracked', gitSectionTargets(paths, state.checked, 'untracked'), action, state, redraw);
		});
	}
	drawUntrackedEntries(app, fold, folder, rules, gitUntrackedTree(paths), files, paths, state, redraw);
}

function drawUntrackedEntries(
	app: App,
	parent: HTMLElement,
	folder: string,
	rules: readonly PermissionRule[],
	entries: GitUntrackedEntry[],
	files: GitStatusFile[],
	paths: readonly string[],
	state: GitClientUiState,
	redraw: () => Promise<void>,
): void {
	for (const entry of entries) {
		if (entry.kind === 'dir') drawUntrackedDir(app, parent, folder, rules, entry, files, paths, state, redraw);
		else {
			const file = files.find((item) => item.path === entry.path);
			if (file) drawUntrackedFile(app, parent, folder, rules, file, paths, state, redraw);
		}
	}
}

function drawUntrackedDir(
	app: App,
	parent: HTMLElement,
	folder: string,
	rules: readonly PermissionRule[],
	entry: GitUntrackedEntry,
	files: GitStatusFile[],
	paths: readonly string[],
	state: GitClientUiState,
	redraw: () => Promise<void>,
): void {
	const foldKey = `untracked-dir:${entry.path}`;
	const open = state.folds[foldKey] !== false;
	const wrap = parent.createDiv({ cls: 'decaf-git-dir', attr: { 'data-git-dir': entry.path, 'data-git-files': entry.files.join('\n') } });
	const row = wrap.createDiv({ cls: 'decaf-git-file' });
	const box = row.createEl('input', { cls: 'decaf-git-dir-check', attr: { type: 'checkbox', 'aria-label': entry.path } });
	paintPathCheck(box, gitPathCheckState(entry.files, state.checked, 'untracked'));
	box.addEventListener('change', () => {
		const now = gitPathCheckState(entry.files, state.checked, 'untracked');
		for (const path of entry.files) {
			const key = checkKey('untracked', path);
			if (now === 'all') state.checked.delete(key);
			else state.checked.add(key);
		}
		if (!paintSectionChecks(state, 'untracked', paths)) void refreshGit(state, 'status', redraw);
	});
	const fan = row.createEl('button', {
		cls: 'decaf-git-fan decaf-git-dir-toggle',
		text: open ? '▾' : '▸',
		attr: { type: 'button', 'aria-expanded': open ? 'true' : 'false', 'aria-label': entry.path },
	});
	row.createSpan({ cls: 'decaf-git-dir-name', text: `${entry.name}/` });
	for (const action of fileRowActions('untracked')) {
		row.createEl('button', { text: labelAction(action), attr: { type: 'button' } }).addEventListener('click', () => {
			const ignorePath = action === 'ignore' ? `${entry.path}/` : '';
			void runFileAction(app, folder, rules, 'untracked', entry.files, action, state, redraw, action === 'discard' ? `Discard the untracked files in ${entry.path}/?` : undefined, ignorePath);
		});
	}
	const body = wrap.createDiv({ cls: 'decaf-git-dir-body' });
	fan.addEventListener('click', () => {
		const nowOpen = state.folds[foldKey] !== false;
		state.folds[foldKey] = !nowOpen;
		if (nowOpen) body.hide();
		else body.show();
		paintFan(fan, !nowOpen);
	});
	drawUntrackedEntries(app, body, folder, rules, entry.children, files, paths, state, redraw);
	if (!open) body.hide();
}

function drawUntrackedFile(
	app: App,
	parent: HTMLElement,
	folder: string,
	rules: readonly PermissionRule[],
	file: GitStatusFile,
	paths: readonly string[],
	state: GitClientUiState,
	redraw: () => Promise<void>,
): void {
	const key = checkKey('untracked', file.path);
	const open = state.openDiffs[key] !== undefined;
	const wrap = parent.createDiv({ cls: 'decaf-git-file-fold', attr: { 'data-git-file': key } });
	const row = wrap.createDiv({ cls: 'decaf-git-file' });
	const box = row.createEl('input', { attr: { type: 'checkbox' } });
	box.checked = state.checked.has(key);
	box.addEventListener('change', () => {
		if (box.checked) state.checked.add(key);
		else state.checked.delete(key);
		if (!paintSectionChecks(state, 'untracked', paths)) void refreshGit(state, 'status', redraw);
	});
	const name = file.path.split('/').pop() || file.path;
	drawFileFan(row, file.path, open, () => {
		void toggleFileDiff(file, 'untracked', state, redraw);
	}, name);
	for (const action of fileRowActions('untracked')) {
		row.createEl('button', { text: labelAction(action), attr: { type: 'button' } }).addEventListener('click', () => {
			void runFileAction(app, folder, rules, 'untracked', [file.path], action, state, redraw);
		});
	}
	if (open) drawDiff(app, wrap, folder, rules, file.path, 'untracked', state, state.openDiffs[key]!, redraw);
}

function paintPathCheck(box: HTMLInputElement, state: 'all' | 'some' | 'none'): void {
	box.checked = state === 'all';
	box.indeterminate = state === 'some';
}

function drawFiles(
	app: App,
	panel: HTMLElement,
	folder: string,
	rules: readonly PermissionRule[],
	title: string,
	section: GitFileSection,
	files: GitStatusFile[],
	state: GitClientUiState,
	redraw: () => Promise<void>,
): void {
	if (files.length === 0) return;
	const heading = section === 'unstaged' || section === 'staged';
	const fold = foldSection(panel, title, state, heading);
	fold.setAttribute('data-git-section', section);
	const paths = files.map((file) => file.path);
	const batch = fold.createDiv({ cls: 'decaf-git-toolbar' });
	const allChecked = gitSectionAllChecked(paths, state.checked, section);
	batch.createEl('button', { cls: 'decaf-git-select-all', text: allChecked ? 'Deselect all' : 'Select all', attr: { type: 'button' } }).addEventListener('click', () => {
		const nowAll = gitSectionAllChecked(paths, state.checked, section);
		for (const path of paths) {
			const key = checkKey(section, path);
			if (nowAll) state.checked.delete(key);
			else state.checked.add(key);
		}
		if (!paintSectionChecks(state, section, paths)) void refreshGit(state, 'status', redraw);
	});
	for (const action of sectionToolbarActions(section)) {
		batch.createEl('button', { text: labelAction(action), attr: { type: 'button' } }).addEventListener('click', () => {
			void runFileAction(app, folder, rules, section, gitSectionTargets(paths, state.checked, section), action, state, redraw);
		});
	}
	for (const file of files) {
		const key = checkKey(section, file.path);
		const open = state.openDiffs[key] !== undefined;
		const wrap = fold.createDiv({ cls: 'decaf-git-file-fold', attr: { 'data-git-file': key } });
		const row = wrap.createDiv({ cls: 'decaf-git-file' });
		const box = row.createEl('input', { attr: { type: 'checkbox' } });
		box.checked = state.checked.has(key);
		box.addEventListener('change', () => {
			if (box.checked) state.checked.add(key);
			else state.checked.delete(key);
			if (!paintSectionChecks(state, section, paths)) void refreshGit(state, 'status', redraw);
		});
		if (heading) {
			drawFileFan(row, file.path, open, () => {
				void toggleFileDiff(file, section, state, redraw);
			});
		} else {
			const path = row.createEl('button', { cls: 'decaf-git-path decaf-git-file-toggle', text: `${open ? '▾' : '▸'} ${file.path}`, attr: { type: 'button' } });
			path.addEventListener('click', () => {
				void toggleFileDiff(file, section, state, redraw);
			});
		}
		for (const action of fileRowActions(section)) {
			row.createEl('button', { text: labelAction(action), attr: { type: 'button' } }).addEventListener('click', () => {
				void runFileAction(app, folder, rules, section, [file.path], action, state, redraw);
			});
		}
		if (open) drawDiff(app, wrap, folder, rules, file.path, section, state, state.openDiffs[key]!, redraw);
	}
}

function drawDiff(app: App, parent: HTMLElement, folder: string, rules: readonly PermissionRule[], file: string, section: GitFileSection, state: GitClientUiState, shown: GitOpenDiff, redraw: () => Promise<void>): void {
	if (shown.blame) parent.createEl('pre', { cls: 'decaf-git-diff', text: shown.blame });
	const text = shown.diff || '(no diff)';
	const parsed = gitDiffView(text).files.length > 0;
	drawGitDiff(parent, text, (head, index) => {
		const hunk = shown.hunks[index];
		if (!hunk) return;
		drawHunkActions(app, head, folder, rules, file, section, state, shown, hunk, redraw);
	});
	if (parsed) return;
	shown.hunks.forEach((hunk) => {
		const row = parent.createDiv({ cls: 'decaf-git-hunk' });
		row.createEl('h3', { cls: 'decaf-git-hunk-title', text: hunk.header });
		drawHunkActions(app, row, folder, rules, file, section, state, shown, hunk, redraw);
	});
}

function drawHunkActions(app: App, row: HTMLElement, folder: string, rules: readonly PermissionRule[], file: string, section: GitFileSection, state: GitClientUiState, shown: GitOpenDiff, hunk: { header: string; patch: string }, redraw: () => Promise<void>): void {
	for (const action of hunkActions(section)) {
		row.createEl('button', { text: `${labelAction(action)} hunk`, attr: { type: 'button' } }).addEventListener('click', () => {
			void (async () => {
				if (action === 'discard' && !await askConfirm(app, 'Discard hunk', 'Discard this hunk?', 'Discard')) return;
				await run(state, redraw, async () => {
					const result = await applyGitHunk(folder, hunk.patch, action, section, rules);
					if ('error' in result) return result;
					const key = checkKey(section, file);
					const next = await loadFileDiff(folder, rules, file, section);
					if (shown.blame) next.blame = shown.blame;
					state.openDiffs[key] = next;
					return result;
				}, 'write-status');
			})();
		});
	}
}

function drawStashes(app: App, panel: HTMLElement, folder: string, rules: readonly PermissionRule[], loaded: GitClientSnapshot, state: GitClientUiState, redraw: () => Promise<void>): void {
	if (loaded.stashes.length === 0) return;
	const fold = foldSection(panel, 'Stashes', state);
	for (const stash of loaded.stashes) {
		const row = fold.createDiv({ cls: 'decaf-git-file' });
		row.createSpan({ text: stash.line });
		row.createEl('button', { text: 'Apply', attr: { type: 'button' } }).addEventListener('click', () => {
			void run(state, redraw, () => runGitClientMore(folder, 'stash-apply', { stash: stash.id }, {}, rules), 'write-status');
		});
		row.createEl('button', { text: 'Pop', attr: { type: 'button' } }).addEventListener('click', () => {
			void run(state, redraw, () => runGitClientMore(folder, 'stash-pop', { stash: stash.id }, {}, rules), 'write-status');
		});
		row.createEl('button', { text: 'Drop', attr: { type: 'button' } }).addEventListener('click', () => {
			void (async () => {
				if (!await askConfirm(app, 'Drop stash', `Drop ${stash.id}?`, 'Drop')) return;
				await run(state, redraw, () => runGitClientMore(folder, 'stash-drop', { stash: stash.id }, {}, rules), 'write-status');
			})();
		});
	}
}

function drawCommits(panel: HTMLElement, folder: string, rules: readonly PermissionRule[], title: string, commits: { id: string; line: string }[], state: GitClientUiState, redraw: () => Promise<void>): void {
	if (commits.length === 0) return;
	const fold = foldSection(panel, title, state);
	for (const commit of commits) {
		const row = fold.createDiv({ cls: 'decaf-git-file' });
		row.createEl('button', { cls: 'decaf-git-path', text: commit.line, attr: { type: 'button' } }).addEventListener('click', () => {
			void (async () => {
				state.openCommit = commit.id;
				const shown = await readGitClientShow(folder, commit.id, rules);
				state.commitText = 'error' in shown ? shown.error : shown.text;
				await refreshGit(state, 'status', redraw);
			})();
		});
		if (state.openCommit === commit.id) {
			drawGitDiff(fold, state.commitText);
			const actions = fold.createDiv({ cls: 'decaf-git-toolbar' });
			actions.createEl('button', { text: 'Cherry-pick', attr: { type: 'button' } }).addEventListener('click', () => {
				void run(state, redraw, () => runGitClientMore(folder, 'cherry-pick', { commit: commit.id }, {}, rules));
			});
			actions.createEl('button', { text: 'Revert', attr: { type: 'button' } }).addEventListener('click', () => {
				void run(state, redraw, () => runGitClientMore(folder, 'revert', { commit: commit.id }, {}, rules));
			});
		}
	}
}

function drawMore(app: App, panel: HTMLElement, folder: string, rules: readonly PermissionRule[], state: GitClientUiState, redraw: () => Promise<void>): void {
	const box = panel.createDiv({ cls: 'decaf-git-more' });
	const select = box.createEl('select');
	const choices = [
		['', 'More'],
		['stash', 'Stash'],
		['merge', 'Merge'],
		['rebase', 'Rebase'],
		['cherry-pick', 'Cherry-pick'],
		['revert', 'Revert'],
		['reset', 'Reset'],
		['clean', 'Clean'],
		['grep', 'Grep'],
		['reflog', 'Reflog'],
		['ignore', 'Ignore'],
		['bisect', 'Bisect'],
		['submodules', 'Submodules'],
		['worktrees', 'Worktrees'],
	];
	for (const [value, label] of choices) {
		const option = select.createEl('option', { text: label });
		option.value = value ?? '';
	}
	if (state.more === 'log' || state.more === 'tags' || state.more === 'remotes' || state.more === 'files') state.more = '';
	select.value = state.more;
	select.addEventListener('change', () => {
		state.more = select.value;
		void refreshGit(state, 'rest', redraw);
	});
	if (!state.more) return;
	const form = box.createDiv({ cls: 'decaf-git-more-form' });
	if (state.more === 'stash') {
		field(form, 'Message', 'message', state);
		check(form, 'Include untracked', 'untracked', state);
		button(form, 'Stash', () => run(state, redraw, () => runGitClientMore(folder, 'stash', state.fields, state.checks, rules), 'write-status'));
	} else if (state.more === 'merge') {
		field(form, 'Branch', 'branch', state);
		check(form, 'Fast-forward only', 'ffOnly', state);
		check(form, 'Squash', 'squash', state);
		button(form, 'Merge', () => run(state, redraw, () => runGitClientMore(folder, 'merge', state.fields, state.checks, rules)));
	} else if (state.more === 'rebase') {
		field(form, 'Upstream', 'upstream', state);
		field(form, 'Branch', 'branch', state);
		field(form, 'Onto', 'onto', state);
		button(form, 'Rebase', () => run(state, redraw, () => runGitClientMore(folder, 'rebase', state.fields, state.checks, rules)));
	} else if (state.more === 'cherry-pick') {
		field(form, 'Commit', 'commit', state);
		button(form, 'Cherry-pick', () => run(state, redraw, () => runGitClientMore(folder, 'cherry-pick', state.fields, state.checks, rules)));
	} else if (state.more === 'revert') {
		field(form, 'Commit', 'commit', state);
		button(form, 'Revert', () => run(state, redraw, () => runGitClientMore(folder, 'revert', state.fields, state.checks, rules)));
	} else if (state.more === 'reset') {
		field(form, 'Commit', 'to', state);
		const mode = form.createEl('select');
		for (const value of ['soft', 'mixed', 'hard']) {
			const option = mode.createEl('option', { text: value });
			option.value = value;
		}
		mode.value = state.fields.mode || 'mixed';
		mode.addEventListener('change', () => {
			state.fields.mode = mode.value;
		});
		button(form, 'Reset', () => {
			void (async () => {
				if ((state.fields.mode || 'mixed') === 'hard' && !await askConfirm(app, 'Hard reset', 'Hard reset discards uncommitted changes.', 'Reset')) return;
				await run(state, redraw, () => runGitClientMore(folder, 'reset', state.fields, state.checks, rules));
			})();
		});
	} else if (state.more === 'clean') {
		check(form, 'Directories', 'directories', state);
		check(form, 'Ignored', 'ignored', state);
		button(form, 'Clean', () => {
			void (async () => {
				const listed = await runGitClientMore(folder, 'clean', state.fields, state.checks, rules);
				if ('error' in listed) {
					state.error = listed.error;
					await refreshGit(state, 'rest', redraw);
					return;
				}
				if (!await askConfirm(app, 'Clean', listed.text || 'Delete untracked files?', 'Clean')) return;
				await run(state, redraw, () => runGitClientMore(folder, 'clean-run', state.fields, state.checks, rules));
			})();
		});
	} else if (state.more === 'grep') {
		field(form, 'Query', 'query', state);
		button(form, 'Grep', () => showRead(state, redraw, () => runGitClientRead(folder, 'grep', state.fields.query ?? '', rules)));
	} else if (state.more === 'reflog') button(form, 'Reflog', () => showRead(state, redraw, () => runGitClientRead(folder, 'reflog', '', rules)));
	else if (state.more === 'ignore') {
		field(form, 'Path', 'path', state);
		button(form, 'Ignore', () => run(state, redraw, () => runGitClientMore(folder, 'ignore', state.fields, state.checks, rules), 'write-status'));
	} else if (state.more === 'bisect') {
		field(form, 'Revision', 'rev', state);
		button(form, 'Start', () => run(state, redraw, () => runGitClientMore(folder, 'bisect-start', state.fields, state.checks, rules)));
		button(form, 'Good', () => run(state, redraw, () => runGitClientMore(folder, 'bisect-good', state.fields, state.checks, rules)));
		button(form, 'Bad', () => run(state, redraw, () => runGitClientMore(folder, 'bisect-bad', state.fields, state.checks, rules)));
		button(form, 'Skip', () => run(state, redraw, () => runGitClientMore(folder, 'bisect-skip', state.fields, state.checks, rules)));
		button(form, 'Reset', () => run(state, redraw, () => runGitClientMore(folder, 'bisect-reset', state.fields, state.checks, rules)));
		button(form, 'Log', () => showRead(state, redraw, () => runGitClientRead(folder, 'bisect', '', rules)));
	} else if (state.more === 'submodules') {
		field(form, 'Path', 'path', state);
		button(form, 'Status', () => showRead(state, redraw, () => runGitClientRead(folder, 'submodules', '', rules)));
		button(form, 'Init', () => run(state, redraw, () => runGitClientMore(folder, 'submodule-init', state.fields, state.checks, rules)));
		button(form, 'Update', () => run(state, redraw, () => runGitClientMore(folder, 'submodule-update', state.fields, state.checks, rules)));
		button(form, 'Sync', () => run(state, redraw, () => runGitClientMore(folder, 'submodule-sync', state.fields, state.checks, rules)));
	} else if (state.more === 'worktrees') {
		field(form, 'Folder', 'folder', state);
		field(form, 'Branch', 'branch', state);
		button(form, 'List', () => showRead(state, redraw, () => runGitClientRead(folder, 'worktrees', '', rules)));
		button(form, 'Add', () => run(state, redraw, () => runGitClientMore(folder, 'worktree-add', state.fields, state.checks, rules)));
		button(form, 'Remove', () => run(state, redraw, () => runGitClientMore(folder, 'worktree-remove', state.fields, state.checks, rules)));
		button(form, 'Prune', () => run(state, redraw, () => runGitClientMore(folder, 'worktree-prune', state.fields, state.checks, rules)));
	}
}

function foldSection(panel: HTMLElement, title: string, state: GitClientUiState, asHeading = false): HTMLElement {
	const open = state.folds[title] !== false;
	const wrap = panel.createDiv({ cls: 'decaf-git-section' });
	const body = wrap.createDiv({ cls: 'decaf-git-section-body' });
	if (asHeading) {
		const row = wrap.createDiv({ cls: 'decaf-git-section-head' });
		wrap.insertBefore(row, body);
		const fan = row.createEl('button', {
			cls: 'decaf-git-fan',
			text: open ? '▾' : '▸',
			attr: { type: 'button', 'aria-expanded': open ? 'true' : 'false', 'aria-label': title },
		});
		row.createEl('h1', { cls: 'decaf-git-section-title', text: title });
		fan.addEventListener('click', () => {
			const nowOpen = state.folds[title] !== false;
			state.folds[title] = !nowOpen;
			if (nowOpen) body.hide();
			else body.show();
			fan.setText(nowOpen ? '▸' : '▾');
			fan.setAttribute('aria-expanded', nowOpen ? 'false' : 'true');
		});
	} else {
		const heading = wrap.createEl('button', { cls: 'decaf-git-fold', text: `${open ? '▾' : '▸'} ${title}`, attr: { type: 'button' } });
		wrap.insertBefore(heading, body);
		heading.addEventListener('click', () => {
			const nowOpen = state.folds[title] !== false;
			state.folds[title] = !nowOpen;
			if (nowOpen) body.hide();
			else body.show();
			heading.setText(`${nowOpen ? '▸' : '▾'} ${title}`);
		});
	}
	if (!open) body.hide();
	return body;
}

function drawFileFan(row: HTMLElement, path: string, open: boolean, onToggle: () => void, label = path): void {
	const fan = row.createEl('button', {
		cls: 'decaf-git-fan decaf-git-file-toggle',
		text: open ? '▾' : '▸',
		attr: { type: 'button', 'aria-expanded': open ? 'true' : 'false', 'aria-label': path },
	});
	row.createEl('h2', { cls: 'decaf-git-file-title', text: label });
	fan.addEventListener('click', onToggle);
}

function paintFan(fan: HTMLElement, open: boolean): void {
	fan.setText(open ? '▾' : '▸');
	fan.setAttribute('aria-expanded', open ? 'true' : 'false');
}

function gitFilesLightTheme(el: HTMLElement): boolean {
	return el.ownerDocument.body.classList.contains('theme-light');
}

function paintFilesFolder(fan: HTMLElement, name: string, open: boolean): void {
	fan.empty();
	setIcon(fan, gitFilesFolderIcon(name, open, gitFilesLightTheme(fan)));
	fan.setAttribute('aria-expanded', open ? 'true' : 'false');
}

async function toggleFileDiff(file: GitStatusFile, section: GitFileSection, state: GitClientUiState, redraw: () => Promise<void>): Promise<void> {
	const mount = liveStatusMount(state);
	if (!mount) {
		await refreshGit(state, 'status', redraw);
		return;
	}
	const key = checkKey(section, file.path);
	if (state.openDiffs[key] || state.openingDiffs.has(key)) {
		state.openingDiffs.delete(key);
		delete state.openDiffs[key];
		if (!paintFileFold(state, key, file.path, section, null)) await refreshGit(state, 'status', redraw);
		return;
	}
	state.openingDiffs.add(key);
	paintFileLabel(state, key, file.path, true);
	const shown = await loadFileDiff(mount.folder, mount.rules, file.path, section);
	if (!state.openingDiffs.has(key)) return;
	state.openingDiffs.delete(key);
	state.openDiffs[key] = shown;
	if (!paintFileFold(state, key, file.path, section, shown)) await refreshGit(state, 'status', redraw);
}

function liveStatusMount(state: GitClientUiState): GitStatusMount | null {
	const mount = state.statusMount;
	if (!mount || !mount.panel.isConnected) return null;
	return mount;
}

function paintSectionChecks(state: GitClientUiState, section: GitFileSection, paths: readonly string[]): boolean {
	const mount = liveStatusMount(state);
	if (!mount) return false;
	let fold: HTMLElement | null = null;
	for (const body of Array.from(mount.panel.querySelectorAll('.decaf-git-section-body'))) {
		if (body.instanceOf(HTMLElement) && body.getAttribute('data-git-section') === section) {
			fold = body;
			break;
		}
	}
	if (!fold) return false;
	for (const path of paths) {
		const key = checkKey(section, path);
		const wrap = fileFoldWrap(state, key);
		const box = wrap?.querySelector('.decaf-git-file input');
		if (box?.instanceOf(HTMLInputElement)) box.checked = state.checked.has(key);
	}
	if (section === 'untracked') {
		for (const row of Array.from(fold.querySelectorAll('.decaf-git-dir'))) {
			if (!row.instanceOf(HTMLElement)) continue;
			const files = (row.getAttribute('data-git-files') ?? '').split('\n').filter((path) => path.length > 0);
			const box = row.querySelector('.decaf-git-dir-check');
			if (box?.instanceOf(HTMLInputElement)) paintPathCheck(box, gitPathCheckState(files, state.checked, 'untracked'));
		}
	}
	const button = fold.querySelector('.decaf-git-select-all');
	if (button?.instanceOf(HTMLElement)) button.setText(gitSectionAllChecked(paths, state.checked, section) ? 'Deselect all' : 'Select all');
	return true;
}

function fileFoldWrap(state: GitClientUiState, key: string): HTMLElement | null {
	const mount = liveStatusMount(state);
	if (!mount) return null;
	for (const wrap of Array.from(mount.panel.querySelectorAll('.decaf-git-file-fold'))) {
		if (wrap.instanceOf(HTMLElement) && wrap.getAttribute('data-git-file') === key) return wrap;
	}
	return null;
}

function paintFileLabel(state: GitClientUiState, key: string, file: string, open: boolean): void {
	const wrap = fileFoldWrap(state, key);
	const path = wrap?.querySelector('.decaf-git-file-toggle');
	if (!path?.instanceOf(HTMLElement)) return;
	if (path.hasClass('decaf-git-fan')) paintFan(path, open);
	else path.setText(`${open ? '▾' : '▸'} ${file}`);
}

function clearFileDiff(wrap: HTMLElement): void {
	const row = wrap.querySelector('.decaf-git-file');
	if (!row) return;
	for (const child of Array.from(wrap.children)) {
		if (child !== row) child.remove();
	}
}

function paintFileFold(state: GitClientUiState, key: string, file: string, section: GitFileSection, shown: GitOpenDiff | null): boolean {
	const mount = liveStatusMount(state);
	const wrap = fileFoldWrap(state, key);
	if (!mount || !wrap) return false;
	paintFileLabel(state, key, file, shown !== null);
	clearFileDiff(wrap);
	if (!shown) return true;
	drawDiff(mount.app, wrap, mount.folder, mount.rules, file, section, state, shown, mount.redraw);
	return true;
}

async function loadFileDiff(folder: string, rules: readonly PermissionRule[], file: string, section: GitFileSection): Promise<GitOpenDiff> {
	const diff = await readGitClientDiff(folder, file, section, rules);
	if ('error' in diff) return { diff: diff.error, hunks: [], blame: '' };
	const parsed = diff.files[0];
	return {
		diff: diff.text,
		hunks: parsed ? parsed.hunks.map((hunk) => ({ header: hunk.header, patch: hunkPatch(parsed, hunk) })) : [],
		blame: '',
	};
}

async function runFileAction(
	app: App,
	folder: string,
	rules: readonly PermissionRule[],
	section: GitFileSection,
	paths: string[],
	action: string,
	state: GitClientUiState,
	redraw: () => Promise<void>,
	confirmText?: string,
	ignorePath = '',
): Promise<void> {
	if (action === 'blame') {
		for (const path of paths) {
			const key = checkKey(section, path);
			const shown = state.openDiffs[key] ?? await loadFileDiff(folder, rules, path, section);
			shown.blame = await readGitClientBlame(folder, path, rules);
			state.openDiffs[key] = shown;
			if (!paintFileFold(state, key, path, section, shown)) {
				await refreshGit(state, 'status', redraw);
				return;
			}
		}
		return;
	}
	if (action === 'ignore') {
		await run(state, redraw, async () => {
			const targets = ignorePath ? [ignorePath] : paths;
			for (const file of targets) {
				const result = await runGitClientMore(folder, 'ignore', { path: file }, {}, rules);
				if ('error' in result) return result;
			}
			return { ok: true as const, text: '' };
		}, 'write-status');
		return;
	}
	if (action === 'discard' && !await askConfirm(app, 'Discard', confirmText ?? `Discard changes in ${paths.join(', ')}?`, 'Discard')) return;
	await run(state, redraw, async () => {
		const result = action === 'stage'
			? await stageGitPaths(folder, paths, rules)
			: action === 'unstage'
				? await unstageGitPaths(folder, paths, rules)
				: await discardGitPaths(folder, paths, section, rules);
		if (!('error' in result)) {
			for (const path of paths) delete state.openDiffs[checkKey(section, path)];
		}
		return result;
	}, 'write-status');
}

async function run(state: GitClientUiState, redraw: () => Promise<void>, work: () => Promise<{ ok: true; text: string } | { error: string } | undefined>, scope: GitRefresh = 'write-all'): Promise<void> {
	if (state.busy) return;
	state.busy = true;
	state.error = '';
	try {
		const result = await work();
		if (result && 'error' in result) state.error = result.error;
		else if (result && result.text && result.text !== '(no output)') state.output = result.text;
	} finally {
		try {
			await refreshGit(state, scope, redraw);
		} finally {
			state.busy = false;
		}
	}
}

async function showRead(state: GitClientUiState, redraw: () => Promise<void>, work: () => Promise<string>): Promise<void> {
	state.output = await work();
	await refreshGit(state, 'rest', redraw);
}

function field(parent: HTMLElement, label: string, key: string, state: GitClientUiState): void {
	const row = parent.createDiv({ cls: 'decaf-menu-field' });
	row.createSpan({ text: label });
	const input = row.createEl('input', { attr: { type: 'text' } });
	input.value = state.fields[key] ?? '';
	input.addEventListener('input', () => {
		state.fields[key] = input.value;
	});
}

function check(parent: HTMLElement, label: string, key: string, state: GitClientUiState): void {
	const row = parent.createEl('label', { cls: 'decaf-git-check' });
	const box = row.createEl('input', { attr: { type: 'checkbox' } });
	box.checked = state.checks[key] === true;
	box.addEventListener('change', () => {
		state.checks[key] = box.checked;
	});
	row.createSpan({ text: label });
}

function button(parent: HTMLElement, label: string, onClick: () => unknown): void {
	parent.createEl('button', { text: label, attr: { type: 'button' } }).addEventListener('click', () => {
		void onClick();
	});
}

function checkKey(section: GitFileSection, file: string): string {
	return `${section}:${file}`;
}

function labelAction(action: string): string {
	if (action === 'stage') return 'Stage';
	if (action === 'unstage') return 'Unstage';
	if (action === 'discard') return 'Discard';
	if (action === 'ignore') return 'Ignore';
	if (action === 'blame') return 'Blame';
	return action;
}

function labelKind(kind: string): string {
	if (kind === 'reword') return 'Reword';
	if (kind === 'extend') return 'Extend';
	if (kind === 'fixup') return 'Fixup';
	if (kind === 'squash') return 'Squash';
	return 'Commit';
}
