// Git tool handlers. A read returns text. A change queues Accept.

import { MarkdownView, TFile, type App } from 'obsidian';
import { setFrontmatterValue } from './chat-format';
import type { DecafSettings } from './connections';
import { formatGitGrep, formatGitList, formatGitStatus, gitAddArgs, gitBlameArgs, gitBranchArgs, gitBranchCreateArgs, gitBranchDeleteArgs, gitCommandDenied, gitCommitArgs, gitDiffArgs, gitGrepArgs, gitFetchArgs, gitGrepUnknownOption, gitPullArgs, gitPullArgv, gitPushArgs, gitPushArgv, gitStashApplyArgs, gitStashDropArgs, gitStashListArgs, gitStashPopArgs, gitStashPushArgs, gitMergeAbortArgs, gitMergeArgs, gitCherryPickAbortArgs, gitCherryPickArgs, gitCleanArgs, gitCleanWrite, parseCleanDryRun, gitRebaseAbortArgs, gitResetArgs, gitRevertAbortArgs, gitRevertArgs, gitRebaseArgs, gitRebaseContinueArgs, gitRebaseSkipArgs, gitTagCreateArgs, gitTagDeleteArgs, gitTagListArgs, stashListLine, gitLogArgs, gitLsFilesArgs, gitPublishedUpstream, gitReflogArgs, gitRemoteAddArgs, gitRemoteArgs, gitRemoteRemoveArgs, gitRestoreArgs, gitShowArgs, gitSwitchArgs, gitUnstageArgs, formatGitRemotes, listedOrigin, redactGitRemoteText, upstreamRemote } from './git-args';
import { existsSync, realpathSync } from 'fs';
import path from 'path';
import { configFolderProblem, folderKind, gitFolderProblem, probeRepo, type BareProbe, type RepoProbe, type WorkTreeProbe } from './git-repo';
import { formatGitOutput, gitPathEntries, noopGitEditor, presentGitRead, runGit, type GitRunResult } from './git-run';
import { liveNoteView } from './live-note';
import { MACHINE_KEY, machineName } from './machine';
import type { GitChange, GitSetup, GitSetupOffer } from './note-text';
import { decidePath, type PermissionPrompt, type PermissionRule, type PermissionVerdict } from './permissions';
import { queuedPreviewLead, type ProposalGate } from './proposal-gate';
import { projectMarkdownsForChat } from './project-files';
import { extraRootsForChat } from './root-records';
import { vaultBasePath } from './turn-context';

export interface GitRootRecord {
	id: string;
	folder: string | null;
	type: 'vault' | 'code' | 'folder';
	versionControl: 'none' | 'git';
	writes: 'allow' | 'refuse';
	notePath: string | null;
	legacy: boolean;
	problem: string | null;
	pathProblem: string | null;
}

export async function loadGitRoots(app: App, markdown: string, settings: DecafSettings, sourcePath = ''): Promise<{ roots: GitRootRecord[] } | { error: string }> {
	const machine = machineName(app.loadLocalStorage(MACHINE_KEY));
	const vault = vaultBasePath(app);
	const project = sourcePath ? await projectMarkdownsForChat(app, markdown, sourcePath) : null;
	const extra = extraRootsForChat(app, markdown, project, sourcePath, machine, vault);
	if ('error' in extra) return extra;
	if (extra.roots.some((root) => root.id === 'vault')) return { error: 'The name vault is the running vault.' };
	const roots: GitRootRecord[] = [{
		id: 'vault',
		folder: vault,
		type: 'vault',
		versionControl: settings.vaultVersionControl,
		writes: 'allow',
		notePath: null,
		legacy: false,
		problem: null,
		pathProblem: null,
	}];
	for (const root of extra.roots) {
		roots.push({
			id: root.id,
			folder: root.folder,
			type: root.type,
			versionControl: root.versionControl,
			writes: root.writes,
			notePath: root.notePath,
			legacy: root.legacy,
			problem: root.problem,
			pathProblem: root.pathProblem,
		});
	}
	return { roots };
}

