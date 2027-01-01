// Git reads and writes for one root folder. This path does not queue a chat Accept.

import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'fs';
import path from 'path';
import {
	formatGitGrep,
	formatGitList,
	gitAddArgs,
	gitApplyArgs,
	gitBisectArgs,
	gitBlameArgs,
	gitBranchCreateArgs,
	gitBranchDeleteArgs,
	gitBranchRenameArgs,
	gitCherryPickAbortArgs,
	gitCherryPickArgs,
	gitCleanArgs,
	gitClientPath,
	gitCommandDenied,
	gitCommitArgs,
	gitCommitVariantArgs,
	gitFetchArgs,
	gitGrepArgs,
	gitIgnoreArgs,
	gitMergeAbortArgs,
	gitMergeArgs,
	gitMvArgs,
	gitRmArgs,
	gitPullArgv,
	gitPushArgv,
	gitRebaseAbortArgs,
	gitRebaseArgs,
	gitRebaseContinueArgs,
	gitRebaseSkipArgs,
	gitRemoteAddArgs,
	gitRemotePruneArgs,
	gitRemoteRemoveArgs,
	gitRemoteRenameArgs,
	gitRemoteSetUrlArgs,
	gitResetArgs,
	gitRestoreArgs,
	gitRestoreHeadArgs,
	gitRevertAbortArgs,
	gitRevertArgs,
	gitStashApplyArgs,
	gitStashDropArgs,
	gitStashPopArgs,
	gitStashPushArgs,
	gitSubmoduleArgs,
	gitSwitchArgs,
	gitSwitchTrackArgs,
	gitTagCheckoutArgs,
	gitTagCreateArgs,
	gitTagDeleteArgs,
	gitTagPushArgs,
	gitUnstageArgs,
	gitUntrackedDiffArgs,
	gitWorktreeArgs,
	listedOrigin,
	redactGitRemoteText,
	upstreamRemote,
} from './git-args';
import { folderKind, gitFolderProblem, probeRepo, type BareProbe, type WorkTreeProbe } from './git-repo';
import { formatGitOutput, gitEditorEnv, gitPathEntries, presentGitRead, runGit, runGitBytes, type GitRunResult } from './git-run';
import {
	GIT_FILES_HISTORY_FORMAT,
	GIT_FILES_IMAGE_LIMIT,
	GIT_FILES_REF_FORMAT,
	gitFilesIsWorkTree,
	gitFilesKind,
	gitFilesMarks,
	gitFilesRevLabel,
	gitFilesText,
	parseGitFilesBlame,
	parseGitFilesHistory,
	parseGitFilesRefs,
	parseGitFilesTreeList,
	type GitFilesBlameLine,
	type GitFilesHistoryCommit,
	type GitFilesMark,
} from './git-files';
import { GIT_BRANCH_FORMAT, gitRemoteLocalName, groupGitBranches, parseGitBranchRefs, type GitBranchGroups } from './git-branches';
import { parseGitRemotes, type GitRemoteRef } from './git-remotes';
import { GIT_TAG_FORMAT, parseGitTags, type GitTagRef } from './git-tags';
import { buildGitLogArgv, emptyGitLogFacts, gitLogPathProblem, gitLogRevProblem, parseGitCherry, parseGitLogOutput, parseGitReflog, parseGitShortlog, type GitCherryEntry, type GitLogFacts, type GitLogQuery, type GitLogRow, type GitReflogEntry, type GitShortlogEntry } from './git-log';
import { capDiffText, formatGitHeaderLines, gitPullRebase, parseDescribeContains, parseDescribeLong, parseGitStatus, parseUnifiedDiff, shortUpstreamName, type GitDiffFile, type GitFileSection, type GitHeaderFacts, type GitHeaderLine, type GitStatusView } from './git-status-view';
import { decidePath, type PermissionRule } from './permissions';

const LOG_MAX = 40;

export interface GitClientCommit {
	id: string;
	line: string;
}

export interface GitClientStash {
	id: string;
	line: string;
}

export interface GitClientSnapshot {
	folder: string;
	bare: boolean;
	linked: boolean;
	status: GitStatusView;
	stashes: GitClientStash[];
	unpulled: GitClientCommit[];
	unpushed: GitClientCommit[];
	branches: string[];
	currentBranch: string | null;
	conflict: 'merge' | 'rebase' | 'cherry-pick' | 'revert' | null;
	conflicts: string[];
	headers: GitHeaderLine[];
}

export interface GitClientDiff {
	text: string;
	files: GitDiffFile[];
}

export type GitClientResult = { ok: true; text: string } | { error: string };

export async function rootFolderIsRepo(folder: string): Promise<boolean> {
	const trimmed = folder.trim();
	if (!trimmed || gitFolderProblem(trimmed) || folderKind(trimmed)) return false;
	const probe = await probeRepo(trimmed);
	return probe.kind === 'repo';
}

export async function loadGitClient(folder: string, rules: readonly PermissionRule[]): Promise<GitClientSnapshot | { error: string }> {
	const ready = await readyRepo(folder, rules);
	if ('error' in ready) return ready;
	if (ready.repo.bare) {
		const branches = await readBranches(folder, rules);
		const status = parseGitStatus('', false, true);
		const headers = await loadGitHeaders(folder, status, rules);
		return {
			folder,
			bare: true,
			linked: false,
			status,
			stashes: [],
			unpulled: [],
			unpushed: [],
			branches: 'error' in branches ? [] : branches,
			currentBranch: headers.branch,
			conflict: null,
			conflicts: [],
			headers: headers.lines,
		};
	}
	const statusRead = await runAllowed(['status', '--porcelain=v1', '-b', '-uall'], 'git status --porcelain=v1 -b -uall', [], folder, rules);
	if ('error' in statusRead) return statusRead;
	if (statusRead.code !== 0) return { error: formatGitOutput(statusRead) };
	const status = parseGitStatus(statusRead.stdout, ready.repo.linked);
	const stashes = await readStashes(folder, rules);
	const branches = await readBranches(folder, rules);
	const unpulled = status.head.upstream
		? await readCommits(folder, ['log', '--oneline', '-n', String(LOG_MAX), 'HEAD..@{upstream}'], rules)
		: [];
	const unpushed = status.head.upstream
		? await readCommits(folder, ['log', '--oneline', '-n', String(LOG_MAX), '@{upstream}..HEAD'], rules)
		: [];
	const conflict = await conflictKind(folder);
	const conflicts = status.conflicts.map((file) => file.path);
	const headers = await loadGitHeaders(folder, status, rules);
	return {
		folder,
		bare: false,
		linked: ready.repo.linked,
		status,
		stashes: 'error' in stashes ? [] : stashes,
		unpulled: Array.isArray(unpulled) ? unpulled : [],
		unpushed: Array.isArray(unpushed) ? unpushed : [],
		branches: 'error' in branches ? [] : branches,
		currentBranch: status.head.branch,
		conflict,
		conflicts,
		headers: headers.lines,
	};
}

export async function readGitClientDiff(folder: string, file: string, section: GitFileSection, rules: readonly PermissionRule[]): Promise<GitClientDiff | { error: string }> {
	const ready = await readyWorkTree(folder, rules);
	if ('error' in ready) return ready;
	const checked = gitClientPath(file);
	if (typeof checked !== 'string') return checked;
	let result: GitRunResult;
	if (section === 'untracked') {
		const built = gitUntrackedDiffArgs(checked);
		if ('error' in built) return built;
		const denied = gitCommandDenied(built.canonical, built.operands, rules);
		if (denied) return { error: denied };
		result = await runGit(built.argv, folder);
		if (result.enoent) return { error: formatGitOutput(result) };
	} else if (section === 'staged') {
		const denied = gitCommandDenied('git diff --cached', [checked], rules);
		if (denied) return { error: denied };
		result = await runGit(['diff', '--cached', '--', checked], folder);
	} else {
		const denied = gitCommandDenied('git diff', [checked], rules);
		if (denied) return { error: denied };
		result = await runGit(['diff', '--', checked], folder);
	}
	if (result.enoent || result.timedOut || result.stopped) return { error: formatGitOutput(result) };
	const text = capDiffText(result.stdout);
	return { text, files: parseUnifiedDiff(text) };
}

