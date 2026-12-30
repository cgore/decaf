// Draws the root Git tab with Obsidian buttons, pulldowns, and checkboxes.

import { askConfirm } from './confirm';
import {
	applyGitHunk,
	commitGitClient,
	commitGitVariant,
	createGitBranch,
	deleteGitBranch,
	discardGitPaths,
	fetchGitClient,
	loadGitClient,
	pullGitClient,
	pushGitClient,
	readGitClientBlame,
	readGitClientDiff,
	readGitClientShow,
	runGitClientMore,
	runGitClientRead,
	stageGitPaths,
	switchGitBranch,
	unstageGitPaths,
	type GitClientSnapshot,
} from './git-client';
import { hunkPatch, checkedSetActions, fileRowActions, hunkActions, type GitFileSection, type GitStatusFile } from './git-status-view';
import type { PermissionRule } from './permissions';
import type { App } from 'obsidian';

export interface GitClientUiState {
	checked: Set<string>;
	openFile: string | null;
	openSection: GitFileSection | null;
	openCommit: string | null;
	fileDiff: string;
	fileHunks: { header: string; patch: string }[];
	commitText: string;
	blameText: string;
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
}

export function emptyGitClientUi(): GitClientUiState {
	return {
		checked: new Set(),
		openFile: null,
		openSection: null,
		openCommit: null,
		fileDiff: '',
		fileHunks: [],
		commitText: '',
		blameText: '',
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
	drawHead(panel, loaded, state.error, () => {
		void redraw();
	});
	drawToolbar(app, panel, folder, rules, loaded, state, redraw);
	drawCommit(panel, folder, rules, state, redraw);
	if (loaded.conflict) drawConflict(app, panel, folder, rules, loaded, state, redraw);
	drawBranch(app, panel, folder, rules, loaded, state, redraw);
	if (!loaded.bare) {
		drawFiles(app, panel, folder, rules, 'Conflicts', 'conflict', loaded.status.conflicts, state, redraw);
		drawFiles(app, panel, folder, rules, 'Untracked files', 'untracked', loaded.status.untracked, state, redraw);
		drawFiles(app, panel, folder, rules, 'Unstaged changes', 'unstaged', loaded.status.unstaged, state, redraw);
		drawFiles(app, panel, folder, rules, 'Staged changes', 'staged', loaded.status.staged, state, redraw);
	}
	drawStashes(app, panel, folder, rules, loaded, state, redraw);
	drawCommits(panel, folder, rules, 'Unpulled', loaded.unpulled, state, redraw);
	drawCommits(panel, folder, rules, 'Unpushed', loaded.unpushed, state, redraw);
	drawCommits(panel, folder, rules, 'Recent commits', loaded.recent, state, redraw);
	drawMore(app, panel, folder, rules, state, redraw);
	if (state.output) panel.createEl('pre', { cls: 'decaf-git-output', text: state.output });
}

function drawHead(panel: HTMLElement, loaded: GitClientSnapshot, error: string, refresh: () => void): void {
	const box = panel.createDiv({ cls: 'decaf-git-head' });
	const headers = box.createDiv({ cls: 'decaf-git-headers' });
	if (error) drawHeaderLine(headers, { label: 'Error', name: '', detail: error, warning: true });
	for (const line of loaded.headers) drawHeaderLine(headers, line);
	if (loaded.bare) headers.createDiv({ cls: 'decaf-git-header-note', text: 'Bare repository.' });
	if (loaded.linked) headers.createDiv({ cls: 'decaf-git-header-note', text: 'Linked work tree.' });
	box.createEl('button', { text: 'Refresh', attr: { type: 'button' } }).addEventListener('click', () => refresh());
}

function drawHeaderLine(parent: HTMLElement, line: { label: string; name: string; detail: string; warning: boolean }): void {
	const row = parent.createDiv({ cls: line.warning ? 'decaf-git-header is-warning' : 'decaf-git-header' });
	row.createDiv({ cls: 'decaf-git-header-label', text: line.label });
	const body = row.createDiv({ cls: 'decaf-git-header-body' });
	if (line.name) body.createDiv({ cls: 'decaf-git-header-name', text: line.name });
	if (line.detail) body.createDiv({ cls: 'decaf-git-header-detail', text: line.detail });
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

function drawBranch(app: App, panel: HTMLElement, folder: string, rules: readonly PermissionRule[], loaded: GitClientSnapshot, state: GitClientUiState, redraw: () => Promise<void>): void {
	const row = panel.createDiv({ cls: 'decaf-git-toolbar' });
	const select = row.createEl('select');
	for (const branch of loaded.branches) {
		const option = select.createEl('option', { text: branch });
		option.value = branch;
	}
	if (loaded.currentBranch) select.value = loaded.currentBranch;
	select.addEventListener('change', () => {
		if (select.value && select.value !== loaded.currentBranch) void run(state, redraw, () => switchGitBranch(folder, select.value, rules));
	});
	const name = row.createEl('input', { attr: { type: 'text', placeholder: 'New branch' } });
	name.value = state.fields.branchName ?? '';
	name.addEventListener('input', () => {
		state.fields.branchName = name.value;
	});
	row.createEl('button', { text: 'Create branch', attr: { type: 'button' } }).addEventListener('click', () => {
		void run(state, redraw, () => createGitBranch(folder, state.fields.branchName ?? '', rules));
	});
	row.createEl('button', { text: 'Delete branch', attr: { type: 'button' } }).addEventListener('click', () => {
		void (async () => {
			const branch = select.value;
			if (!branch) return;
			if (!await askConfirm(app, 'Delete branch', `Delete ${branch}?`, 'Delete')) return;
			await run(state, redraw, () => deleteGitBranch(folder, branch, false, rules));
		})();
	});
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
	const fold = foldSection(panel, title, state);
	const chosen = files.filter((file) => state.checked.has(checkKey(section, file.path))).map((file) => file.path);
	if (chosen.length > 0) {
		const batch = fold.createDiv({ cls: 'decaf-git-toolbar' });
		for (const action of checkedSetActions(section)) {
			batch.createEl('button', { text: labelAction(action), attr: { type: 'button' } }).addEventListener('click', () => {
				void runFileAction(app, folder, rules, section, chosen, action, state, redraw);
			});
		}
	}
	for (const file of files) {
		const row = fold.createDiv({ cls: 'decaf-git-file' });
		const box = row.createEl('input', { attr: { type: 'checkbox' } });
		box.checked = state.checked.has(checkKey(section, file.path));
		box.addEventListener('change', () => {
			const key = checkKey(section, file.path);
			if (box.checked) state.checked.add(key);
			else state.checked.delete(key);
			void redraw();
		});
		const path = row.createEl('button', { cls: 'decaf-git-path', text: file.path, attr: { type: 'button' } });
		path.addEventListener('click', () => {
			void openFile(folder, rules, file, section, state, redraw);
		});
		for (const action of fileRowActions(section)) {
			row.createEl('button', { text: labelAction(action), attr: { type: 'button' } }).addEventListener('click', () => {
				void runFileAction(app, folder, rules, section, [file.path], action, state, redraw);
			});
		}
		if (state.openFile === file.path && state.openSection === section) drawDiff(app, fold, folder, rules, section, state, redraw);
	}
}

function drawDiff(app: App, parent: HTMLElement, folder: string, rules: readonly PermissionRule[], section: GitFileSection, state: GitClientUiState, redraw: () => Promise<void>): void {
	if (state.blameText) parent.createEl('pre', { cls: 'decaf-git-diff', text: state.blameText });
	parent.createEl('pre', { cls: 'decaf-git-diff', text: state.fileDiff || '(no diff)' });
	state.fileHunks.forEach((hunk, index) => {
		const row = parent.createDiv({ cls: 'decaf-git-hunk' });
		row.createDiv({ text: hunk.header });
		for (const action of hunkActions(section)) {
			row.createEl('button', { text: `${labelAction(action)} hunk`, attr: { type: 'button' } }).addEventListener('click', () => {
				void (async () => {
					if (action === 'discard' && !await askConfirm(app, 'Discard hunk', 'Discard this hunk?', 'Discard')) return;
					await run(state, redraw, () => applyGitHunk(folder, hunk.patch, action, section, rules));
				})();
			});
		}
		void index;
	});
}

function drawStashes(app: App, panel: HTMLElement, folder: string, rules: readonly PermissionRule[], loaded: GitClientSnapshot, state: GitClientUiState, redraw: () => Promise<void>): void {
	if (loaded.stashes.length === 0) return;
	const fold = foldSection(panel, 'Stashes', state);
	for (const stash of loaded.stashes) {
		const row = fold.createDiv({ cls: 'decaf-git-file' });
		row.createSpan({ text: stash.line });
		row.createEl('button', { text: 'Apply', attr: { type: 'button' } }).addEventListener('click', () => {
			void run(state, redraw, () => runGitClientMore(folder, 'stash-apply', { stash: stash.id }, {}, rules));
		});
		row.createEl('button', { text: 'Pop', attr: { type: 'button' } }).addEventListener('click', () => {
			void run(state, redraw, () => runGitClientMore(folder, 'stash-pop', { stash: stash.id }, {}, rules));
		});
		row.createEl('button', { text: 'Drop', attr: { type: 'button' } }).addEventListener('click', () => {
			void (async () => {
				if (!await askConfirm(app, 'Drop stash', `Drop ${stash.id}?`, 'Drop')) return;
				await run(state, redraw, () => runGitClientMore(folder, 'stash-drop', { stash: stash.id }, {}, rules));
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
				await redraw();
			})();
		});
		if (state.openCommit === commit.id) {
			fold.createEl('pre', { cls: 'decaf-git-diff', text: state.commitText });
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
		['tags', 'Tags'],
		['remotes', 'Remotes'],
		['merge', 'Merge'],
		['rebase', 'Rebase'],
		['cherry-pick', 'Cherry-pick'],
		['revert', 'Revert'],
		['reset', 'Reset'],
		['clean', 'Clean'],
		['log', 'Log'],
		['grep', 'Grep'],
		['reflog', 'Reflog'],
		['files', 'Tracked files'],
		['ignore', 'Ignore'],
		['bisect', 'Bisect'],
		['submodules', 'Submodules'],
		['worktrees', 'Worktrees'],
	];
	for (const [value, label] of choices) {
		const option = select.createEl('option', { text: label });
		option.value = value ?? '';
	}
	select.value = state.more;
	select.addEventListener('change', () => {
		state.more = select.value;
		void redraw();
	});
	if (!state.more) return;
	const form = box.createDiv({ cls: 'decaf-git-more-form' });
	if (state.more === 'stash') {
		field(form, 'Message', 'message', state);
		check(form, 'Include untracked', 'untracked', state);
		button(form, 'Stash', () => run(state, redraw, () => runGitClientMore(folder, 'stash', state.fields, state.checks, rules)));
	} else if (state.more === 'tags') {
		field(form, 'Name', 'name', state);
		field(form, 'Commit', 'commit', state);
		field(form, 'Message', 'message', state);
		button(form, 'Create tag', () => run(state, redraw, () => runGitClientMore(folder, 'tag-create', state.fields, state.checks, rules)));
		button(form, 'Delete tag', () => run(state, redraw, () => runGitClientMore(folder, 'tag-delete', state.fields, state.checks, rules)));
		button(form, 'List tags', () => showRead(state, redraw, () => runGitClientRead(folder, 'tags', '', rules)));
	} else if (state.more === 'remotes') {
		field(form, 'Name', 'name', state);
		field(form, 'URL', 'url', state);
		button(form, 'Add remote', () => run(state, redraw, () => runGitClientMore(folder, 'remote-add', state.fields, state.checks, rules)));
		button(form, 'Remove remote', () => run(state, redraw, () => runGitClientMore(folder, 'remote-remove', state.fields, state.checks, rules)));
		button(form, 'List remotes', () => showRead(state, redraw, () => runGitClientRead(folder, 'remotes', '', rules)));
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
					await redraw();
					return;
				}
				if (!await askConfirm(app, 'Clean', listed.text || 'Delete untracked files?', 'Clean')) return;
				await run(state, redraw, () => runGitClientMore(folder, 'clean-run', state.fields, state.checks, rules));
			})();
		});
	} else if (state.more === 'log') button(form, 'Log', () => showRead(state, redraw, () => runGitClientRead(folder, 'log', '', rules)));
	else if (state.more === 'grep') {
		field(form, 'Query', 'query', state);
		button(form, 'Grep', () => showRead(state, redraw, () => runGitClientRead(folder, 'grep', state.fields.query ?? '', rules)));
	} else if (state.more === 'reflog') button(form, 'Reflog', () => showRead(state, redraw, () => runGitClientRead(folder, 'reflog', '', rules)));
	else if (state.more === 'files') button(form, 'Tracked files', () => showRead(state, redraw, () => runGitClientRead(folder, 'files', '', rules)));
	else if (state.more === 'ignore') {
		field(form, 'Path', 'path', state);
		button(form, 'Ignore', () => run(state, redraw, () => runGitClientMore(folder, 'ignore', state.fields, state.checks, rules)));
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

function foldSection(panel: HTMLElement, title: string, state: GitClientUiState): HTMLElement {
	const open = state.folds[title] !== false;
	const wrap = panel.createDiv({ cls: 'decaf-git-section' });
	const heading = wrap.createEl('button', { cls: 'decaf-git-fold', text: `${open ? '▾' : '▸'} ${title}`, attr: { type: 'button' } });
	const body = wrap.createDiv({ cls: 'decaf-git-section-body' });
	if (!open) body.hide();
	heading.addEventListener('click', () => {
		state.folds[title] = !open;
		if (open) body.hide();
		else body.show();
		heading.setText(`${open ? '▸' : '▾'} ${title}`);
	});
	return body;
}

async function openFile(folder: string, rules: readonly PermissionRule[], file: GitStatusFile, section: GitFileSection, state: GitClientUiState, redraw: () => Promise<void>): Promise<void> {
	if (state.openFile === file.path && state.openSection === section) {
		state.openFile = null;
		state.openSection = null;
		state.fileDiff = '';
		state.fileHunks = [];
		state.blameText = '';
		await redraw();
		return;
	}
	state.openFile = file.path;
	state.openSection = section;
	state.blameText = '';
	const diff = await readGitClientDiff(folder, file.path, section, rules);
	if ('error' in diff) {
		state.fileDiff = diff.error;
		state.fileHunks = [];
	} else {
		state.fileDiff = diff.text;
		const parsed = diff.files[0];
		state.fileHunks = parsed ? parsed.hunks.map((hunk) => ({ header: hunk.header, patch: hunkPatch(parsed, hunk) })) : [];
	}
	await redraw();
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
): Promise<void> {
	if (action === 'blame') {
		state.blameText = await readGitClientBlame(folder, paths[0] ?? '', rules);
		state.openFile = paths[0] ?? null;
		state.openSection = section;
		await redraw();
		return;
	}
	if (action === 'ignore') {
		await run(state, redraw, async () => {
			for (const file of paths) {
				const result = await runGitClientMore(folder, 'ignore', { path: file }, {}, rules);
				if ('error' in result) return result;
			}
			return { ok: true as const, text: '' };
		});
		return;
	}
	if (action === 'discard' && !await askConfirm(app, 'Discard', `Discard changes in ${paths.join(', ')}?`, 'Discard')) return;
	await run(state, redraw, async () => {
		if (action === 'stage') return stageGitPaths(folder, paths, rules);
		if (action === 'unstage') return unstageGitPaths(folder, paths, rules);
		return discardGitPaths(folder, paths, section, rules);
	});
}

async function run(state: GitClientUiState, redraw: () => Promise<void>, work: () => Promise<{ ok: true; text: string } | { error: string } | undefined>): Promise<void> {
	if (state.busy) return;
	state.busy = true;
	state.error = '';
	try {
		const result = await work();
		if (result && 'error' in result) state.error = result.error;
		else if (result && result.text && result.text !== '(no output)') state.output = result.text;
	} finally {
		state.busy = false;
		await redraw();
	}
}

async function showRead(state: GitClientUiState, redraw: () => Promise<void>, work: () => Promise<string>): Promise<void> {
	state.output = await work();
	await redraw();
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