export async function runGitTool(options: {
	name: string;
	args: Record<string, unknown>;
	app: App;
	markdown: string;
	settings: DecafSettings;
	rules: readonly PermissionRule[];
	ask: (prompt: PermissionPrompt) => Promise<PermissionVerdict>;
	onProposal: (proposal: GitChange | GitSetup) => number;
	proposals: ProposalGate;
	whenStopped?: () => Promise<void>;
	isStopped?: () => boolean;
	sourcePath?: string;
}): Promise<string> {
	const root = typeof options.args.root === 'string' ? options.args.root.trim() : '';
	const folderPath = typeof options.args.path === 'string' ? options.args.path.trim() : '';
	if (root && folderPath) return 'Pass root or path, not both.';
	const loaded = await loadGitRoots(options.app, options.markdown, options.settings, options.sourcePath ?? '');
	if ('error' in loaded) return loaded.error;
	const target = await resolveGitFolder(options.app, loaded.roots, root, folderPath, options.rules, options.ask);
	if ('error' in target) return target.error;
	if (options.isStopped?.()) return 'Stopped.';
	const probe = await probeRepo(target.folder);
	const setup = setupFor(target.record, probe);
	if (setup && (options.name !== 'git_init' || target.record?.versionControl === 'git')) {
		return queueSetup(options, target, setup);
	}
	if (options.name === 'git_init') return proposeInit(options, target, probe, options.rules);
	if (probe.kind === 'missing-git') return 'Git is not installed. Decaf does not install it.';
	if (probe.kind !== 'repo') return 'That folder is not a Git repository.';
	if (options.name === 'git_status') return readStatus(options, target.folder, probe.repo, options.rules);
	if (options.name === 'git_diff') return readDiff(options, target.folder, probe.repo, options.rules);
	if (options.name === 'git_log') return readLog(options, target.folder, options.rules);
	if (options.name === 'git_show') return readShow(options, target.folder, options.rules);
	if (options.name === 'git_blame') return readBlame(options, target.folder, probe.repo, options.rules);
	if (options.name === 'git_ls_files') return readLsFiles(options, target.folder, probe.repo, options.rules);
	if (options.name === 'git_reflog') return readReflog(options, target.folder, options.rules);
	if (options.name === 'git_grep') return readGrep(options, target.folder, target.label, probe.repo, options.rules);
	if (options.name === 'git_add') return proposeAdd(options, target, probe.repo, options.rules);
	if (options.name === 'git_unstage') return proposeUnstage(options, target, probe.repo, options.rules);
	if (options.name === 'git_commit') return proposeCommit(options, target, probe.repo, options.rules);
	if (options.name === 'git_restore') return proposeRestore(options, target, probe.repo, options.rules);
	if (options.name === 'git_branch') return readBranch(options, target.folder, probe.repo, options.rules);
	if (options.name === 'git_branch_create') return proposeBranchCreate(options, target, probe.repo, options.rules);
	if (options.name === 'git_switch') return proposeSwitch(options, target, probe.repo, options.rules);
	if (options.name === 'git_branch_delete') return proposeBranchDelete(options, target, probe.repo, options.rules);
	if (options.name === 'git_remote') return readRemote(options, target.folder, options.rules);
	if (options.name === 'git_remote_add') return proposeRemoteAdd(options, target, options.rules);
	if (options.name === 'git_remote_remove') return proposeRemoteRemove(options, target, options.rules);
	if (options.name === 'git_fetch') return proposeFetch(options, target, options.rules);
	if (options.name === 'git_pull') return proposePull(options, target, probe.repo, options.rules);
	if (options.name === 'git_push') return proposePush(options, target, options.rules);
	if (options.name === 'git_stash_list') return readStashList(options, target.folder, probe.repo, options.rules);
	if (options.name === 'git_stash_push') return proposeStashPush(options, target, probe.repo, options.rules);
	if (options.name === 'git_stash_apply') return proposeStashApply(options, target, probe.repo, options.rules);
	if (options.name === 'git_stash_pop') return proposeStashPop(options, target, probe.repo, options.rules);
	if (options.name === 'git_stash_drop') return proposeStashDrop(options, target, probe.repo, options.rules);
	if (options.name === 'git_tag_list') return readTagList(options, target.folder, options.rules);
	if (options.name === 'git_tag_create') return proposeTagCreate(options, target, options.rules);
	if (options.name === 'git_tag_delete') return proposeTagDelete(options, target, options.rules);
	if (options.name === 'git_merge') return proposeMerge(options, target, probe.repo, options.rules);
	if (options.name === 'git_merge_abort') return proposeMergeAbort(options, target, probe.repo, options.rules);
	if (options.name === 'git_rebase') return proposeRebase(options, target, probe.repo, options.rules);
	if (options.name === 'git_rebase_continue') return proposeRebaseContinue(options, target, probe.repo, options.rules);
	if (options.name === 'git_rebase_abort') return proposeRebaseAbort(options, target, probe.repo, options.rules);
	if (options.name === 'git_rebase_skip') return proposeRebaseSkip(options, target, probe.repo, options.rules);
	if (options.name === 'git_cherry_pick') return proposeCherryPick(options, target, probe.repo, options.rules);
	if (options.name === 'git_cherry_pick_abort') return proposeCherryPickAbort(options, target, probe.repo, options.rules);
	if (options.name === 'git_revert') return proposeRevert(options, target, probe.repo, options.rules);
	if (options.name === 'git_revert_abort') return proposeRevertAbort(options, target, probe.repo, options.rules);
	if (options.name === 'git_reset') return proposeReset(options, target, probe.repo, options.rules);
	if (options.name === 'git_clean') return proposeClean(options, target, probe.repo, options.rules);
	return 'That Git tool is not available.';
}

export async function applyVersionControlNone(app: App, proposal: GitSetup, saveSettings: () => Promise<void>, settings: DecafSettings): Promise<void> {
	if (proposal.vaultSetting) {
		settings.vaultVersionControl = 'none';
		await saveSettings();
		return;
	}
	if (!proposal.notePath) throw new Error('That root has no note to update.');
	const file = app.vault.getAbstractFileByPath(proposal.notePath);
	if (!(file instanceof TFile)) throw new Error('That root note is missing.');
	const open = app.workspace.getLeavesOfType('markdown').find((leaf) => leaf.view instanceof MarkdownView && leaf.view.file?.path === file.path);
	if (open?.view instanceof MarkdownView) {
		const before = open.view.editor.getValue();
		const after = setFrontmatterValue(before, 'decaf-version-control', 'none');
		if (before !== after) open.view.editor.setValue(after);
		return;
	}
	const live = liveNoteView(app, file);
	const current = live?.liveNoteText();
	if (live && typeof current === 'string') {
		const after = setFrontmatterValue(current, 'decaf-version-control', 'none');
		if (current !== after) {
			live.setLiveNoteText(after);
			await app.vault.modify(file, after);
		}
		return;
	}
	await app.vault.process(file, (data) => setFrontmatterValue(data, 'decaf-version-control', 'none'));
}