export async function readGitClientShow(folder: string, commit: string, rules: readonly PermissionRule[]): Promise<GitClientDiff | { error: string }> {
	const ready = await readyRepo(folder, rules);
	if ('error' in ready) return ready;
	const denied = gitCommandDenied('git show', [commit], rules);
	if (denied) return { error: denied };
	const result = await runGit(['show', '--format=medium', '--stat', '--patch', commit], folder);
	if (result.code !== 0) return { error: formatGitOutput(result) };
	const text = capDiffText(result.stdout);
	return { text, files: parseUnifiedDiff(text) };
}

export interface GitLogLoad {
	facts: GitLogFacts;
	rows: GitLogRow[];
	shortlog: GitShortlogEntry[];
	reflog: GitReflogEntry[];
	cherry: GitCherryEntry[];
	note: string;
}

export interface GitLogDetail {
	text: string;
	files: GitDiffFile[];
	branches: string[];
}

export async function loadGitLog(folder: string, query: GitLogQuery, rules: readonly PermissionRule[]): Promise<GitLogLoad | { error: string }> {
	const ready = await readyRepo(folder, rules);
	if ('error' in ready) return ready;
	const facts = await loadGitLogFacts(folder, query, rules);
	if ('error' in facts) return facts;
	const built = buildGitLogArgv(query, facts);
	if ('error' in built) return built;
	const result = await runAllowed(built.argv, built.canonical, built.operands, folder, rules);
	if ('error' in result) return result;
	if (result.code !== 0) {
		const text = formatGitOutput(result);
		if (/does not have any commits|bad revision|unknown revision/i.test(text)) {
			return { facts, rows: [], shortlog: [], reflog: [], cherry: [], note: 'No commits yet.' };
		}
		return { error: text };
	}
	const stdout = result.cut ? `${result.stdout}\nThe output was cut.` : result.stdout;
	if (built.command === 'shortlog') return { facts, rows: [], shortlog: parseGitShortlog(stdout), reflog: [], cherry: [], note: '' };
	if (built.command === 'reflog') return { facts, rows: [], shortlog: [], reflog: parseGitReflog(stdout), cherry: [], note: '' };
	if (built.command === 'cherry') return { facts, rows: [], shortlog: [], reflog: [], cherry: parseGitCherry(stdout), note: '' };
	return {
		facts,
		rows: parseGitLogOutput(stdout, facts.head, facts.branch),
		shortlog: [],
		reflog: [],
		cherry: [],
		note: facts.mergedRange && query.kind === 'merged' ? `Merged range ${facts.mergedRange}` : '',
	};
}

export async function findGitLogHits(folder: string, query: GitLogQuery, facts: GitLogFacts, rules: readonly PermissionRule[]): Promise<Set<string> | { error: string }> {
	const needle = query.find.trim();
	if (!needle) return new Set();
	if (query.findKind === 'paths') {
		const problem = gitLogPathProblem(needle);
		if (problem) return { error: problem };
		const argv = ['log', '--format=%H', '--', needle];
		if (query.limit > 0) argv.splice(1, 0, '-n', String(query.limit));
		const result = await runAllowed(argv, 'git log', [needle], folder, rules);
		if ('error' in result) return result;
		if (result.code !== 0) return { error: formatGitOutput(result) };
		return new Set(result.stdout.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0));
	}
	if (query.findKind === 'changes') {
		const argv = ['log', '--format=%H', '-G', needle];
		if (query.limit > 0) argv.splice(1, 0, '-n', String(query.limit));
		const result = await runAllowed(argv, 'git log', [], folder, rules);
		if ('error' in result) return result;
		if (result.code !== 0) return { error: formatGitOutput(result) };
		return new Set(result.stdout.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0));
	}
	void facts;
	return new Set();
}

export async function readGitLogDetail(folder: string, commit: string, query: GitLogQuery, rules: readonly PermissionRule[]): Promise<GitLogDetail | { error: string }> {
	const ready = await readyRepo(folder, rules);
	if ('error' in ready) return ready;
	const problem = gitLogRevProblem(commit);
	if (problem) return { error: problem };
	const denied = gitCommandDenied('git show', [commit], rules);
	if (denied) return { error: denied };
	const argv = ['show', '--format=fuller', `--unified=${Math.max(0, query.context)}`, '--stat', '--patch'];
	if (query.ignoreSpace) argv.push('--ignore-space-change');
	argv.push(commit);
	const result = await runGit(argv, folder);
	if (result.code !== 0) return { error: formatGitOutput(result) };
	const text = capDiffText(result.stdout);
	const branches = await readGitText(folder, ['branch', '-a', '--contains', commit, '--format=%(refname:short)'], 'git branch -a --contains', rules);
	return {
		text,
		files: parseUnifiedDiff(text),
		branches: branches ? branches.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0) : [],
	};
}

export async function readGitLogRangeDiff(folder: string, from: string, to: string, query: GitLogQuery, rules: readonly PermissionRule[]): Promise<GitLogDetail | { error: string }> {
	const ready = await readyRepo(folder, rules);
	if ('error' in ready) return ready;
	const fromProblem = gitLogRevProblem(from);
	if (fromProblem) return { error: fromProblem };
	const toProblem = gitLogRevProblem(to);
	if (toProblem) return { error: toProblem };
	const denied = gitCommandDenied('git diff', [from, to], rules);
	if (denied) return { error: denied };
	const argv = ['diff', `--unified=${Math.max(0, query.context)}`, '--stat', '--patch'];
	if (query.ignoreSpace) argv.push('--ignore-space-change');
	argv.push(from, to);
	const result = await runGit(argv, folder);
	if (result.code !== 0) return { error: formatGitOutput(result) };
	const text = capDiffText(result.stdout);
	return { text, files: parseUnifiedDiff(text), branches: [] };
}

export async function readGitClientBlame(folder: string, file: string, rules: readonly PermissionRule[]): Promise<string> {
	const built = gitBlameArgs({ file });
	if ('error' in built) return built.error;
	const ran = await runRead(built.argv, built.canonical, built.operands, folder, rules, (stdout) => capDiffText(stdout));
	return ran;
}

export async function stageGitPaths(folder: string, paths: readonly string[], rules: readonly PermissionRule[]): Promise<GitClientResult> {
	const built = gitAddArgs(paths.length === 0 ? { all: true } : { paths: [...paths] });
	if ('error' in built) return built;
	return runWrite(built.argv, built.canonical, built.operands, folder, rules);
}

export async function unstageGitPaths(folder: string, paths: readonly string[], rules: readonly PermissionRule[]): Promise<GitClientResult> {
	const built = gitUnstageArgs(paths.length === 0 ? { all: true } : { paths: [...paths] });
	if ('error' in built) return built;
	return runWrite(built.argv, built.canonical, built.operands, folder, rules);
}

export async function discardGitPaths(folder: string, paths: readonly string[], section: GitFileSection, rules: readonly PermissionRule[]): Promise<GitClientResult> {
	if (section === 'untracked') {
		const built = gitCleanArgs({ paths: [...paths] });
		if ('error' in built) return built;
		return runWrite(built.write.argv, built.write.canonical, built.write.operands, folder, rules);
	}
	if (section === 'staged') {
		const built = gitRestoreHeadArgs(paths);
		if ('error' in built) return built;
		return runWrite(built.argv, built.canonical, built.operands, folder, rules);
	}
	const built = gitRestoreArgs({ paths: [...paths] });
	if ('error' in built) return built;
	return runWrite(built.argv, built.canonical, built.operands, folder, rules);
}

export async function ignoreGitPath(folder: string, file: string, rules: readonly PermissionRule[]): Promise<GitClientResult> {
	const built = gitIgnoreArgs(file);
	if ('error' in built) return built;
	const denied = gitCommandDenied(built.canonical, built.operands, rules);
	if (denied) return { error: denied };
	const target = path.join(folder, '.gitignore');
	if (decidePath(rules, target, [folder]) === 'deny') return { error: 'Decaf denied that path.' };
	const current = existsSync(target) ? readFileSync(target, 'utf8') : '';
	const line = file.replace(/\\/g, '/');
	const lines = current.split(/\r?\n/);
	if (!lines.includes(line)) {
		const next = current && !current.endsWith('\n') ? `${current}\n${line}\n` : `${current}${line}\n`;
		writeFileSync(target, next);
	}
	return { ok: true, text: `Ignored ${line}.` };
}

export async function applyGitHunk(folder: string, patch: string, action: 'stage' | 'unstage' | 'discard', section: GitFileSection, rules: readonly PermissionRule[]): Promise<GitClientResult> {
	if (action === 'stage') {
		const built = gitApplyArgs(true, false);
		return runWrite(built.argv, built.canonical, built.operands, folder, rules, undefined, patch);
	}
	if (action === 'unstage') {
		const built = gitApplyArgs(true, true);
		return runWrite(built.argv, built.canonical, built.operands, folder, rules, undefined, patch);
	}
	if (section === 'staged') {
		const cached = gitApplyArgs(true, true);
		const first = await runWrite(cached.argv, cached.canonical, cached.operands, folder, rules, undefined, patch);
		if ('error' in first) return first;
	}
	const built = gitApplyArgs(false, true);
	return runWrite(built.argv, built.canonical, built.operands, folder, rules, undefined, patch);
}

export async function commitGitClient(folder: string, message: string, amend: boolean, rules: readonly PermissionRule[]): Promise<GitClientResult> {
	const built = gitCommitArgs({ message, amend });
	if ('error' in built) return built;
	return runWrite(built.argv, built.canonical, built.operands, folder, rules);
}

export async function commitGitVariant(folder: string, kind: 'reword' | 'extend' | 'fixup' | 'squash', message: string, commit: string, rules: readonly PermissionRule[]): Promise<GitClientResult> {
	const built = gitCommitVariantArgs(kind, message, commit);
	if ('error' in built) return built;
	return runWrite(built.argv, built.canonical, built.operands, folder, rules);
}

export async function switchGitBranch(folder: string, branch: string, rules: readonly PermissionRule[]): Promise<GitClientResult> {
	const built = gitSwitchArgs({ branch });
	if ('error' in built) return built;
	return runWrite(built.argv, built.canonical, built.operands, folder, rules);
}

export async function createGitBranch(folder: string, name: string, rules: readonly PermissionRule[], start = ''): Promise<GitClientResult> {
	const built = gitBranchCreateArgs(start ? { name, start } : { name });
	if ('error' in built) return built;
	return runWrite(built.argv, built.canonical, built.operands, folder, rules);
}

export async function deleteGitBranch(folder: string, name: string, force: boolean, rules: readonly PermissionRule[]): Promise<GitClientResult> {
	const built = gitBranchDeleteArgs({ name, force });
	if ('error' in built) return built;
	return runWrite(built.argv, built.canonical, built.operands, folder, rules);
}

export async function renameGitBranch(folder: string, from: string, to: string, rules: readonly PermissionRule[]): Promise<GitClientResult> {
	const built = gitBranchRenameArgs({ from, to });
	if ('error' in built) return built;
	return runWrite(built.argv, built.canonical, built.operands, folder, rules);
}

export async function switchGitRemoteBranch(folder: string, remoteBranch: string, rules: readonly PermissionRule[]): Promise<GitClientResult> {
	const local = gitRemoteLocalName(remoteBranch);
	if (!local) return { error: 'Pass a remote branch.' };
	const branches = await readBranches(folder, rules);
	if ('error' in branches) return branches;
	if (branches.includes(local)) return switchGitBranch(folder, local, rules);
	const built = gitSwitchTrackArgs({ branch: remoteBranch });
	if ('error' in built) return built;
	return runWrite(built.argv, built.canonical, built.operands, folder, rules);
}

export async function loadGitBranches(folder: string, rules: readonly PermissionRule[]): Promise<GitBranchGroups | { error: string }> {
	const ready = await readyRepo(folder, rules);
	if ('error' in ready) return ready;
	const result = await runAllowed(['for-each-ref', `--format=${GIT_BRANCH_FORMAT}`, 'refs/heads', 'refs/remotes'], 'git for-each-ref', [], folder, rules);
	if ('error' in result) return result;
	if (result.code !== 0) return { error: formatGitOutput(result) };
	return groupGitBranches(parseGitBranchRefs(result.stdout));
}

export async function fetchGitClient(folder: string, rules: readonly PermissionRule[]): Promise<GitClientResult> {
	const built = gitFetchArgs({});
	if ('error' in built) return built;
	return runWrite(built.argv, built.canonical, built.operands, folder, rules);
}

export async function loadGitRemotes(folder: string, rules: readonly PermissionRule[]): Promise<GitRemoteRef[] | { error: string }> {
	const ready = await readyRepo(folder, rules);
	if ('error' in ready) return ready;
	const result = await runAllowed(['remote', '-v'], 'git remote -v', [], folder, rules);
	if ('error' in result) return result;
	if (result.code !== 0) return { error: formatGitOutput(result) };
	return parseGitRemotes(result.stdout);
}

export async function addGitRemote(folder: string, name: string, url: string, rules: readonly PermissionRule[]): Promise<GitClientResult> {
	const built = gitRemoteAddArgs({ name, url });
	if ('error' in built) return built;
	return runWrite(built.argv, built.canonical, built.operands, folder, rules);
}

export async function fetchGitRemote(folder: string, name: string, rules: readonly PermissionRule[]): Promise<GitClientResult> {
	const built = gitFetchArgs({ remote: name });
	if ('error' in built) return built;
	return runWrite(built.argv, built.canonical, built.operands, folder, rules);
}

export async function renameGitRemote(folder: string, from: string, to: string, rules: readonly PermissionRule[]): Promise<GitClientResult> {
	const built = gitRemoteRenameArgs({ from, to });
	if ('error' in built) return built;
	return runWrite(built.argv, built.canonical, built.operands, folder, rules);
}

export async function removeGitRemote(folder: string, name: string, rules: readonly PermissionRule[]): Promise<GitClientResult> {
	const built = gitRemoteRemoveArgs({ name });
	if ('error' in built) return built;
	return runWrite(built.argv, built.canonical, built.operands, folder, rules);
}

export async function pruneGitRemote(folder: string, name: string, rules: readonly PermissionRule[]): Promise<GitClientResult> {
	const built = gitRemotePruneArgs({ name });
	if ('error' in built) return built;
	return runWrite(built.argv, built.canonical, built.operands, folder, rules);
}

export async function setGitRemoteUrl(folder: string, name: string, url: string, push: boolean, rules: readonly PermissionRule[]): Promise<GitClientResult> {
	const built = gitRemoteSetUrlArgs({ name, url, push });
	if ('error' in built) return built;
	return runWrite(built.argv, built.canonical, built.operands, folder, rules);
}

export interface GitFilesLoad {
	workTree: boolean;
	rev: string;
	label: string;
	paths: string[];
	marks: Record<string, GitFilesMark[]>;
	sizes: Record<string, number>;
	refs: string[];
}

export interface GitFilesContent {
	kind: 'text' | 'image' | 'binary';
	text: string;
	mime: string;
	base64: string;
	cut: boolean;
}

export async function loadGitFiles(folder: string, rev: string, showIgnored: boolean, rules: readonly PermissionRule[]): Promise<GitFilesLoad | { error: string }> {
	const ready = await readyWorkTree(folder, rules);
	if ('error' in ready) return ready;
	const resolved = await resolveGitFilesRev(folder, rev, rules);
	if ('error' in resolved) return resolved;
	const refs = await listGitFilesRefs(folder, rules);
	if ('error' in refs) return refs;
	if (resolved.workTree) {
		const tracked = await listGitFiles(folder, ['ls-files'], 'git ls-files', rules);
		if ('error' in tracked) return tracked;
		const untracked = await listGitFiles(folder, ['ls-files', '-o', '--exclude-standard'], 'git ls-files -o --exclude-standard', rules);
		if ('error' in untracked) return untracked;
		const ignored = showIgnored
			? await listGitFiles(folder, ['ls-files', '-o', '-i', '--exclude-standard'], 'git ls-files -o -i --exclude-standard', rules)
			: [];
		if ('error' in ignored) return ignored;
		const statusRead = await runAllowed(['status', '--porcelain=v1', '-uall'], 'git status --porcelain=v1 -uall', [], folder, rules);
		if ('error' in statusRead) return statusRead;
		if (statusRead.code !== 0) return { error: formatGitOutput(statusRead) };
		const status = parseGitStatus(statusRead.stdout, ready.repo.linked);
		const paths = uniquePaths([...tracked, ...untracked, ...(showIgnored ? ignored : [])]);
		return {
			workTree: true,
			rev: '',
			label: gitFilesRevLabel(''),
			paths,
			marks: gitFilesMarks(paths, status, ignored),
			sizes: workTreeFileSizes(folder, paths, rules),
			refs,
		};
	}
	const listed = await runAllowed(['ls-tree', '-r', '-l', resolved.rev], 'git ls-tree', [], folder, rules);
	if ('error' in listed) return listed;
	if (listed.code !== 0) return { error: formatGitOutput(listed) };
	const tree = parseGitFilesTreeList(listed.stdout);
	return {
		workTree: false,
		rev: resolved.rev,
		label: resolved.label,
		paths: tree.paths,
		marks: {},
		sizes: tree.sizes,
		refs,
	};
}