async function readStatus(options: { whenStopped?: () => Promise<void>; isStopped?: () => boolean }, folder: string, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const refused = gitCommandDenied('git status --porcelain=v1 -b -unormal', [], rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const result = await runGit(['status', '--porcelain=v1', '-b', '-unormal'], folder, options.whenStopped?.());
	return presentGitRead(result, (stdout) => formatGitStatus(stdout, repo.linked));
}

async function readDiff(options: { args: Record<string, unknown>; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, folder: string, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitDiffArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const result = await runGit(built.argv, folder, options.whenStopped?.());
	return presentGitRead(result, (stdout) => stdout.trim());
}

async function readLog(options: { args: Record<string, unknown>; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, folder: string, rules: readonly PermissionRule[]): Promise<string> {
	const built = gitLogArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const result = await runGit(built.argv, folder, options.whenStopped?.());
	return presentGitRead(result, (stdout) => formatGitList(stdout, built.max));
}

async function readShow(options: { args: Record<string, unknown>; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, folder: string, rules: readonly PermissionRule[]): Promise<string> {
	const built = gitShowArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const result = await runGit(built.argv, folder, options.whenStopped?.());
	return presentGitRead(result, (stdout) => stdout.trim());
}

async function readBlame(options: { args: Record<string, unknown>; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, folder: string, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitBlameArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const result = await runGit(built.argv, folder, options.whenStopped?.());
	return presentGitRead(result, (stdout) => stdout.trim());
}

async function readLsFiles(options: { args: Record<string, unknown>; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, folder: string, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitLsFilesArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const result = await runGit(built.argv, folder, options.whenStopped?.());
	return presentGitRead(result, (stdout) => formatGitList(stdout, 40));
}

async function readReflog(options: { args: Record<string, unknown>; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, folder: string, rules: readonly PermissionRule[]): Promise<string> {
	const built = gitReflogArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const result = await runGit(built.argv, folder, options.whenStopped?.());
	return presentGitRead(result, (stdout) => formatGitList(stdout, built.max));
}

async function readGrep(options: { args: Record<string, unknown>; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, folder: string, label: string, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitGrepArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	let result = await runGit(built.argv, folder, options.whenStopped?.());
	if (grepRetry(result)) {
		const again = gitCommandDenied(built.retryCanonical, built.operands, rules);
		if (again) return again;
		if (options.isStopped?.()) return 'Stopped.';
		result = await runGit(built.retryArgv, folder, options.whenStopped?.());
	}
	if (result.code === 1 && !result.stopped && !result.timedOut && !result.enoent && !result.cut) return `No matches for "${built.query}" in ${label}.`;
	return presentGitRead(result, (stdout) => formatGitGrep(stdout, built.max));
}

function grepRetry(result: { code: number | null; stderr: string; timedOut: boolean; cut: boolean; enoent: boolean; stopped: boolean }): boolean {
	return result.code !== 0 && result.code !== null && !result.timedOut && !result.cut && !result.enoent && !result.stopped && gitGrepUnknownOption(result.stderr);
}

async function proposeAdd(options: { args: Record<string, unknown>; onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitAddArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const preview = await runGit(built.preview, target.folder, options.whenStopped?.());
	const failed = gitPreviewFailure(preview);
	if (failed) return failed;
	const shown = built.operands.length > 0
		? `${built.operands.join('\n')}\n\n${presentGitRead(preview, (stdout) => stdout.trim())}`
		: `${presentGitRead(preview, (stdout) => formatGitList(stdout, 40))}\nThis stages every change in the work tree, including deletions.`;
	const change: GitChange = {
		kind: 'git',
		title: built.title,
		body: refuseLine(target.record, shown),
		note: 'Undo does not unstage.',
		cwd: target.folder,
		args: built.argv,
		danger: null,
		writes: target.record?.writes ?? 'allow',
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'stage', target.label));
}

async function proposeUnstage(options: { args: Record<string, unknown>; onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitUnstageArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const preview = await runGit(built.preview, target.folder, options.whenStopped?.());
	const failed = gitPreviewFailure(preview);
	if (failed) return failed;
	if (!preview.stdout.trim()) return 'Nothing is staged.';
	const change: GitChange = {
		kind: 'git',
		title: built.title,
		body: refuseLine(target.record, `${presentGitRead(preview, (stdout) => stdout.trim())}\nThe work tree files stay as they are.`),
		note: 'Undo does not stage it again.',
		cwd: target.folder,
		args: built.argv,
		danger: null,
		writes: target.record?.writes ?? 'allow',
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'unstage', target.label));
}

async function proposeCommit(options: { args: Record<string, unknown>; onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitCommitArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const diff = await runGit(built.preview, target.folder, options.whenStopped?.());
	const failed = gitPreviewFailure(diff);
	if (failed) return failed;
	const empty = !diff.stdout.trim();
	if (!built.amend && empty) return 'Nothing is staged.';
	const names = await runGit(built.names, target.folder, options.whenStopped?.());
	const namesFailed = gitPreviewFailure(names);
	if (namesFailed) return namesFailed;
	let published = '';
	if (built.amend) {
		const status = await runGit(['status', '-sb'], target.folder, options.whenStopped?.());
		const statusFailed = gitPreviewFailure(status);
		if (statusFailed) return statusFailed;
		const upstream = gitPublishedUpstream(status.stdout);
		if (upstream) published = `This commit is already on ${upstream}. Amending rewrites a published commit.`;
	}
	const parts = [built.message];
	if (empty) parts.push('This only replaces the message. Nothing new is staged.');
	else {
		parts.push(presentGitRead(diff, (stdout) => stdout.trim()));
		const listed = formatGitList(names.stdout, 40);
		if (listed) parts.push(listed);
	}
	if (built.amend) parts.push('This replaces the last commit.');
	if (published) parts.push(published);
	const change: GitChange = {
		kind: 'git',
		title: built.title,
		body: refuseLine(target.record, parts.join('\n\n')),
		note: 'Undo does not undo the commit.',
		cwd: target.folder,
		args: built.argv,
		danger: built.amend ? 'discard' : null,
		writes: target.record?.writes ?? 'allow',
		editor: true,
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, built.amend ? 'amend the last commit' : 'commit', target.label));
}

async function proposeRestore(options: { args: Record<string, unknown>; onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitRestoreArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const preview = await runGit(built.preview, target.folder, options.whenStopped?.());
	const failed = gitPreviewFailure(preview);
	if (failed) return failed;
	const change: GitChange = {
		kind: 'git',
		title: built.title,
		body: refuseLine(target.record, `${presentGitRead(preview, (stdout) => stdout.trim())}\nThis discards uncommitted changes in these files. Undo does not bring them back.`),
		note: 'Undo does not bring the changes back.',
		cwd: target.folder,
		args: built.argv,
		danger: 'discard',
		writes: target.record?.writes ?? 'allow',
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'discard changes', target.label));
}

async function readBranch(options: { args: Record<string, unknown>; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, folder: string, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitBranchArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const local = await runGit(built.argv, folder, options.whenStopped?.());
	const failed = gitPreviewFailure(local);
	if (failed) return failed;
	const localText = presentGitRead(local, (stdout) => formatGitList(stdout, 40));
	if (!built.remote) return localText;
	const again = gitCommandDenied(built.remoteCanonical, [], rules);
	if (again) return again;
	if (options.isStopped?.()) return 'Stopped.';
	const remote = await runGit(built.remoteArgv, folder, options.whenStopped?.());
	const remoteFailed = gitPreviewFailure(remote);
	if (remoteFailed) return remoteFailed;
	const remoteText = presentGitRead(remote, (stdout) => formatGitList(stdout, 40));
	return `${localText}\n\nRemote-tracking branches\n${remoteText}`;
}

async function proposeBranchCreate(options: { args: Record<string, unknown>; onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitBranchCreateArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const preview = await runGit(built.preview, target.folder, options.whenStopped?.());
	const failed = gitPreviewFailure(preview);
	if (failed) return failed;
	const change: GitChange = {
		kind: 'git',
		title: built.title,
		body: refuseLine(target.record, `${built.name}\n${built.start}\n\n${presentGitRead(preview, (stdout) => stdout.trim())}`),
		note: 'Undo does not delete the branch.',
		cwd: target.folder,
		args: built.argv,
		danger: null,
		writes: target.record?.writes ?? 'allow',
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'create a branch', target.label));
}

async function proposeSwitch(options: { args: Record<string, unknown>; onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitSwitchArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const preview = await runGit(built.preview, target.folder, options.whenStopped?.());
	const failed = gitPreviewFailure(preview);
	if (failed) return failed;
	const status = presentGitRead(preview, (stdout) => formatGitStatus(stdout, repo.linked));
	const change: GitChange = {
		kind: 'git',
		title: built.title,
		body: refuseLine(target.record, `${status}\nDecaf does not stash or discard local changes. If Git refuses, the card shows that.`),
		note: 'Undo does not switch back.',
		cwd: target.folder,
		args: built.argv,
		danger: null,
		writes: target.record?.writes ?? 'allow',
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'switch branches', target.label));
}

async function proposeBranchDelete(options: { args: Record<string, unknown>; onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitBranchDeleteArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const preview = await runGit(built.preview, target.folder, options.whenStopped?.());
	if (preview.stopped || preview.timedOut || preview.enoent || preview.cut) return formatGitOutput(preview);
	if (preview.code !== 0 && preview.code !== 1) return formatGitOutput(preview);
	const parts = [preview.code === 0 ? `${built.name} is merged into HEAD.` : `${built.name} is not merged into HEAD.`];
	if (built.force) parts.push(`This deletes ${built.name} even if it is not merged. The commits can remain in the reflog until Git prunes them.`);
	const change: GitChange = {
		kind: 'git',
		title: built.title,
		body: refuseLine(target.record, parts.join('\n\n')),
		note: 'Undo does not restore the branch.',
		cwd: target.folder,
		args: built.argv,
		danger: built.force ? 'discard' : null,
		writes: target.record?.writes ?? 'allow',
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'delete a branch', target.label));
}

async function readRemote(options: { whenStopped?: () => Promise<void>; isStopped?: () => boolean }, folder: string, rules: readonly PermissionRule[]): Promise<string> {
	const built = gitRemoteArgs();
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const result = await runGit(built.argv, folder, options.whenStopped?.());
	return redactGitRemoteText(presentGitRead(result, (stdout) => formatGitRemotes(stdout)));
}

function proposeRemoteAdd(options: { args: Record<string, unknown>; onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; isStopped?: () => boolean }, target: ResolvedFolder, rules: readonly PermissionRule[]): Promise<string> {
	const built = gitRemoteAddArgs(options.args);
	if ('error' in built) return Promise.resolve(built.error);
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return Promise.resolve(refused);
	if (options.isStopped?.()) return Promise.resolve('Stopped.');
	const change: GitChange = {
		kind: 'git',
		title: built.title,
		body: refuseLine(target.record, `${built.name}\n${built.url}`),
		note: 'Undo does not remove the remote.',
		cwd: target.folder,
		args: built.argv,
		danger: null,
		writes: target.record?.writes ?? 'allow',
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'add a remote', target.label));
}

async function proposeRemoteRemove(options: { args: Record<string, unknown>; onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, rules: readonly PermissionRule[]): Promise<string> {
	const built = gitRemoteRemoveArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const preview = await runGit(built.preview, target.folder, options.whenStopped?.());
	const failed = gitPreviewFailure(preview);
	if (failed) return redactGitRemoteText(failed);
	const change: GitChange = {
		kind: 'git',
		title: built.title,
		body: refuseLine(target.record, `${built.name}\n${redactGitRemoteText(preview.stdout.trim())}`),
		note: 'This does not delete branches. Undo does not add the remote back.',
		cwd: target.folder,
		args: built.argv,
		danger: null,
		writes: target.record?.writes ?? 'allow',
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'remove a remote', target.label));
}

async function proposeFetch(options: { args: Record<string, unknown>; onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, rules: readonly PermissionRule[]): Promise<string> {
	const built = gitFetchArgs(options.args);
	if ('error' in built) return built.error;
	const remote = await resolveGitRemote(built.remote, target.folder, options.whenStopped?.(), options.isStopped);
	if (typeof remote !== 'string') return remote.error;
	const argv = ['fetch', remote];
	const canonical = ['git', 'fetch', remote];
	const operands = [remote];
	if (built.refspec) {
		argv.push(built.refspec);
		canonical.push(built.refspec);
		operands.push(built.refspec);
	}
	const refused = gitCommandDenied(canonical.join(' '), operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const what = built.refspec ?? "the remote's default branches";
	const change: GitChange = {
		kind: 'git',
		title: `Fetch ${remote}`,
		body: refuseLine(target.record, `${remote}\n${what}\n\nThis downloads. It does not merge and it does not publish.`),
		note: 'Undo does not remove what was fetched.',
		cwd: target.folder,
		args: argv,
		danger: null,
		writes: target.record?.writes ?? 'allow',
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'fetch', target.label));
}

async function proposePull(options: { args: Record<string, unknown>; onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitPullArgs(options.args);
	if ('error' in built) return built.error;
	const remote = await resolveGitRemote(built.remote, target.folder, options.whenStopped?.(), options.isStopped);
	if (typeof remote !== 'string') return remote.error;
	const planned = gitPullArgv(remote, built.branch, built.rebase, built.ffOnly);
	const refused = gitCommandDenied(planned.canonical, planned.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const status = await runGit(['status', '-sb'], target.folder, options.whenStopped?.());
	const statusFailed = gitPreviewFailure(status);
	if (statusFailed) return statusFailed;
	const parts = [presentGitRead(status, (stdout) => stdout.trim())];
	const range = await pullRange(built.branch, remote, target.folder, options.whenStopped?.(), options.isStopped);
	if (typeof range !== 'string' && range !== null) return range.error;
	if (range) {
		if (options.isStopped?.()) return 'Stopped.';
		const log = await runGit(['log', '--oneline', '-n', '41', range], target.folder, options.whenStopped?.());
		const logFailed = gitPreviewFailure(log);
		if (logFailed) return logFailed;
		parts.push(presentGitRead(log, (stdout) => formatGitList(stdout, 40)));
	}
	parts.push('A conflict stops the command. Decaf does not open a merge tool.');
	if (built.rebase) parts.push('This rebases local commits on top of the remote.');
	const change: GitChange = {
		kind: 'git',
		title: planned.title,
		body: refuseLine(target.record, parts.join('\n\n')),
		note: 'Undo does not undo the pull.',
		cwd: target.folder,
		args: planned.argv,
		danger: null,
		writes: target.record?.writes ?? 'allow',
		editor: built.rebase,
		conflicts: true,
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'pull', target.label));
}

async function proposePush(options: { args: Record<string, unknown>; onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, rules: readonly PermissionRule[]): Promise<string> {
	const built = gitPushArgs(options.args);
	if ('error' in built) return built.error;
	const remote = await resolveGitRemote(built.remote, target.folder, options.whenStopped?.(), options.isStopped);
	if (typeof remote !== 'string') return remote.error;
	const branch = await resolvePushBranch(built.branch, target.folder, options.whenStopped?.(), options.isStopped);
	if (typeof branch !== 'string') return branch.error;
	const planned = gitPushArgv(remote, branch, built.force);
	const refused = gitCommandDenied(planned.canonical, planned.operands, rules);
	if (refused) return refused;
	const parts = built.force
		? ['This force-pushes with --force-with-lease. It can discard commits on the remote. A plain --force is not used.']
		: [`This publishes ${branch} to ${remote}.`];
	if (!built.force) {
		if (options.isStopped?.()) return 'Stopped.';
		const status = await runGit(['status', '-sb'], target.folder, options.whenStopped?.());
		const failed = gitPreviewFailure(status);
		if (failed) return failed;
		parts.push(presentGitRead(status, (stdout) => stdout.trim()));
	}
	const change: GitChange = {
		kind: 'git',
		title: planned.title,
		body: refuseLine(target.record, parts.join('\n\n')),
		note: 'Undo does not remove the remote commits.',
		cwd: target.folder,
		args: planned.argv,
		danger: planned.danger,
		writes: target.record?.writes ?? 'allow',
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'push', target.label));
}

async function resolvePushBranch(requested: string | null, folder: string, stop: Promise<void> | undefined, isStopped?: () => boolean): Promise<string | { error: string }> {
	if (requested) return requested;
	if (isStopped?.()) return { error: 'Stopped.' };
	const head = await runGit(['rev-parse', '--abbrev-ref', 'HEAD'], folder, stop);
	if (head.stopped || head.timedOut || head.enoent) return { error: formatGitOutput(head) };
	if (head.code !== 0 && !(head.cut && head.code === null)) return { error: formatGitOutput(head) };
	const name = firstGitLine(head.stdout).trim();
	if (!name || name === 'HEAD') return { error: 'Pass a branch.' };
	return name;
}

async function pullRange(branch: string | null, remote: string, folder: string, stop: Promise<void> | undefined, isStopped?: () => boolean): Promise<string | null | { error: string }> {
	if (branch) return `HEAD..${remote}/${branch}`;
	if (isStopped?.()) return { error: 'Stopped.' };
	const upstream = await runGit(['rev-parse', '--abbrev-ref', '@{upstream}'], folder, stop);
	if (upstream.stopped || upstream.timedOut || upstream.enoent) return { error: formatGitOutput(upstream) };
	if (upstream.code !== 0) return null;
	const short = firstGitLine(upstream.stdout);
	if (!short.includes('/')) return null;
	return `HEAD..${short}`;
}

async function resolveGitRemote(requested: string | null, folder: string, stop: Promise<void> | undefined, isStopped?: () => boolean): Promise<string | { error: string }> {
	if (requested) return requested;
	if (isStopped?.()) return { error: 'Stopped.' };
	const upstream = await runGit(['rev-parse', '--abbrev-ref', '@{upstream}'], folder, stop);
	if (upstream.stopped || upstream.timedOut || upstream.enoent) return { error: formatGitOutput(upstream) };
	if (upstream.code === 0) {
		const name = upstreamRemote(firstGitLine(upstream.stdout));
		if (name) return name;
	}
	if (isStopped?.()) return { error: 'Stopped.' };
	const listed = await runGit(['remote'], folder, stop);
	if (listed.stopped || listed.timedOut || listed.enoent) return { error: formatGitOutput(listed) };
	if (listed.code !== 0 && !(listed.cut && listed.code === null)) return { error: formatGitOutput(listed) };
	if (listedOrigin(listed.stdout)) return 'origin';
	return { error: 'Pass a remote.' };
}

function firstGitLine(stdout: string): string {
	return stdout.split(/\r?\n/).find((line) => line.trim().length > 0) ?? '';
}

function gitPreviewFailure(result: GitRunResult): string | null {
	if (result.stopped || result.timedOut || result.enoent) return formatGitOutput(result);
	if (result.code !== 0 && !(result.cut && result.code === null)) return formatGitOutput(result);
	return null;
}

function gitHardFailure(result: GitRunResult): string | null {
	if (result.stopped || result.timedOut || result.enoent) return formatGitOutput(result);
	if (result.cut && result.code === null) return formatGitOutput(result);
	return null;
}

async function readStashList(options: { whenStopped?: () => Promise<void>; isStopped?: () => boolean }, folder: string, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitStashListArgs();
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const result = await runGit(built.argv, folder, options.whenStopped?.());
	return presentGitRead(result, (stdout) => formatGitList(stdout, 40));
}

async function proposeStashPush(options: { args: Record<string, unknown>; onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitStashPushArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const preview = await runGit(built.preview, target.folder, options.whenStopped?.());
	const failed = gitPreviewFailure(preview);
	if (failed) return failed;
	const parts = [presentGitRead(preview, (stdout) => formatGitStatus(stdout, repo.linked))];
	if (built.includeUntracked) parts.push('This also stashes untracked files. Ignored files stay.');
	const change: GitChange = {
		kind: 'git',
		title: built.title,
		body: refuseLine(target.record, parts.join('\n\n')),
		note: 'Undo does not drop or pop the stash.',
		cwd: target.folder,
		args: built.argv,
		danger: null,
		writes: target.record?.writes ?? 'allow',
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'stash changes', target.label));
}

async function proposeStashApply(options: { args: Record<string, unknown>; onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitStashApplyArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const preview = await runGit(built.preview, target.folder, options.whenStopped?.());
	const failed = gitPreviewFailure(preview);
	if (failed) return failed;
	const change: GitChange = {
		kind: 'git',
		title: built.title,
		body: refuseLine(target.record, `${presentGitRead(preview, (stdout) => stdout.trim())}\nThis applies the stash and keeps it.`),
		note: 'The stash stays.',
		cwd: target.folder,
		args: built.argv,
		danger: null,
		writes: target.record?.writes ?? 'allow',
		conflicts: true,
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'apply a stash', target.label));
}

async function proposeStashPop(options: { args: Record<string, unknown>; onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitStashPopArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const preview = await runGit(built.preview, target.folder, options.whenStopped?.());
	const failed = gitPreviewFailure(preview);
	if (failed) return failed;
	const change: GitChange = {
		kind: 'git',
		title: built.title,
		body: refuseLine(target.record, `${presentGitRead(preview, (stdout) => stdout.trim())}\nThis applies the stash and drops it when the apply is clean. A conflict keeps the stash. Decaf does not open a merge tool.`),
		note: 'Undo does not put the stash back.',
		cwd: target.folder,
		args: built.argv,
		danger: null,
		writes: target.record?.writes ?? 'allow',
		conflicts: true,
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'pop a stash', target.label));
}

async function proposeStashDrop(options: { args: Record<string, unknown>; onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitStashDropArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const preview = await runGit(built.preview, target.folder, options.whenStopped?.());
	const failed = gitPreviewFailure(preview);
	if (failed) return failed;
	const line = stashListLine(preview.stdout, built.stash);
	if (!line) return 'That stash is missing.';
	const change: GitChange = {
		kind: 'git',
		title: built.title,
		body: refuseLine(target.record, `${line}\nThis discards the stash. Undo does not bring it back.`),
		note: 'Undo does not bring it back.',
		cwd: target.folder,
		args: built.argv,
		danger: 'discard',
		writes: target.record?.writes ?? 'allow',
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'drop a stash', target.label));
}

async function readTagList(options: { args: Record<string, unknown>; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, folder: string, rules: readonly PermissionRule[]): Promise<string> {
	const built = gitTagListArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const result = await runGit(built.argv, folder, options.whenStopped?.());
	return presentGitRead(result, (stdout) => formatGitList(stdout, 40));
}

async function proposeTagCreate(options: { args: Record<string, unknown>; onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, rules: readonly PermissionRule[]): Promise<string> {
	const built = gitTagCreateArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const verify = await runGit(built.verify, target.folder, options.whenStopped?.());
	const hard = gitHardFailure(verify);
	if (hard) return hard;
	if (verify.code === 0) return 'That tag already exists.';
	const preview = await runGit(built.preview, target.folder, options.whenStopped?.());
	const failed = gitPreviewFailure(preview);
	if (failed) return failed;
	const parts = [presentGitRead(preview, (stdout) => stdout.trim())];
	if (built.message) parts.push(built.message);
	parts.push(built.annotated ? 'annotated' : 'lightweight');
	parts.push('Decaf does not sign the tag.');
	const change: GitChange = {
		kind: 'git',
		title: built.title,
		body: refuseLine(target.record, parts.join('\n\n')),
		note: 'Undo does not delete the tag.',
		cwd: target.folder,
		args: built.argv,
		danger: null,
		writes: target.record?.writes ?? 'allow',
		editor: true,
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'create a tag', target.label));
}

function proposeTagDelete(options: { args: Record<string, unknown>; onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; isStopped?: () => boolean }, target: ResolvedFolder, rules: readonly PermissionRule[]): Promise<string> {
	const built = gitTagDeleteArgs(options.args);
	if ('error' in built) return Promise.resolve(built.error);
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return Promise.resolve(refused);
	if (options.isStopped?.()) return Promise.resolve('Stopped.');
	const change: GitChange = {
		kind: 'git',
		title: built.title,
		body: refuseLine(target.record, 'This deletes the local tag. It does not publish the deletion.'),
		note: 'Undo does not restore the tag.',
		cwd: target.folder,
		args: built.argv,
		danger: null,
		writes: target.record?.writes ?? 'allow',
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'delete a tag', target.label));
}

async function proposeMerge(options: { args: Record<string, unknown>; onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitMergeArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const log = await runGit(built.log, target.folder, options.whenStopped?.());
	const logFailed = gitPreviewFailure(log);
	if (logFailed) return logFailed;
	const diff = await runGit(built.diff, target.folder, options.whenStopped?.());
	const diffFailed = gitPreviewFailure(diff);
	if (diffFailed) return diffFailed;
	const parts = [
		presentGitRead(log, (stdout) => formatGitList(stdout, 40)),
		presentGitRead(diff, (stdout) => stdout.trim()),
		'A conflict stops the merge and leaves conflicted files. Decaf does not open a merge tool.',
	];
	if (built.squash) parts.push('Squash does not commit. Call git_commit after Accept.');
	const change: GitChange = {
		kind: 'git',
		title: built.title,
		body: refuseLine(target.record, parts.join('\n\n')),
		note: 'Undo does not undo the merge.',
		cwd: target.folder,
		args: built.argv,
		danger: null,
		writes: target.record?.writes ?? 'allow',
		editor: true,
		conflicts: true,
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'merge', target.label));
}

async function proposeMergeAbort(options: { onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitMergeAbortArgs();
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const missing = await missingRevision(target.folder, built.verify, options.whenStopped?.(), 'No merge is in progress.');
	if (missing) return missing;
	const change: GitChange = {
		kind: 'git',
		title: built.title,
		body: refuseLine(target.record, 'This returns the work tree to the state before the merge.'),
		note: 'Undo does not start the merge again.',
		cwd: target.folder,
		args: built.argv,
		danger: null,
		writes: target.record?.writes ?? 'allow',
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'abort the merge', target.label));
}

async function proposeRebase(options: { args: Record<string, unknown>; onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitRebaseArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const preview = await runGit(built.preview, target.folder, options.whenStopped?.());
	const failed = gitPreviewFailure(preview);
	if (failed) return failed;
	const change: GitChange = {
		kind: 'git',
		title: built.title,
		body: refuseLine(target.record, `${presentGitRead(preview, (stdout) => formatGitList(stdout, 40))}\n\nThis replays those commits. A conflict stops the rebase. Decaf does not open a merge tool or an editor.`),
		note: 'Undo does not abort the rebase. Call git_rebase_abort.',
		cwd: target.folder,
		args: built.argv,
		danger: null,
		writes: target.record?.writes ?? 'allow',
		editor: true,
		conflicts: true,
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'rebase', target.label));
}

async function proposeRebaseContinue(options: { onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitRebaseContinueArgs();
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const state = await rebaseState(target.folder, options.whenStopped?.());
	if (state !== true) return state;
	const conflicts = await openConflicts(target.folder, options.whenStopped?.());
	if (conflicts) return conflicts;
	const editor = await editorMissing(target.folder, options.whenStopped?.());
	if (editor) return editor;
	const change: GitChange = {
		kind: 'git',
		title: built.title,
		body: refuseLine(target.record, 'This continues from the current rebase step. Decaf does not open an editor.'),
		note: 'A conflict stops it again.',
		cwd: target.folder,
		args: built.argv,
		danger: null,
		writes: target.record?.writes ?? 'allow',
		editor: true,
		conflicts: true,
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'continue the rebase', target.label));
}

async function proposeRebaseAbort(options: { onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitRebaseAbortArgs();
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const state = await rebaseState(target.folder, options.whenStopped?.());
	if (state !== true) return state;
	const change: GitChange = {
		kind: 'git',
		title: built.title,
		body: refuseLine(target.record, 'This returns the branch to the commit where the rebase started.'),
		note: 'Undo does not start the rebase again.',
		cwd: target.folder,
		args: built.argv,
		danger: null,
		writes: target.record?.writes ?? 'allow',
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'abort the rebase', target.label));
}

async function proposeRebaseSkip(options: { onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitRebaseSkipArgs();
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const state = await rebaseState(target.folder, options.whenStopped?.());
	if (state !== true) return state;
	const editor = await editorMissing(target.folder, options.whenStopped?.());
	if (editor) return editor;
	const subject = await rebaseHeadSubject(target.folder, options.whenStopped?.());
	if (typeof subject !== 'string') return subject.error;
	const parts = [subject, 'This drops the current commit from the rebase. Undo does not put it back on the branch.'].filter((part) => part.length > 0);
	const change: GitChange = {
		kind: 'git',
		title: built.title,
		body: refuseLine(target.record, parts.join('\n\n')),
		note: 'Undo does not put that commit back.',
		cwd: target.folder,
		args: built.argv,
		danger: 'discard',
		writes: target.record?.writes ?? 'allow',
		editor: true,
		conflicts: true,
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'skip this rebase commit', target.label));
}

async function proposeCherryPick(options: { args: Record<string, unknown>; onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitCherryPickArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const preview = await runGit(built.preview, target.folder, options.whenStopped?.());
	const failed = gitPreviewFailure(preview);
	if (failed) return failed;
	const change: GitChange = {
		kind: 'git',
		title: built.title,
		body: refuseLine(target.record, `${presentGitRead(preview, (stdout) => stdout.trim())}\n\nA conflict stops the cherry-pick. Decaf does not open a merge tool.`),
		note: 'Undo does not remove the new commit.',
		cwd: target.folder,
		args: built.argv,
		danger: null,
		writes: target.record?.writes ?? 'allow',
		editor: true,
		conflicts: true,
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'cherry-pick', target.label));
}

async function proposeCherryPickAbort(options: { onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitCherryPickAbortArgs();
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const missing = await missingRevision(target.folder, built.verify, options.whenStopped?.(), 'No cherry-pick is in progress.');
	if (missing) return missing;
	const change: GitChange = {
		kind: 'git',
		title: built.title,
		body: refuseLine(target.record, 'This returns the work tree to the state before the cherry-pick.'),
		note: 'Undo does not start it again.',
		cwd: target.folder,
		args: built.argv,
		danger: null,
		writes: target.record?.writes ?? 'allow',
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'abort the cherry-pick', target.label));
}

async function proposeRevert(options: { args: Record<string, unknown>; onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitRevertArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const preview = await runGit(built.preview, target.folder, options.whenStopped?.());
	const failed = gitPreviewFailure(preview);
	if (failed) return failed;
	const change: GitChange = {
		kind: 'git',
		title: built.title,
		body: refuseLine(target.record, `${presentGitRead(preview, (stdout) => stdout.trim())}\n\nThis creates a new commit that undoes that commit. It does not remove the old commit.`),
		note: 'Undo does not remove the revert commit.',
		cwd: target.folder,
		args: built.argv,
		danger: null,
		writes: target.record?.writes ?? 'allow',
		editor: true,
		conflicts: true,
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'revert', target.label));
}

async function proposeRevertAbort(options: { onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitRevertAbortArgs();
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const missing = await missingRevision(target.folder, built.verify, options.whenStopped?.(), 'No revert is in progress.');
	if (missing) return missing;
	const change: GitChange = {
		kind: 'git',
		title: built.title,
		body: refuseLine(target.record, 'This returns the work tree to the state before the revert.'),
		note: 'Undo does not start it again.',
		cwd: target.folder,
		args: built.argv,
		danger: null,
		writes: target.record?.writes ?? 'allow',
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'abort the revert', target.label));
}

async function proposeReset(options: { args: Record<string, unknown>; onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitResetArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.canonical, built.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const log = await runGit(built.log, target.folder, options.whenStopped?.());
	const logFailed = gitPreviewFailure(log);
	if (logFailed) return logFailed;
	const parts = ['Commits that leave this branch', presentGitRead(log, (stdout) => formatGitList(stdout, 40))];
	if (built.diff) {
		const diff = await runGit(built.diff, target.folder, options.whenStopped?.());
		const diffFailed = gitPreviewFailure(diff);
		if (diffFailed) return diffFailed;
		parts.push('Uncommitted changes that will be discarded', presentGitRead(diff, (stdout) => stdout.trim()));
	}
	parts.push(built.sentence);
	const change: GitChange = {
		kind: 'git',
		title: built.title,
		body: refuseLine(target.record, parts.join('\n\n')),
		note: 'Undo does not undo the reset.',
		cwd: target.folder,
		args: built.argv,
		danger: 'reset',
		writes: target.record?.writes ?? 'allow',
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'reset', target.label));
}

async function proposeClean(options: { args: Record<string, unknown>; onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate; whenStopped?: () => Promise<void>; isStopped?: () => boolean }, target: ResolvedFolder, repo: WorkTreeProbe | BareProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (repo.bare) return 'That folder is a bare repository.';
	const built = gitCleanArgs(options.args);
	if ('error' in built) return built.error;
	const refused = gitCommandDenied(built.write.canonical, built.write.operands, rules);
	if (refused) return refused;
	if (options.isStopped?.()) return 'Stopped.';
	const preview = await runGit(built.dry, target.folder, options.whenStopped?.(), { LC_ALL: 'C' });
	const failed = gitPreviewFailure(preview);
	if (failed) return failed;
	const parsed = parseCleanDryRun(preview.stdout);
	if ('error' in parsed) return parsed.error;
	const accept = gitCleanWrite(built.directories, built.ignored, parsed.paths);
	const denied = gitCommandDenied(accept.canonical, accept.operands, rules);
	if (denied) return denied;
	const notes = ['This deletes untracked files. Undo does not bring them back.'];
	if (built.ignored) notes.push('This includes ignored files.');
	if (built.directories) notes.push('This includes untracked directories.');
	const change: GitChange = {
		kind: 'git',
		title: 'Delete untracked files',
		body: refuseLine(target.record, [parsed.paths.join('\n'), ...notes].join('\n\n')),
		note: 'Undo does not bring the files back.',
		cwd: target.folder,
		args: accept.argv,
		danger: 'clean',
		writes: target.record?.writes ?? 'allow',
		env: { LC_ALL: 'C' },
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'delete untracked files', target.label));
}

async function rebaseHeadSubject(folder: string, whenStopped: Promise<void> | undefined): Promise<string | { error: string }> {
	const verify = await runGit(['rev-parse', '-q', '--verify', 'REBASE_HEAD'], folder, whenStopped);
	const hard = gitHardFailure(verify);
	if (hard) return { error: hard };
	if (verify.code !== 0) return '';
	const log = await runGit(['log', '-1', '--format=%s', 'REBASE_HEAD'], folder, whenStopped);
	const failed = gitPreviewFailure(log);
	if (failed) return { error: failed };
	return log.stdout.trim();
}

async function rebaseState(folder: string, whenStopped: Promise<void> | undefined): Promise<true | string> {
	for (const name of ['rebase-merge', 'rebase-apply']) {
		const result = await runGit(['rev-parse', '--git-path', name], folder, whenStopped);
		const hard = gitHardFailure(result);
		if (hard) return hard;
		if (result.code !== 0) continue;
		const line = result.stdout.trim().split(/\r?\n/).find((item) => item.length > 0) ?? '';
		if (line && existsSync(path.resolve(folder, line))) return true;
	}
	return 'No rebase is in progress.';
}

async function openConflicts(folder: string, whenStopped: Promise<void> | undefined): Promise<string | null> {
	const unmerged = await runGit(['diff', '--name-only', '--diff-filter=U'], folder, whenStopped);
	const failed = gitPreviewFailure(unmerged);
	if (failed) return failed;
	const names = unmerged.stdout.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0);
	return names.length > 0 ? 'Conflicts are still open.' : null;
}

async function editorMissing(folder: string, whenStopped: Promise<void> | undefined): Promise<string | null> {
	const exec = await runGit(['--exec-path'], folder, whenStopped);
	const hard = gitHardFailure(exec);
	if (hard) return hard;
	const execPath = exec.code === 0 ? exec.stdout.trim().split(/\r?\n/).find((item) => item.length > 0) ?? '' : '';
	return noopGitEditor(execPath, gitPathEntries()) ? null : 'Decaf will not open an editor.';
}

async function missingRevision(folder: string, verify: readonly string[], whenStopped: Promise<void> | undefined, absent: string): Promise<string | null> {
	const result = await runGit(verify, folder, whenStopped);
	const hard = gitHardFailure(result);
	if (hard) return hard;
	return result.code === 0 ? null : absent;
}

function proposeInit(options: { onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate }, target: ResolvedFolder, probe: RepoProbe, rules: readonly PermissionRule[]): Promise<string> {
	if (probe.kind === 'missing-git') return Promise.resolve('Git is not installed. Decaf does not install it.');
	if (probe.kind === 'repo') return Promise.resolve('That folder is already a Git repository.');
	const refused = gitCommandDenied('git init', [], rules);
	if (refused) return Promise.resolve(refused);
	const change: GitChange = {
		kind: 'git',
		title: `Initialize Git in ${target.folder}`,
		body: refuseLine(target.record, `Accept runs git init and creates .git in ${target.folder}.`),
		note: 'Undo does not remove .git.',
		cwd: target.folder,
		args: ['init'],
		danger: null,
		writes: target.record?.writes ?? 'allow',
	};
	return options.proposals.run(() => queueChange(options.onProposal, change, 'initialize Git', target.label));
}

function queueSetup(options: { onProposal: (proposal: GitChange | GitSetup) => number; proposals: ProposalGate }, target: ResolvedFolder, setup: SetupChoice): Promise<string> {
	const record = target.record;
	if (!record) return Promise.resolve('That folder is not a Git repository.');
	const proposal: GitSetup = {
		kind: 'git-setup',
		rootId: record.id,
		folder: target.folder,
		notePath: record.notePath,
		vaultSetting: record.id === 'vault',
		offers: setup.offers,
	};
	return options.proposals.run(() => {
		const behind = options.onProposal(proposal);
		return `${queuedPreviewLead(behind)}${setupText(record, setup)}`;
	});
}

function queueChange(onProposal: (proposal: GitChange) => number, change: GitChange, verb: string, label: string): string {
	const behind = onProposal(change);
	return `${queuedPreviewLead(behind)}A preview is waiting to ${verb} in ${label}. The user accepts or rejects it in the chat. Git has not run.`;
}

interface SetupChoice {
	missingGit: boolean;
	offers: GitSetupOffer[];
}

function setupFor(record: GitRootRecord | null, probe: RepoProbe): SetupChoice | null {
	if (!record || record.versionControl !== 'git' || record.legacy) return null;
	if (probe.kind === 'repo') return null;
	const offers: GitSetupOffer[] = probe.kind === 'missing-git' ? ['none'] : ['init', 'none'];
	if (record.id !== 'vault') offers.push('folder');
	return { missingGit: probe.kind === 'missing-git', offers };
}

export async function gitSetupForRoot(record: GitRootRecord): Promise<{ proposal: GitSetup; text: string } | null> {
	if (!record.folder || record.legacy || record.versionControl !== 'git') return null;
	const probe = await probeRepo(record.folder);
	const setup = setupFor(record, probe);
	if (!setup) return null;
	return {
		proposal: {
			kind: 'git-setup',
			rootId: record.id,
			folder: record.folder,
			notePath: record.notePath,
			vaultSetting: record.id === 'vault',
			offers: setup.offers,
		},
		text: setupText(record, setup),
	};
}

function setupText(record: GitRootRecord, setup: SetupChoice): string {
	const id = record.id === 'vault' ? 'the vault' : record.id;
	if (setup.missingGit) {
		const offers = record.id === 'vault' ? 'set version control to None' : 'set version control to None, or change the folder';
		return `Git is not installed. Decaf does not install it.\nVersion control for ${id} is Git.\nA preview offers to ${offers}.\nNothing has been created.`;
	}
	const offers = record.id === 'vault'
		? 'initialize a repository, or set version control to None'
		: 'initialize a repository, set version control to None, or change the folder';
	return `That folder is not a Git repository. Version control for ${id} is Git.\nA preview offers to ${offers}.\nNothing has been created.`;
}

interface ResolvedFolder {
	folder: string;
	label: string;
	record: GitRootRecord | null;
}

async function resolveGitFolder(app: App, roots: readonly GitRootRecord[], root: string, folderPath: string, rules: readonly PermissionRule[], ask: (prompt: PermissionPrompt) => Promise<PermissionVerdict>): Promise<ResolvedFolder | { error: string }> {
	const vault = roots.find((item) => item.id === 'vault');
	let record: GitRootRecord | null;
	let folder = '';
	if (root) {
		record = roots.find((item) => item.id === root) ?? null;
		if (!record) return { error: `This chat has no root named "${root}".` };
		if (record.problem) return { error: record.problem };
		if (!record.folder) return { error: record.pathProblem ?? `The root "${root}" has no folder on this computer.` };
		folder = record.folder;
	} else if (folderPath) {
		const problem = gitFolderProblem(folderPath);
		if (problem) return { error: problem };
		folder = folderPath;
		record = roots.find((item) => item.folder && sameFolder(item.folder, folder)) ?? null;
	} else {
		record = vault ?? null;
		folder = record?.folder ?? '';
	}
	if (!folder) return { error: 'That folder is missing.' };
	const kind = folderKind(folder);
	if (kind) return { error: kind };
	const allowed = roots.flatMap((item) => item.folder ? [item.folder] : []);
	const decision = decidePath(rules, folder, allowed);
	if (decision === 'deny') return { error: 'Decaf denied that path.' };
	if (decision === 'ask') {
		const answer = await ask({
			kind: 'path',
			subject: folder,
			detail: 'Allow Git to use this folder once. A rule in Decaf settings skips this prompt next time.',
		});
		if (answer === 'stopped') return { error: 'Stopped.' };
		if (answer !== 'allow') return { error: 'Decaf denied that path.' };
	}
	let real: string;
	try {
		real = realpathSync(folder);
	} catch {
		return { error: 'That folder is missing.' };
	}
	const again = decidePath(rules, real, allowed);
	if (again !== 'allow') return { error: 'Decaf denied that path.' };
	folder = real;
	const vaultFolder = vault?.folder ?? vaultBasePath(app);
	const config = configFolderProblem(folder, vaultFolder, app.vault.configDir);
	if (config) return { error: config };
	const label = record?.id === 'vault' ? 'the vault' : record?.id ?? folder;
	return { folder, label, record };
}

function refuseLine(record: GitRootRecord | null, body: string): string {
	if (record?.writes !== 'refuse') return body;
	return `${body}\nThis root refuses Decaf file saves. This Git action is separate and still waits for Accept.`;
}

function sameFolder(left: string, right: string): boolean {
	if (process.platform === 'win32') return left.toLowerCase() === right.toLowerCase();
	return left === right;
}