export async function readGitFilesContent(folder: string, rev: string, file: string, rules: readonly PermissionRule[]): Promise<GitFilesContent | { error: string }> {
	const bytes = await readGitFilesBytes(folder, rev, file, rules);
	if ('error' in bytes) return bytes;
	const kind = gitFilesKind(file, bytes);
	if (kind === 'image') {
		if (bytes.length > GIT_FILES_IMAGE_LIMIT) return { error: 'That image is over 10 MB.' };
		if (bytes.length <= 0) return { error: 'That image is empty.' };
		return { kind, text: '', mime: imageMimeFor(file), base64: Buffer.from(bytes).toString('base64'), cut: false };
	}
	if (kind === 'binary') return { kind, text: 'This file is binary.', mime: '', base64: '', cut: false };
	const cut = gitFilesText(bytes);
	return { kind, text: cut.text, mime: '', base64: '', cut: cut.cut };
}

export async function readGitFilesBlame(folder: string, rev: string, file: string, rules: readonly PermissionRule[]): Promise<GitFilesBlameLine[] | { error: string }> {
	const checked = gitClientPath(file);
	if (typeof checked !== 'string') return checked;
	const ready = await readyWorkTree(folder, rules);
	if ('error' in ready) return ready;
	const argv = ['blame', '--line-porcelain'];
	const operands = [checked];
	if (!gitFilesIsWorkTree(rev)) {
		const resolved = await resolveGitFilesRev(folder, rev, rules);
		if ('error' in resolved) return resolved;
		argv.push(resolved.rev);
		operands.unshift(resolved.rev);
	}
	argv.push('--', checked);
	const result = await runAllowed(argv, 'git blame --line-porcelain', operands, folder, rules);
	if ('error' in result) return result;
	if (result.code !== 0) return { error: formatGitOutput(result) };
	return parseGitFilesBlame(result.stdout);
}

export async function readGitFilesDiff(folder: string, current: string, other: string, file: string, rules: readonly PermissionRule[]): Promise<{ text: string } | { error: string }> {
	const checked = gitClientPath(file);
	if (typeof checked !== 'string') return checked;
	const ready = await readyWorkTree(folder, rules);
	if ('error' in ready) return ready;
	const left = await resolveGitFilesRev(folder, current, rules);
	if ('error' in left) return left;
	const right = await resolveGitFilesRev(folder, other, rules);
	if ('error' in right) return right;
	if (left.workTree && right.workTree) return { text: 'The two sides are the same.' };
	let argv: string[];
	let operands: string[];
	if (left.workTree) {
		argv = ['diff', right.rev, '--', checked];
		operands = [right.rev, checked];
	} else if (right.workTree) {
		argv = ['diff', left.rev, '--', checked];
		operands = [left.rev, checked];
	} else {
		argv = ['diff', right.rev, left.rev, '--', checked];
		operands = [right.rev, left.rev, checked];
	}
	const result = await runAllowed(argv, 'git diff', operands, folder, rules);
	if ('error' in result) return result;
	if (result.code !== 0 && result.code !== 1) return { error: formatGitOutput(result) };
	const text = capDiffText(result.stdout);
	return { text: text || 'No changes.' };
}

export async function readGitFilesHistory(folder: string, rev: string, file: string, rules: readonly PermissionRule[]): Promise<GitFilesHistoryCommit[] | { error: string }> {
	const checked = gitClientPath(file);
	if (typeof checked !== 'string') return checked;
	const ready = await readyWorkTree(folder, rules);
	if ('error' in ready) return ready;
	const argv = ['log', '--follow', '--name-status', `--format=${GIT_FILES_HISTORY_FORMAT}`];
	const operands = [checked];
	if (!gitFilesIsWorkTree(rev)) {
		const resolved = await resolveGitFilesRev(folder, rev, rules);
		if ('error' in resolved) return resolved;
		argv.push(resolved.rev);
		operands.unshift(resolved.rev);
	}
	argv.push('--', checked);
	const result = await runAllowed(argv, 'git log --follow', operands, folder, rules);
	if ('error' in result) return result;
	if (result.code !== 0) return { error: formatGitOutput(result) };
	return parseGitFilesHistory(result.stdout, checked);
}

export async function renameGitFile(folder: string, from: string, to: string, rules: readonly PermissionRule[]): Promise<GitClientResult> {
	const ready = await readyWorkTree(folder, rules);
	if ('error' in ready) return ready;
	const source = gitClientPath(from);
	if (typeof source !== 'string') return source;
	const dest = gitClientPath(to);
	if (typeof dest !== 'string') return dest;
	const destPath = path.join(folder, dest);
	if (existsSync(destPath)) return { error: 'That path already exists.' };
	if (await gitFilesTracked(folder, source, rules)) {
		const built = gitMvArgs(source, dest);
		if ('error' in built) return built;
		const parent = path.dirname(destPath);
		if (!existsSync(parent)) mkdirSync(parent, { recursive: true });
		return runWrite(built.argv, built.canonical, built.operands, folder, rules);
	}
	const sourcePath = path.join(folder, source);
	if (!existsSync(sourcePath)) return { error: 'That file is missing.' };
	if (decidePath(rules, sourcePath, [folder]) === 'deny' || decidePath(rules, destPath, [folder]) === 'deny') return { error: 'Decaf denied that path.' };
	try {
		mkdirSync(path.dirname(destPath), { recursive: true });
		renameSync(sourcePath, destPath);
		return { ok: true, text: '' };
	} catch (error) {
		return { error: error instanceof Error ? error.message : 'The file could not be renamed.' };
	}
}

export async function deleteGitFile(folder: string, file: string, rules: readonly PermissionRule[]): Promise<GitClientResult> {
	const ready = await readyWorkTree(folder, rules);
	if ('error' in ready) return ready;
	const checked = gitClientPath(file);
	if (typeof checked !== 'string') return checked;
	if (await gitFilesTracked(folder, checked, rules)) {
		const built = gitRmArgs(checked);
		if ('error' in built) return built;
		return runWrite(built.argv, built.canonical, built.operands, folder, rules);
	}
	const target = path.join(folder, checked);
	if (!existsSync(target)) return { error: 'That file is missing.' };
	if (decidePath(rules, target, [folder]) === 'deny') return { error: 'Decaf denied that path.' };
	try {
		unlinkSync(target);
		return { ok: true, text: '' };
	} catch (error) {
		return { error: error instanceof Error ? error.message : 'The file could not be deleted.' };
	}
}

export async function discardGitFile(folder: string, file: string, ignored: boolean, rules: readonly PermissionRule[]): Promise<GitClientResult> {
	const checked = gitClientPath(file);
	if (typeof checked !== 'string') return checked;
	if (ignored || !await gitFilesTracked(folder, checked, rules)) {
		const built = gitCleanArgs({ paths: [checked], ignored });
		if ('error' in built) return built;
		return runWrite(built.write.argv, built.write.canonical, built.write.operands, folder, rules);
	}
	return discardGitPaths(folder, [checked], 'staged', rules);
}

export async function loadGitTags(folder: string, rules: readonly PermissionRule[]): Promise<GitTagRef[] | { error: string }> {
	const ready = await readyRepo(folder, rules);
	if ('error' in ready) return ready;
	const result = await runAllowed(['for-each-ref', `--format=${GIT_TAG_FORMAT}`, 'refs/tags'], 'git for-each-ref', [], folder, rules);
	if ('error' in result) return result;
	if (result.code !== 0) return { error: formatGitOutput(result) };
	return parseGitTags(result.stdout);
}

export async function createGitTag(folder: string, name: string, commit: string, message: string, rules: readonly PermissionRule[]): Promise<GitClientResult> {
	const built = gitTagCreateArgs({ name, commit, message });
	if ('error' in built) return built;
	return runWrite(built.argv, built.canonical, built.operands, folder, rules);
}

export async function deleteGitTag(folder: string, name: string, rules: readonly PermissionRule[]): Promise<GitClientResult> {
	const built = gitTagDeleteArgs({ name });
	if ('error' in built) return built;
	return runWrite(built.argv, built.canonical, built.operands, folder, rules);
}

export async function checkoutGitTag(folder: string, name: string, rules: readonly PermissionRule[]): Promise<GitClientResult> {
	const ready = await readyWorkTree(folder, rules);
	if ('error' in ready) return ready;
	const built = gitTagCheckoutArgs({ name });
	if ('error' in built) return built;
	return runWrite(built.argv, built.canonical, built.operands, folder, rules);
}

export async function pushGitTag(folder: string, name: string, remote: string, rules: readonly PermissionRule[]): Promise<GitClientResult> {
	const built = gitTagPushArgs({ name, remote });
	if ('error' in built) return built;
	return runWrite(built.argv, built.canonical, built.operands, folder, rules);
}

export async function usualGitRemote(folder: string, rules: readonly PermissionRule[]): Promise<{ remote: string } | { error: string }> {
	const remote = await resolveRemote(folder, rules);
	if ('error' in remote) return remote;
	return { remote: remote.remote };
}

export async function pullGitClient(folder: string, rules: readonly PermissionRule[]): Promise<GitClientResult> {
	const remote = await resolveRemote(folder, rules);
	if ('error' in remote) return remote;
	const built = gitPullArgv(remote.remote, remote.branch, false, true);
	return runWrite(built.argv, built.canonical, built.operands, folder, rules);
}

export async function pushGitClient(folder: string, force: boolean, rules: readonly PermissionRule[]): Promise<GitClientResult> {
	const remote = await resolveRemote(folder, rules);
	if ('error' in remote) return remote;
	const branch = remote.branch ?? (await currentBranch(folder));
	if (!branch) return { error: 'Pass a branch.' };
	const built = gitPushArgv(remote.remote, branch, force);
	return runWrite(built.argv, built.canonical, built.operands, folder, rules);
}

export async function runGitClientRead(folder: string, kind: 'grep' | 'reflog' | 'files' | 'tags' | 'remotes' | 'submodules' | 'worktrees' | 'bisect', query: string, rules: readonly PermissionRule[]): Promise<string> {
	if (kind === 'reflog') return runRead(['reflog', '-n', String(LOG_MAX)], 'git reflog -n 40', [], folder, rules, (stdout) => formatGitList(stdout, LOG_MAX));
	if (kind === 'files') return runRead(['ls-files'], 'git ls-files', [], folder, rules, (stdout) => formatGitList(stdout, LOG_MAX));
	if (kind === 'tags') return runRead(['tag', '--list'], 'git tag --list', [], folder, rules, (stdout) => formatGitList(stdout, LOG_MAX));
	if (kind === 'remotes') return runRead(['remote', '-v'], 'git remote -v', [], folder, rules, (stdout) => redactGitRemoteText(stdout.trim()));
	if (kind === 'grep') {
		const built = gitGrepArgs({ query });
		if ('error' in built) return built.error;
		const first = await runAllowed(built.argv, built.canonical, built.operands, folder, rules);
		if ('error' in first) return first.error;
		if (first.code !== 0 && first.stdout.trim() === '') {
			const retry = await runAllowed(built.retryArgv, built.retryCanonical, built.operands, folder, rules);
			if ('error' in retry) return retry.error;
			return presentGitRead(retry, (stdout) => formatGitGrep(stdout, built.max) || '(no output)');
		}
		return presentGitRead(first, (stdout) => formatGitGrep(stdout, built.max) || '(no output)');
	}
	if (kind === 'submodules') {
		const built = gitSubmoduleArgs('status', '');
		if ('error' in built) return built.error;
		return runRead(built.argv, built.canonical, built.operands, folder, rules, (stdout) => stdout.trim());
	}
	if (kind === 'worktrees') {
		const built = gitWorktreeArgs('list', '', '');
		if ('error' in built) return built.error;
		return runRead(built.argv, built.canonical, built.operands, folder, rules, (stdout) => stdout.trim());
	}
	const built = gitBisectArgs('log', '');
	if ('error' in built) return built.error;
	return runRead(built.argv, built.canonical, built.operands, folder, rules, (stdout) => stdout.trim());
}

export async function runGitClientMore(folder: string, action: string, fields: Record<string, string>, checks: Record<string, boolean>, rules: readonly PermissionRule[]): Promise<GitClientResult> {
	if (action === 'stash') {
		const built = gitStashPushArgs({ message: fields.message ?? '', include_untracked: checks.untracked === true });
		if ('error' in built) return built;
		return runWrite(built.argv, built.canonical, built.operands, folder, rules);
	}
	if (action === 'stash-apply') {
		const built = gitStashApplyArgs({ stash: fields.stash || 'stash@{0}' });
		if ('error' in built) return built;
		return runWrite(built.argv, built.canonical, built.operands, folder, rules);
	}
	if (action === 'stash-pop') {
		const built = gitStashPopArgs({ stash: fields.stash || 'stash@{0}' });
		if ('error' in built) return built;
		return runWrite(built.argv, built.canonical, built.operands, folder, rules);
	}
	if (action === 'stash-drop') {
		const built = gitStashDropArgs({ stash: fields.stash || 'stash@{0}' });
		if ('error' in built) return built;
		return runWrite(built.argv, built.canonical, built.operands, folder, rules);
	}
	if (action === 'tag-create') {
		const built = gitTagCreateArgs({ name: fields.name ?? '', commit: fields.commit ?? '', message: fields.message ?? '' });
		if ('error' in built) return built;
		return runWrite(built.argv, built.canonical, built.operands, folder, rules);
	}
	if (action === 'tag-delete') {
		const built = gitTagDeleteArgs({ name: fields.name ?? '' });
		if ('error' in built) return built;
		return runWrite(built.argv, built.canonical, built.operands, folder, rules);
	}
	if (action === 'remote-add') {
		const built = gitRemoteAddArgs({ name: fields.name ?? '', url: fields.url ?? '' });
		if ('error' in built) return built;
		return runWrite(built.argv, built.canonical, built.operands, folder, rules);
	}
	if (action === 'remote-remove') {
		const built = gitRemoteRemoveArgs({ name: fields.name ?? '' });
		if ('error' in built) return built;
		return runWrite(built.argv, built.canonical, built.operands, folder, rules);
	}
	if (action === 'merge') {
		const built = gitMergeArgs({ branch: fields.branch ?? '', ff_only: checks.ffOnly === true, squash: checks.squash === true });
		if ('error' in built) return built;
		return runWrite(built.argv, built.canonical, built.operands, folder, rules);
	}
	if (action === 'merge-abort') {
		const built = gitMergeAbortArgs();
		return runWrite(built.argv, built.canonical, built.operands, folder, rules);
	}
	if (action === 'rebase') {
		const built = gitRebaseArgs({ upstream: fields.upstream ?? '', branch: fields.branch ?? '', onto: fields.onto ?? '' });
		if ('error' in built) return built;
		return runWrite(built.argv, built.canonical, built.operands, folder, rules, await editorEnv(folder));
	}
	if (action === 'rebase-continue') {
		const built = gitRebaseContinueArgs();
		return runWrite(built.argv, built.canonical, built.operands, folder, rules, await editorEnv(folder));
	}
	if (action === 'rebase-abort') {
		const built = gitRebaseAbortArgs();
		return runWrite(built.argv, built.canonical, built.operands, folder, rules);
	}
	if (action === 'rebase-skip') {
		const built = gitRebaseSkipArgs();
		return runWrite(built.argv, built.canonical, built.operands, folder, rules, await editorEnv(folder));
	}
	if (action === 'cherry-pick') {
		const built = gitCherryPickArgs({ commit: fields.commit ?? '' });
		if ('error' in built) return built;
		return runWrite(built.argv, built.canonical, built.operands, folder, rules);
	}
	if (action === 'cherry-pick-abort') {
		const built = gitCherryPickAbortArgs();
		return runWrite(built.argv, built.canonical, built.operands, folder, rules);
	}
	if (action === 'revert') {
		const built = gitRevertArgs({ commit: fields.commit ?? '' });
		if ('error' in built) return built;
		return runWrite(built.argv, built.canonical, built.operands, folder, rules);
	}
	if (action === 'revert-abort') {
		const built = gitRevertAbortArgs();
		return runWrite(built.argv, built.canonical, built.operands, folder, rules);
	}
	if (action === 'reset') {
		const built = gitResetArgs({ to: fields.to ?? '', mode: fields.mode || 'mixed' });
		if ('error' in built) return built;
		return runWrite(built.argv, built.canonical, built.operands, folder, rules);
	}
	if (action === 'clean') {
		const built = gitCleanArgs({ directories: checks.directories === true, ignored: checks.ignored === true });
		if ('error' in built) return built;
		const dry = await runAllowed(built.dry, 'git clean -n', [], folder, rules);
		if ('error' in dry) return dry;
		if (dry.code !== 0) return { error: formatGitOutput(dry) };
		return { ok: true, text: dry.stdout };
	}
	if (action === 'clean-run') {
		const built = gitCleanArgs({ directories: checks.directories === true, ignored: checks.ignored === true });
		if ('error' in built) return built;
		return runWrite(built.write.argv, built.write.canonical, built.write.operands, folder, rules);
	}
	if (action === 'ignore') return ignoreGitPath(folder, fields.path ?? '', rules);
	if (action === 'bisect-start' || action === 'bisect-good' || action === 'bisect-bad' || action === 'bisect-skip' || action === 'bisect-reset') {
		const kind = action.slice('bisect-'.length) as 'start' | 'good' | 'bad' | 'skip' | 'reset';
		const built = gitBisectArgs(kind, fields.rev ?? '');
		if ('error' in built) return built;
		return runWrite(built.argv, built.canonical, built.operands, folder, rules);
	}
	if (action === 'submodule-init' || action === 'submodule-update' || action === 'submodule-sync') {
		const kind = action.slice('submodule-'.length) as 'init' | 'update' | 'sync';
		const built = gitSubmoduleArgs(kind, fields.path ?? '');
		if ('error' in built) return built;
		return runWrite(built.argv, built.canonical, built.operands, folder, rules);
	}
	if (action === 'worktree-add') {
		const built = gitWorktreeArgs('add', fields.folder ?? '', fields.branch ?? '');
		if ('error' in built) return built;
		return runWrite(built.argv, built.canonical, built.operands, folder, rules);
	}
	if (action === 'worktree-remove') {
		const built = gitWorktreeArgs('remove', fields.folder ?? '', '');
		if ('error' in built) return built;
		return runWrite(built.argv, built.canonical, built.operands, folder, rules);
	}
	if (action === 'worktree-prune') {
		const built = gitWorktreeArgs('prune', '', '');
		if ('error' in built) return built;
		return runWrite(built.argv, built.canonical, built.operands, folder, rules);
	}
	return { error: 'That action is missing.' };
}

async function resolveGitFilesRev(folder: string, rev: string, rules: readonly PermissionRule[]): Promise<{ workTree: boolean; rev: string; label: string } | { error: string }> {
	if (gitFilesIsWorkTree(rev)) return { workTree: true, rev: '', label: gitFilesRevLabel('') };
	const problem = gitLogRevProblem(rev);
	if (problem) return { error: problem };
	const text = rev.trim();
	const result = await runAllowed(['rev-parse', '--verify', `${text}^{commit}`], 'git rev-parse', [text], folder, rules);
	if ('error' in result) return result;
	if (result.code !== 0) return { error: 'That revision is missing.' };
	const hash = result.stdout.trim();
	if (!hash) return { error: 'That revision is missing.' };
	return { workTree: false, rev: hash, label: text };
}

async function listGitFilesRefs(folder: string, rules: readonly PermissionRule[]): Promise<string[] | { error: string }> {
	const refs = await runAllowed(['for-each-ref', `--format=${GIT_FILES_REF_FORMAT}`, 'refs/heads', 'refs/tags', 'refs/remotes'], 'git for-each-ref', [], folder, rules);
	if ('error' in refs) return refs;
	if (refs.code !== 0) return { error: formatGitOutput(refs) };
	const hashes = await runAllowed(['log', '-n', '256', '--format=%h%n%H'], 'git log', [], folder, rules);
	if ('error' in hashes) return hashes;
	const names = parseGitFilesRefs(refs.stdout);
	if (hashes.code === 0) names.push(...parseGitFilesRefs(hashes.stdout));
	return names;
}

async function listGitFiles(folder: string, argv: string[], canonical: string, rules: readonly PermissionRule[]): Promise<string[] | { error: string }> {
	const result = await runAllowed(argv, canonical, [], folder, rules);
	if ('error' in result) return result;
	if (result.code !== 0) return { error: formatGitOutput(result) };
	return result.stdout.split(/\r?\n/).map((line) => line.trim().replace(/\\/g, '/')).filter((line) => line.length > 0);
}

function workTreeFileSizes(folder: string, paths: readonly string[], rules: readonly PermissionRule[]): Record<string, number> {
	const sizes: Record<string, number> = {};
	for (const file of paths) {
		const checked = gitClientPath(file);
		if (typeof checked !== 'string') continue;
		const target = path.join(folder, checked);
		if (decidePath(rules, target, [folder]) === 'deny') continue;
		try {
			const info = lstatSync(target);
			if (info.isFile() || info.isSymbolicLink()) sizes[file] = info.size;
		} catch {
			// A tracked file can be missing from the work tree.
		}
	}
	return sizes;
}

function uniquePaths(paths: readonly string[]): string[] {
	const seen = new Set<string>();
	const out: string[] = [];
	for (const path of paths) {
		if (seen.has(path)) continue;
		seen.add(path);
		out.push(path);
	}
	return out;
}

async function readGitFilesBytes(folder: string, rev: string, file: string, rules: readonly PermissionRule[]): Promise<Uint8Array | { error: string }> {
	const checked = gitClientPath(file);
	if (typeof checked !== 'string') return checked;
	const ready = await readyWorkTree(folder, rules);
	if ('error' in ready) return ready;
	if (gitFilesIsWorkTree(rev)) {
		const target = path.join(folder, checked);
		if (decidePath(rules, target, [folder]) === 'deny') return { error: 'Decaf denied that path.' };
		if (!existsSync(target)) return { error: 'That file is missing.' };
		const info = statSync(target);
		if (!info.isFile()) return { error: 'That path is not a file.' };
		return readFileSync(target);
	}
	const resolved = await resolveGitFilesRev(folder, rev, rules);
	if ('error' in resolved) return resolved;
	const denied = gitCommandDenied('git cat-file', [resolved.rev, checked], rules);
	if (denied) return { error: denied };
	const result = await runGitBytes(['cat-file', 'blob', `${resolved.rev}:${checked}`], folder);
	if (result.enoent || result.timedOut || result.stopped) return { error: result.enoent ? 'Git is not installed. Decaf does not install it.' : result.stopped ? 'The command was stopped.' : 'The command timed out.' };
	if (result.cut) return { error: 'That file is too large to read.' };
	if (result.code !== 0) return { error: result.stderr.trim() || 'That file is missing at this revision.' };
	return result.stdout;
}

function imageMimeFor(file: string): string {
	const name = file.replace(/\\/g, '/');
	const dot = name.lastIndexOf('.');
	const ext = dot < 0 ? '' : name.slice(dot + 1).toLowerCase();
	if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg';
	if (ext === 'svg') return 'image/svg+xml';
	if (ext === 'png' || ext === 'gif' || ext === 'webp' || ext === 'bmp') return `image/${ext}`;
	return 'application/octet-stream';
}

async function gitFilesTracked(folder: string, file: string, rules: readonly PermissionRule[]): Promise<boolean> {
	const result = await runAllowed(['ls-files', '--error-unmatch', '--', file], 'git ls-files', [file], folder, rules);
	return !('error' in result) && result.code === 0;
}

async function readyRepo(folder: string, rules: readonly PermissionRule[]): Promise<{ repo: WorkTreeProbe | BareProbe } | { error: string }> {
	const problem = gitFolderProblem(folder) ?? folderKind(folder);
	if (problem) return { error: problem };
	if (decidePath(rules, folder, [folder]) === 'deny') return { error: 'Decaf denied that path.' };
	const probe = await probeRepo(folder);
	if (probe.kind === 'missing-git') return { error: 'Git is not installed. Decaf does not install it.' };
	if (probe.kind !== 'repo') return { error: 'That folder is not a Git repository.' };
	return { repo: probe.repo };
}

async function readyWorkTree(folder: string, rules: readonly PermissionRule[]): Promise<{ repo: WorkTreeProbe } | { error: string }> {
	const ready = await readyRepo(folder, rules);
	if ('error' in ready) return ready;
	if (ready.repo.bare) return { error: 'That folder is a bare repository.' };
	return { repo: ready.repo };
}

async function runAllowed(argv: readonly string[], canonical: string, operands: readonly string[], folder: string, rules: readonly PermissionRule[], extraEnv?: Record<string, string>, stdin?: string): Promise<GitRunResult | { error: string }> {
	const denied = gitCommandDenied(canonical, operands, rules);
	if (denied) return { error: denied };
	if (decidePath(rules, folder, [folder]) === 'deny') return { error: 'Decaf denied that path.' };
	return runGit(argv, folder, undefined, extraEnv, stdin);
}

async function runWrite(argv: readonly string[], canonical: string, operands: readonly string[], folder: string, rules: readonly PermissionRule[], extraEnv?: Record<string, string>, stdin?: string): Promise<GitClientResult> {
	const ready = await readyRepo(folder, rules);
	if ('error' in ready) return ready;
	const result = await runAllowed(argv, canonical, operands, folder, rules, extraEnv, stdin);
	if ('error' in result) return result;
	if (result.code !== 0) return { error: formatGitOutput(result) };
	return { ok: true, text: formatGitOutput(result) };
}

async function runRead(argv: readonly string[], canonical: string, operands: readonly string[], folder: string, rules: readonly PermissionRule[], render: (stdout: string) => string): Promise<string> {
	const ready = await readyRepo(folder, rules);
	if ('error' in ready) return ready.error;
	const result = await runAllowed(argv, canonical, operands, folder, rules);
	if ('error' in result) return result.error;
	return presentGitRead(result, render);
}

async function readCommits(folder: string, argv: string[], rules: readonly PermissionRule[]): Promise<GitClientCommit[] | { error: string }> {
	const canonical = `git ${argv[0] ?? 'log'}`;
	const result = await runAllowed(argv, canonical, [], folder, rules);
	if ('error' in result) return result;
	if (result.code !== 0) return [];
	return result.stdout.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0).slice(0, LOG_MAX).map((line) => ({
		id: line.split(/\s/)[0] ?? line,
		line,
	}));
}

async function readStashes(folder: string, rules: readonly PermissionRule[]): Promise<GitClientStash[] | { error: string }> {
	const result = await runAllowed(['stash', 'list'], 'git stash list', [], folder, rules);
	if ('error' in result) return result;
	if (result.code !== 0) return [];
	return result.stdout.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0).slice(0, LOG_MAX).map((line) => ({
		id: line.split(':')[0] ?? line,
		line,
	}));
}

async function loadGitHeaders(folder: string, status: GitStatusView, rules: readonly PermissionRule[]): Promise<{ lines: GitHeaderLine[]; branch: string | null }> {
	const head = await readHeadCommit(folder, rules);
	const branch = status.head.bare || status.head.detached
		? await readCurrentBranch(folder, rules)
		: status.head.branch;
	const detached = status.head.detached || (!branch && Boolean(head));
	const noCommits = status.head.noCommits || !head;
	const facts: GitHeaderFacts = {
		noCommits,
		detached,
		branch: status.head.branch ?? branch,
		headHash: head?.hash ?? null,
		headSubject: head?.subject ?? null,
		upstreamRemote: null,
		upstreamMerge: null,
		upstreamName: status.head.upstream,
		upstreamSubject: null,
		upstreamExists: false,
		rebase: false,
		pushRemote: null,
		pushName: null,
		pushSubject: null,
		pushExists: false,
		pushRemoteExists: false,
		currentTag: null,
		currentTagCount: 0,
		nextTag: null,
		nextTagCount: 0,
	};
	if (!noCommits && facts.branch && !detached) {
		facts.upstreamRemote = await readGitConfig(folder, `branch.${facts.branch}.remote`, rules);
		facts.upstreamMerge = await readGitConfig(folder, `branch.${facts.branch}.merge`, rules);
		const branchRebase = await readGitConfig(folder, `branch.${facts.branch}.rebase`, rules);
		const pullRebase = await readGitConfigBool(folder, 'pull.rebase', rules);
		facts.rebase = gitPullRebase(branchRebase, pullRebase);
		if (!facts.upstreamName && facts.upstreamRemote && facts.upstreamMerge) {
			facts.upstreamName = shortUpstreamName(facts.upstreamRemote, facts.upstreamMerge);
		}
		if (facts.upstreamName && await revExists(folder, facts.upstreamName)) {
			facts.upstreamExists = true;
			facts.upstreamSubject = (await readCommitSubject(folder, facts.upstreamName, rules)) ?? null;
		}
		facts.pushRemote = await readGitConfig(folder, `branch.${facts.branch}.pushRemote`, rules)
			?? await readGitConfig(folder, 'remote.pushDefault', rules);
		if (facts.pushRemote) {
			facts.pushName = `${facts.pushRemote}/${facts.branch}`;
			facts.pushRemoteExists = await remoteExists(folder, facts.pushRemote, rules);
			if (await revExists(folder, facts.pushName)) {
				facts.pushExists = true;
				facts.pushSubject = (await readCommitSubject(folder, facts.pushName, rules)) ?? null;
			}
		}
	}
	if (!noCommits) {
		const described = await readGitText(folder, ['describe', '--long', '--tags'], 'git describe --long --tags', rules);
		const current = described ? parseDescribeLong(described) : null;
		if (current) {
			facts.currentTag = current.tag;
			facts.currentTagCount = current.count;
		}
		const contained = await readGitText(folder, ['describe', '--contains', 'HEAD'], 'git describe --contains HEAD', rules);
		const next = contained ? parseDescribeContains(contained) : null;
		if (next && next !== facts.currentTag) {
			facts.nextTag = next;
			facts.nextTagCount = await readTagDistance(folder, next, rules);
		}
	}
	return { lines: formatGitHeaderLines(facts), branch: facts.branch };
}

async function loadGitLogFacts(folder: string, query: GitLogQuery, rules: readonly PermissionRule[]): Promise<GitLogFacts | { error: string }> {
	const facts = emptyGitLogFacts();
	facts.branch = await readCurrentBranch(folder, rules);
	facts.head = await readGitText(folder, ['rev-parse', 'HEAD'], 'git rev-parse HEAD', rules);
	facts.previous = await readGitText(folder, ['rev-parse', '--abbrev-ref', '@{-1}'], 'git rev-parse --abbrev-ref @{-1}', rules);
	if (facts.previous === 'HEAD') facts.previous = null;
	const tip = facts.branch || 'HEAD';
	facts.upstream = await readGitText(folder, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', `${tip}@{upstream}`], 'git rev-parse --abbrev-ref --symbolic-full-name @{upstream}', rules);
	facts.push = await readGitText(folder, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', `${tip}@{push}`], 'git rev-parse --abbrev-ref --symbolic-full-name @{push}', rules);
	if (facts.upstream && await revExists(folder, `refs/heads/${facts.upstream}`)) {
		facts.upup = await readGitText(folder, ['rev-parse', '--abbrev-ref', '--symbolic-full-name', `${facts.upstream}@{upstream}`], 'git rev-parse --abbrev-ref --symbolic-full-name @{upstream}', rules);
	}
	const wipBase = facts.branch ? `refs/heads/${facts.branch}` : 'HEAD';
	if (await revExists(folder, `refs/wip/index/${wipBase}`)) facts.wipIndex = `refs/wip/index/${wipBase}`;
	else if (await revExists(folder, 'refs/wip/index/HEAD')) facts.wipIndex = 'refs/wip/index/HEAD';
	if (await revExists(folder, `refs/wip/wtree/${wipBase}`)) facts.wipWorktree = `refs/wip/wtree/${wipBase}`;
	else if (await revExists(folder, 'refs/wip/wtree/HEAD')) facts.wipWorktree = 'refs/wip/wtree/HEAD';
	if (query.kind === 'merged') {
		const merged = await resolveMergedRange(folder, query, facts, rules);
		if ('error' in merged) return merged;
		facts.mergedRange = merged.range;
		facts.mergedFirstParent = merged.firstParent;
	}
	return facts;
}

async function resolveMergedRange(folder: string, query: GitLogQuery, facts: GitLogFacts, rules: readonly PermissionRule[]): Promise<{ range: string; firstParent: boolean } | { error: string }> {
	const commit = query.mergedCommit.trim();
	const branch = query.mergedInto.trim() || facts.branch || 'HEAD';
	const commitProblem = gitLogRevProblem(commit);
	if (commitProblem) return { error: commitProblem };
	const branchProblem = gitLogRevProblem(branch);
	if (branchProblem) return { error: branchProblem };
	const when = await runAllowed(['when-merged', '-c', commit, branch], 'git when-merged', [commit, branch], folder, rules);
	if (!('error' in when) && when.code === 0) {
		const merge = when.stdout.trim().split(/\s+/)[0] ?? '';
		if (merge) return { range: `${merge}^1..${merge}`, firstParent: false };
	}
	const ancestor = await runAllowed(['merge-base', '--is-ancestor', commit, branch], 'git merge-base --is-ancestor', [commit, branch], folder, rules);
	if ('error' in ancestor) return ancestor;
	if (ancestor.code !== 0) return { error: `Could not find when ${commit} was merged into ${branch}.` };
	const first = await runAllowed(['rev-list', '--first-parent', branch], 'git rev-list --first-parent', [branch], folder, rules);
	if ('error' in first) return first;
	const onFirst = first.stdout.split(/\r?\n/).some((line) => line.trim() === commit || line.trim().startsWith(commit));
	if (onFirst) {
		const from = await revExists(folder, `${commit}~8`) ? `${commit}~8` : await revExists(folder, `${commit}^`) ? `${commit}^` : commit;
		return { range: from === commit ? commit : `${from}..${branch}`, firstParent: true };
	}
	const merges = await runAllowed(['rev-list', '--ancestry-path', '--merges', `${commit}..${branch}`], 'git rev-list --ancestry-path --merges', [commit, branch], folder, rules);
	if ('error' in merges) return merges;
	const ids = merges.stdout.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0);
	const merge = ids.at(-1);
	if (!merge) return { error: `Could not find when ${commit} was merged into ${branch}.` };
	return { range: `${merge}^1..${merge}`, firstParent: false };
}

async function readHeadCommit(folder: string, rules: readonly PermissionRule[]): Promise<{ hash: string; subject: string } | null> {
	const text = await readGitText(folder, ['log', '-1', '--format=%h%n%s', 'HEAD'], 'git log -1 --format=%h%n%s HEAD', rules);
	if (!text) return null;
	const cut = text.indexOf('\n');
	if (cut < 0) return { hash: text.trim(), subject: '' };
	return { hash: text.slice(0, cut).trim(), subject: text.slice(cut + 1).trim() };
}

async function readCommitSubject(folder: string, rev: string, rules: readonly PermissionRule[]): Promise<string | null> {
	return readGitText(folder, ['log', '-1', '--format=%s', rev], 'git log -1 --format=%s', rules);
}

async function readCurrentBranch(folder: string, rules: readonly PermissionRule[]): Promise<string | null> {
	const name = await readGitText(folder, ['rev-parse', '--abbrev-ref', 'HEAD'], 'git rev-parse --abbrev-ref HEAD', rules);
	if (!name || name === 'HEAD') return null;
	return name;
}

async function readGitConfig(folder: string, key: string, rules: readonly PermissionRule[]): Promise<string | null> {
	return readGitText(folder, ['config', '--get', key], 'git config --get', rules);
}

async function readGitConfigBool(folder: string, key: string, rules: readonly PermissionRule[]): Promise<boolean> {
	const value = await readGitText(folder, ['config', '--bool', '--get', key], 'git config --bool --get', rules);
	return value === 'true';
}

async function remoteExists(folder: string, remote: string, rules: readonly PermissionRule[]): Promise<boolean> {
	const text = await readGitText(folder, ['remote'], 'git remote', rules);
	if (!text) return false;
	return text.split(/\r?\n/).some((line) => line.trim() === remote);
}

async function readTagDistance(folder: string, tag: string, rules: readonly PermissionRule[]): Promise<number> {
	const text = await readGitText(folder, ['rev-list', '--count', '--left-right', `${tag}...HEAD`], 'git rev-list --count --left-right', rules);
	const left = text?.split(/\s+/)[0];
	return left && /^\d+$/.test(left) ? Number(left) : 0;
}

async function readGitText(folder: string, argv: string[], canonical: string, rules: readonly PermissionRule[]): Promise<string | null> {
	const result = await runAllowed(argv, canonical, [], folder, rules);
	if ('error' in result || result.code !== 0) return null;
	const text = result.stdout.trim();
	return text || null;
}

async function readBranches(folder: string, rules: readonly PermissionRule[]): Promise<string[] | { error: string }> {
	const result = await runAllowed(['branch', '--list', '--format=%(refname:short)'], 'git branch --list', [], folder, rules);
	if ('error' in result) return result;
	if (result.code !== 0) return [];
	return result.stdout.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0);
}

async function conflictKind(folder: string): Promise<GitClientSnapshot['conflict']> {
	if (await revExists(folder, 'MERGE_HEAD')) return 'merge';
	if (await revExists(folder, 'CHERRY_PICK_HEAD')) return 'cherry-pick';
	if (await revExists(folder, 'REVERT_HEAD')) return 'revert';
	for (const name of ['rebase-merge', 'rebase-apply']) {
		const result = await runGit(['rev-parse', '--git-path', name], folder);
		if (result.code !== 0) continue;
		const line = result.stdout.trim().split(/\r?\n/).find((item) => item.length > 0) ?? '';
		if (line && existsSync(path.resolve(folder, line))) return 'rebase';
	}
	return null;
}

async function revExists(folder: string, rev: string): Promise<boolean> {
	const result = await runGit(['rev-parse', '-q', '--verify', rev], folder);
	return result.code === 0;
}

async function resolveRemote(folder: string, rules: readonly PermissionRule[]): Promise<{ remote: string; branch: string | null } | { error: string }> {
	const status = await runAllowed(['status', '--porcelain=v1', '-b'], 'git status --porcelain=v1 -b', [], folder, rules);
	if ('error' in status) return status;
	const header = status.stdout.split(/\r?\n/).find((line) => line.startsWith('## ')) ?? '';
	const text = header.slice(3);
	const dot = text.indexOf('...');
	if (dot !== -1) {
		let upstream = text.slice(dot + 3);
		const bracket = upstream.indexOf(' [');
		if (bracket >= 0) upstream = upstream.slice(0, bracket);
		const remote = upstreamRemote(upstream.trim());
		const slash = upstream.indexOf('/');
		const branch = slash === -1 ? null : upstream.slice(slash + 1).trim();
		if (remote) return { remote, branch };
	}
	const remotes = await runAllowed(['remote'], 'git remote', [], folder, rules);
	if ('error' in remotes) return remotes;
	if (listedOrigin(remotes.stdout) || remotes.stdout.split(/\r?\n/).some((line) => line.trim() === 'origin')) return { remote: 'origin', branch: await currentBranch(folder) };
	const first = remotes.stdout.split(/\r?\n/).map((line) => line.trim()).find((line) => line.length > 0);
	if (!first) return { error: 'That repository has no remote.' };
	return { remote: first, branch: await currentBranch(folder) };
}

async function currentBranch(folder: string): Promise<string | null> {
	const result = await runGit(['rev-parse', '--abbrev-ref', 'HEAD'], folder);
	const name = result.stdout.trim();
	if (!name || name === 'HEAD') return null;
	return name;
}

async function editorEnv(folder: string): Promise<Record<string, string>> {
	const exec = await runGit(['--exec-path'], folder);
	const execPath = exec.code === 0 ? exec.stdout.trim().split(/\r?\n/).find((item) => item.length > 0) ?? '' : '';
	return gitEditorEnv(execPath, gitPathEntries());
}
