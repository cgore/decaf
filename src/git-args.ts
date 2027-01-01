// Builds one Git argv list and checks deny rules. No Obsidian and no child process.

import { commandMatches, dangerousCommandReason, type PermissionRule } from './permissions';

const STATUS_FILE_LIMIT = 40;
const TOKEN_LIMIT = 1024;
const PATH_LIMIT = 40;
const LIST_MAX = 100;

export function gitCommandDenied(canonical: string, operands: readonly string[], rules: readonly PermissionRule[]): string | null {
	if (dangerousCommandReason('git')) return 'Decaf denied that command.';
	for (const operand of operands) {
		if (dangerousCommandReason(operand)) return 'Decaf denied that command.';
	}
	for (const rule of rules) {
		if (rule.kind === 'command' && rule.effect === 'deny' && commandMatches(rule.pattern, canonical)) return 'Decaf denied that command.';
	}
	return null;
}

export function formatGitStatus(stdout: string, linked: boolean): string {
	const lines = stdout.split(/\r?\n/).filter((line) => line.length > 0);
	const header = lines[0]?.startsWith('## ') ? lines[0].slice(3) : null;
	const files = header === null ? lines : lines.slice(1);
	const out: string[] = [];
	if (linked) out.push('Linked work tree.');
	if (header !== null) out.push(...rewriteStatusHeader(header));
	out.push(...files.slice(0, STATUS_FILE_LIMIT));
	if (files.length > STATUS_FILE_LIMIT) out.push('There are more.');
	return out.join('\n');
}

function rewriteStatusHeader(header: string): string[] {
	let text = header;
	let ahead: string | null = null;
	let behind: string | null = null;
	const bracket = text.match(/ \[([^\]]*)\]$/);
	if (bracket?.[1] !== undefined) {
		text = text.slice(0, text.length - bracket[0].length);
		const aheadMatch = bracket[1].match(/(?:^|,\s*)ahead (\d+)/);
		const behindMatch = bracket[1].match(/(?:^|,\s*)behind (\d+)/);
		ahead = aheadMatch?.[1] ?? null;
		behind = behindMatch?.[1] ?? null;
	}
	const tracking: string[] = [];
	if (ahead) tracking.push(`Ahead ${ahead}`);
	if (behind) tracking.push(`Behind ${behind}`);
	if (text === 'HEAD (no branch)') return ['Detached', ...tracking];
	if (text.startsWith('No commits yet on ')) {
		const rest = text.slice('No commits yet on '.length);
		const dot = rest.indexOf('...');
		const branch = dot === -1 ? rest : rest.slice(0, dot);
		const upstream = dot === -1 ? '' : rest.slice(dot + 3);
		const lines = [`No commits yet on ${branch}`];
		if (upstream) lines.push(`Upstream ${upstream}`);
		lines.push(...tracking);
		return lines;
	}
	const dot = text.indexOf('...');
	const branch = dot === -1 ? text : text.slice(0, dot);
	const upstream = dot === -1 ? '' : text.slice(dot + 3);
	const lines = [`Branch ${branch}`, upstream ? `Upstream ${upstream}` : 'No upstream'];
	lines.push(...tracking);
	return lines;
}

export interface GitArgv {
	argv: string[];
	canonical: string;
	operands: string[];
}

export function gitDiffArgs(args: Record<string, unknown>): GitArgv | { error: string } {
	const staged = gitFlag(args, 'staged', false);
	if (typeof staged !== 'boolean') return staged;
	const stat = gitFlag(args, 'stat', false);
	if (typeof stat !== 'boolean') return stat;
	const commit = gitOptionalToken(args, 'commit');
	if (typeof commit !== 'string' && commit !== null) return commit;
	if (staged && commit) return { error: 'Pass staged or a commit, not both.' };
	const paths = gitPaths(args);
	if ('error' in paths) return paths;
	const argv = ['diff'];
	const canonical = ['git', 'diff'];
	const operands: string[] = [];
	if (staged) {
		argv.push('--cached');
		canonical.push('--cached');
	} else if (commit) {
		argv.push(commit);
		canonical.push(commit);
		operands.push(commit);
	}
	if (stat) {
		argv.push('--stat');
		canonical.push('--stat');
	}
	if (paths.paths.length > 0) {
		argv.push('--', ...paths.paths);
		operands.push(...paths.paths);
	}
	return { argv, canonical: canonical.join(' '), operands };
}

export function formatGitList(stdout: string, max: number): string {
	const lines = stdout.split(/\r?\n/).filter((line) => line.length > 0);
	const shown = lines.slice(0, max);
	if (lines.length > max) shown.push('There are more.');
	return shown.join('\n');
}

export function gitLogArgs(args: Record<string, unknown>): (GitArgv & { max: number }) | { error: string } {
	const max = gitLimit(args, 40);
	if (typeof max !== 'number') return max;
	const commit = gitOptionalToken(args, 'commit');
	if (typeof commit !== 'string' && commit !== null) return commit;
	const paths = gitPaths(args);
	if ('error' in paths) return paths;
	const argv = ['log', '--oneline', '--decorate', '-n', String(max + 1)];
	const canonical = ['git', 'log', '--oneline', '--decorate', '-n', String(max + 1)];
	const operands: string[] = [];
	if (commit) {
		argv.push(commit);
		canonical.push(commit);
		operands.push(commit);
	}
	if (paths.paths.length > 0) {
		argv.push('--', ...paths.paths);
		operands.push(...paths.paths);
	}
	return { argv, canonical: canonical.join(' '), operands, max };
}

export function gitShowArgs(args: Record<string, unknown>): GitArgv | { error: string } {
	const commit = gitOptionalToken(args, 'commit');
	if (typeof commit !== 'string' && commit !== null) return commit;
	const rev = commit ?? 'HEAD';
	if (rev.includes('..')) return { error: 'Pass one commit, not a range.' };
	const paths = gitPaths(args);
	if ('error' in paths) return paths;
	const argv = ['show', '--format=medium', '--stat', '--patch', rev];
	const canonical = ['git', 'show', '--format=medium', '--stat', '--patch', rev];
	const operands = [rev, ...paths.paths];
	if (paths.paths.length > 0) argv.push('--', ...paths.paths);
	return { argv, canonical: canonical.join(' '), operands };
}

export function gitBlameArgs(args: Record<string, unknown>): GitArgv | { error: string } {
	const file = gitFile(args);
	if (typeof file !== 'string') return file;
	const commit = gitOptionalToken(args, 'commit');
	if (typeof commit !== 'string' && commit !== null) return commit;
	const argv = ['blame', '-w'];
	const canonical = ['git', 'blame', '-w'];
	const operands = [file];
	if (commit) {
		argv.push(commit);
		canonical.push(commit);
		operands.unshift(commit);
	}
	argv.push('--', file);
	return { argv, canonical: canonical.join(' '), operands };
}

export function gitLsFilesArgs(args: Record<string, unknown>): GitArgv | { error: string } {
	const others = gitFlag(args, 'others', false);
	if (typeof others !== 'boolean') return others;
	const paths = gitPaths(args);
	if ('error' in paths) return paths;
	const argv = ['ls-files'];
	const canonical = ['git', 'ls-files'];
	if (others) {
		argv.push('-o', '--exclude-standard');
		canonical.push('-o', '--exclude-standard');
	}
	const operands: string[] = [];
	if (paths.paths.length > 0) {
		argv.push('--', ...paths.paths);
		operands.push(...paths.paths);
	}
	return { argv, canonical: canonical.join(' '), operands };
}

export function gitReflogArgs(args: Record<string, unknown>): (GitArgv & { max: number }) | { error: string } {
	const max = gitLimit(args, 40);
	if (typeof max !== 'number') return max;
	const argv = ['reflog', '-n', String(max + 1)];
	const canonical = ['git', 'reflog', '-n', String(max + 1)];
	return { argv, canonical: canonical.join(' '), operands: [], max };
}

export interface GitGrepArgv extends GitArgv {
	max: number;
	query: string;
	retryArgv: string[];
	retryCanonical: string;
}

export function gitGrepArgs(args: Record<string, unknown>): GitGrepArgv | { error: string } {
	const query = gitQuery(args);
	if (typeof query !== 'string') return query;
	const max = gitLimit(args, 40);
	if (typeof max !== 'number') return max;
	const paths = gitPaths(args);
	if ('error' in paths) return paths;
	const flags = ['grep', '-n', '-I', '-F', '-i', '--full-name'];
	const tail = ['-e', query];
	if (paths.paths.length > 0) tail.push('--', ...paths.paths);
	const argv = [...flags, '--untracked', ...tail];
	const retryArgv = [...flags, ...tail];
	const canonical = ['git', ...flags, '--untracked', '-e'].join(' ');
	const retryCanonical = ['git', ...flags, '-e'].join(' ');
	return { argv, retryArgv, canonical, retryCanonical, operands: [query, ...paths.paths], max, query };
}

export function gitGrepUnknownOption(stderr: string): boolean {
	return /unknown option|unrecognized option|unknown switch/i.test(stderr);
}

export function gitGrepHit(line: string): string | null {
	const match = /^(.+?):(\d+):(.*)$/.exec(line);
	const file = match?.[1];
	const lineNo = match?.[2];
	if (!file || !lineNo) return null;
	const text = (match[3] ?? '').trim();
	const excerpt = text.length > 200 ? `${text.slice(0, 180)}…` : text;
	return `${file}:${lineNo}: ${excerpt}`;
}

export function formatGitGrep(stdout: string, max: number): string {
	const shown: string[] = [];
	let more = false;
	for (const line of stdout.split(/\r?\n/)) {
		if (!line.trim()) continue;
		const hit = gitGrepHit(line);
		if (!hit) continue;
		if (shown.length >= max) {
			more = true;
			break;
		}
		shown.push(hit);
	}
	if (more) shown.push('There are more.');
	return shown.join('\n');
}

export function gitPathsOrAll(args: Record<string, unknown>): { mode: 'all' } | { mode: 'paths'; paths: string[] } | { error: string } {
	const all = gitFlag(args, 'all', false);
	if (typeof all !== 'boolean') return all;
	const paths = gitPaths(args);
	if ('error' in paths) return paths;
	if (all && paths.paths.length > 0) return { error: 'Pass paths or all, not both.' };
	if (!all && paths.paths.length === 0) return { error: 'Pass paths or all.' };
	if (all) return { mode: 'all' };
	return { mode: 'paths', paths: paths.paths };
}

export function gitAddArgs(args: Record<string, unknown>): (GitArgv & { title: string; preview: string[] }) | { error: string } {
	const choice = gitPathsOrAll(args);
	if ('error' in choice) return choice;
	if (choice.mode === 'all') {
		return {
			argv: ['add', '-A'],
			canonical: 'git add -A',
			operands: [],
			title: 'Stage every change',
			preview: ['status', '--porcelain=v1', '-b', '-unormal'],
		};
	}
	return {
		argv: ['add', '--', ...choice.paths],
		canonical: 'git add',
		operands: choice.paths,
		title: `Stage ${choice.paths.length} paths`,
		preview: ['diff', '--stat', '--', ...choice.paths],
	};
}

export function gitUnstageArgs(args: Record<string, unknown>): (GitArgv & { title: string; preview: string[] }) | { error: string } {
	const choice = gitPathsOrAll(args);
	if ('error' in choice) return choice;
	if (choice.mode === 'all') {
		return {
			argv: ['restore', '--staged', ':/'],
			canonical: 'git restore --staged :/',
			operands: [],
			title: 'Unstage everything',
			preview: ['diff', '--cached', '--stat'],
		};
	}
	return {
		argv: ['restore', '--staged', '--', ...choice.paths],
		canonical: 'git restore --staged',
		operands: choice.paths,
		title: `Unstage ${choice.paths.length} paths`,
		preview: ['diff', '--cached', '--stat', '--', ...choice.paths],
	};
}

const MESSAGE_LIMIT = 10000;

export interface GitCommitArgv extends GitArgv {
	title: string;
	amend: boolean;
	message: string;
	preview: string[];
	names: string[];
}

export function gitCommitArgs(args: Record<string, unknown>): GitCommitArgv | { error: string } {
	const message = gitMessage(args);
	if (typeof message !== 'string') return message;
	const amend = gitFlag(args, 'amend', false);
	if (typeof amend !== 'boolean') return amend;
	const paths = gitPaths(args);
	if ('error' in paths) return paths;
	const argv = ['-c', 'commit.gpgsign=false', 'commit', '-m', message];
	const canonical = ['git', 'commit'];
	if (amend) {
		argv.push('--amend');
		canonical.push('--amend');
	}
	const operands = [message];
	if (paths.paths.length > 0) {
		argv.push('--', ...paths.paths);
		operands.push(...paths.paths);
	}
	const preview = ['diff', '--cached', '--stat'];
	const names = ['diff', '--cached', '--name-only'];
	if (paths.paths.length > 0) {
		preview.push('--', ...paths.paths);
		names.push('--', ...paths.paths);
	}
	return {
		argv,
		canonical: canonical.join(' '),
		operands,
		title: amend ? 'Amend the last commit' : 'Commit',
		amend,
		message,
		preview,
		names,
	};
}

export function gitPublishedUpstream(status: string): string | null {
	const header = status.split(/\r?\n/).find((line) => line.startsWith('## '));
	if (!header) return null;
	const text = header.slice(3);
	const dot = text.indexOf('...');
	if (dot < 0) return null;
	let upstream = text.slice(dot + 3);
	const bracket = upstream.indexOf(' [');
	const tracking = bracket < 0 ? '' : upstream.slice(bracket);
	if (bracket >= 0) upstream = upstream.slice(0, bracket);
	if (/\bahead \d+/.test(tracking)) return null;
	upstream = upstream.trim();
	return upstream || null;
}

export function gitRestoreArgs(args: Record<string, unknown>): (GitArgv & { title: string; preview: string[] }) | { error: string } {
	const paths = gitPaths(args);
	if ('error' in paths) return paths;
	if (paths.paths.length === 0) return { error: 'Pass paths.' };
	const source = gitOptionalToken(args, 'source');
	if (typeof source !== 'string' && source !== null) return source;
	const argv = ['restore', '--worktree'];
	const canonical = ['git', 'restore', '--worktree'];
	const operands: string[] = [];
	if (source) {
		argv.push('--source', source);
		canonical.push('--source', source);
		operands.push(source);
	}
	argv.push('--', ...paths.paths);
	operands.push(...paths.paths);
	const preview = source ? ['diff', source, '--', ...paths.paths] : ['diff', '--', ...paths.paths];
	return { argv, canonical: canonical.join(' '), operands, title: `Discard changes in ${paths.paths.length} files`, preview };
}

export interface GitBranchArgv extends GitArgv {
	remote: boolean;
	remoteArgv: string[];
	remoteCanonical: string;
}

export function gitBranchArgs(args: Record<string, unknown>): GitBranchArgv | { error: string } {
	const remote = gitFlag(args, 'remote', false);
	if (typeof remote !== 'boolean') return remote;
	return {
		argv: ['branch', '--list', '-vv'],
		canonical: 'git branch --list -vv',
		operands: [],
		remote,
		remoteArgv: ['branch', '-r', '--list'],
		remoteCanonical: 'git branch -r --list',
	};
}

export function gitBranchCreateArgs(args: Record<string, unknown>): (GitArgv & { title: string; name: string; start: string; preview: string[] }) | { error: string } {
	const name = gitBranchName(args, 'name');
	if (typeof name !== 'string') return name;
	const startToken = gitOptionalToken(args, 'start');
	if (typeof startToken !== 'string' && startToken !== null) return startToken;
	const start = startToken ?? 'HEAD';
	return {
		argv: ['branch', name, start],
		canonical: `git branch ${name} ${start}`,
		operands: [name, start],
		title: `Create branch ${name}`,
		name,
		start,
		preview: ['log', '-1', '--oneline', start],
	};
}

function gitBranchName(args: Record<string, unknown>, key: string): string | { error: string } {
	const value = args[key];
	if (typeof value !== 'string' || value.trim() === '') return { error: 'Pass a branch name.' };
	const text = value.trim();
	const problem = tokenProblem(text);
	if (problem) return { error: problem };
	if (text.includes(' ')) return { error: 'That name cannot contain a space.' };
	if (text === 'HEAD') return { error: 'That name cannot be HEAD.' };
	return text;
}

export function gitSwitchArgs(args: Record<string, unknown>): (GitArgv & { title: string; preview: string[] }) | { error: string } {
	const branch = gitBranchName(args, 'branch');
	if (typeof branch !== 'string') return branch;
	const create = gitFlag(args, 'create', false);
	if (typeof create !== 'boolean') return create;
	const start = gitOptionalToken(args, 'start');
	if (typeof start !== 'string' && start !== null) return start;
	if (start && !create) return { error: 'Pass start only with create.' };
	const preview = ['status', '--porcelain=v1', '-b'];
	if (!create) {
		return {
			argv: ['switch', '--', branch],
			canonical: 'git switch',
			operands: [branch],
			title: `Switch to ${branch}`,
			preview,
		};
	}
	const argv = ['switch', '-c', branch];
	const canonical = ['git', 'switch', '-c', branch];
	const operands = [branch];
	if (start) {
		argv.push(start);
		canonical.push(start);
		operands.push(start);
	}
	return {
		argv,
		canonical: canonical.join(' '),
		operands,
		title: `Create and switch to ${branch}`,
		preview,
	};
}

const REMOTE_LIST_MAX = 40;

export function gitRemoteArgs(): GitArgv {
	return { argv: ['remote', '-v'], canonical: 'git remote -v', operands: [] };
}

export function formatGitRemotes(stdout: string): string {
	const lines = stdout.split(/\r?\n/).filter((line) => line.length > 0);
	const names: string[] = [];
	const shown: string[] = [];
	for (const line of lines) {
		const name = line.split(/\s/)[0] ?? '';
		if (!names.includes(name)) {
			if (names.length >= REMOTE_LIST_MAX) {
				shown.push('There are more.');
				break;
			}
			names.push(name);
		}
		shown.push(line);
	}
	return shown.join('\n');
}

export function redactGitRemoteText(text: string): string {
	return text.replace(/([a-zA-Z][a-zA-Z0-9+.-]*:\/\/)([^@\s]+)@/g, (match, scheme: string, userinfo: string) => {
		if (!userinfo.includes(':')) return match;
		return `${scheme}<redacted>@`;
	});
}

export function gitRemoteAddArgs(args: Record<string, unknown>): (GitArgv & { title: string; name: string; url: string }) | { error: string } {
	const name = gitRemoteName(args);
	if (typeof name !== 'string') return name;
	const url = gitRemoteUrl(args);
	if (typeof url !== 'string') return url;
	return {
		argv: ['remote', 'add', name, url],
		canonical: `git remote add ${name} ${url}`,
		operands: [name, url],
		title: `Add remote ${name}`,
		name,
		url,
	};
}

export function gitRemoteRemoveArgs(args: Record<string, unknown>): (GitArgv & { title: string; name: string; preview: string[] }) | { error: string } {
	const name = gitRemoteName(args);
	if (typeof name !== 'string') return name;
	return {
		argv: ['remote', 'remove', name],
		canonical: `git remote remove ${name}`,
		operands: [name],
		title: `Remove remote ${name}`,
		name,
		preview: ['remote', 'get-url', name],
	};
}

export function gitRemoteRenameArgs(args: Record<string, unknown>): (GitArgv & { title: string; from: string; to: string }) | { error: string } {
	const from = gitRemoteName({ name: args.from });
	if (typeof from !== 'string') return from;
	const to = gitRemoteName({ name: args.to });
	if (typeof to !== 'string') return to;
	return {
		argv: ['remote', 'rename', from, to],
		canonical: `git remote rename ${from} ${to}`,
		operands: [from, to],
		title: `Rename remote ${from}`,
		from,
		to,
	};
}

export function gitRemotePruneArgs(args: Record<string, unknown>): (GitArgv & { title: string; name: string }) | { error: string } {
	const name = gitRemoteName(args);
	if (typeof name !== 'string') return name;
	return {
		argv: ['remote', 'prune', name],
		canonical: `git remote prune ${name}`,
		operands: [name],
		title: `Prune remote ${name}`,
		name,
	};
}

export function gitRemoteSetUrlArgs(args: Record<string, unknown>): (GitArgv & { title: string; name: string; url: string; push: boolean }) | { error: string } {
	const name = gitRemoteName(args);
	if (typeof name !== 'string') return name;
	const url = gitRemoteUrl(args);
	if (typeof url !== 'string') return url;
	const push = args.push === true;
	return {
		argv: push ? ['remote', 'set-url', '--push', name, url] : ['remote', 'set-url', name, url],
		canonical: push ? `git remote set-url --push ${name} ${url}` : `git remote set-url ${name} ${url}`,
		operands: [name, url],
		title: push ? `Set push URL for ${name}` : `Set fetch URL for ${name}`,
		name,
		url,
		push,
	};
}

export function gitFetchArgs(args: Record<string, unknown>): (GitArgv & { title: string; remote: string | null; refspec: string | null }) | { error: string } {
	const remote = gitNamedRemote(args, 'remote');
	if (typeof remote !== 'string' && remote !== null) return remote;
	const refspec = gitRefspec(args);
	if (typeof refspec !== 'string' && refspec !== null) return refspec;
	const argv = ['fetch'];
	const canonical = ['git', 'fetch'];
	const operands: string[] = [];
	if (remote) {
		argv.push(remote);
		canonical.push(remote);
		operands.push(remote);
	}
	if (refspec) {
		argv.push(refspec);
		canonical.push(refspec);
		operands.push(refspec);
	}
	return {
		argv,
		canonical: canonical.join(' '),
		operands,
		title: remote ? `Fetch ${remote}` : 'Fetch',
		remote,
		refspec,
	};
}

export function gitPullArgs(args: Record<string, unknown>): { remote: string | null; branch: string | null; rebase: boolean; ffOnly: boolean } | { error: string } {
	const remote = gitNamedRemote(args, 'remote');
	if (typeof remote !== 'string' && remote !== null) return remote;
	const branch = gitNamedRemote(args, 'branch');
	if (typeof branch !== 'string' && branch !== null) return branch;
	const rebase = gitFlag(args, 'rebase', false);
	if (typeof rebase !== 'boolean') return rebase;
	const ffOnly = gitFlag(args, 'ff_only', true);
	if (typeof ffOnly !== 'boolean') return ffOnly;
	if (rebase && !ffOnly) return { error: 'Pass ff_only as true when rebase is true.' };
	return { remote, branch, rebase, ffOnly };
}

export function gitPullArgv(remote: string, branch: string | null, rebase: boolean, ffOnly: boolean): GitArgv & { title: string } {
	const argv = ['pull', ...(rebase ? ['--rebase'] : ffOnly ? ['--ff-only'] : ['--no-ff', '--no-edit']), remote];
	const canonical = ['git', 'pull', ...(rebase ? ['--rebase'] : ffOnly ? ['--ff-only'] : ['--no-ff', '--no-edit']), remote];
	const operands = [remote];
	if (branch) {
		argv.push(branch);
		canonical.push(branch);
		operands.push(branch);
	}
	return {
		argv,
		canonical: canonical.join(' '),
		operands,
		title: rebase ? `Pull ${remote} with rebase` : `Pull ${remote}`,
	};
}

export function gitPushArgs(args: Record<string, unknown>): { remote: string | null; branch: string | null; force: boolean } | { error: string } {
	const remote = gitNamedRemote(args, 'remote');
	if (typeof remote !== 'string' && remote !== null) return remote;
	const branch = gitNamedRemote(args, 'branch');
	if (typeof branch !== 'string' && branch !== null) return branch;
	const force = gitFlag(args, 'force', false);
	if (typeof force !== 'boolean') return force;
	return { remote, branch, force };
}

export function gitPushArgv(remote: string, branch: string, force: boolean): GitArgv & { title: string; danger: 'publish' | 'force-push' } {
	const argv = force ? ['push', '--force-with-lease', remote, branch] : ['push', remote, branch];
	const canonical = force ? `git push --force-with-lease ${remote} ${branch}` : `git push ${remote} ${branch}`;
	return {
		argv,
		canonical,
		operands: [remote, branch],
		title: force ? `Force-push ${branch} to ${remote}` : `Push ${branch} to ${remote}`,
		danger: force ? 'force-push' : 'publish',
	};
}

export function gitStashListArgs(): GitArgv {
	return { argv: ['stash', 'list'], canonical: 'git stash list', operands: [] };
}

export function gitStashPushArgs(args: Record<string, unknown>): (GitArgv & { title: string; includeUntracked: boolean; preview: string[] }) | { error: string } {
	const message = gitOptionalMessage(args);
	if (typeof message !== 'string' && message !== null) return message;
	const paths = gitPaths(args);
	if ('error' in paths) return paths;
	const includeUntracked = gitFlag(args, 'include_untracked', false);
	if (typeof includeUntracked !== 'boolean') return includeUntracked;
	const argv = ['stash', 'push'];
	const canonical = ['git', 'stash', 'push'];
	const operands: string[] = [];
	if (message) {
		argv.push('-m', message);
		operands.push(message);
	}
	if (includeUntracked) {
		argv.push('--include-untracked');
		canonical.push('--include-untracked');
	}
	if (paths.paths.length > 0) {
		argv.push('--', ...paths.paths);
		operands.push(...paths.paths);
	}
	return {
		argv,
		canonical: canonical.join(' '),
		operands,
		title: 'Stash changes',
		includeUntracked,
		preview: ['status', '--porcelain=v1', '-b'],
	};
}

export function gitStashApplyArgs(args: Record<string, unknown>): (GitArgv & { title: string; stash: string; preview: string[] }) | { error: string } {
	const stash = gitStashRef(args);
	if (typeof stash !== 'string') return stash;
	return {
		argv: ['stash', 'apply', stash],
		canonical: `git stash apply ${stash}`,
		operands: [stash],
		title: `Apply ${stash}`,
		stash,
		preview: ['stash', 'show', '--stat', stash],
	};
}

export function gitStashPopArgs(args: Record<string, unknown>): (GitArgv & { title: string; stash: string; preview: string[] }) | { error: string } {
	const stash = gitStashRef(args);
	if (typeof stash !== 'string') return stash;
	return {
		argv: ['stash', 'pop', stash],
		canonical: `git stash pop ${stash}`,
		operands: [stash],
		title: `Pop ${stash}`,
		stash,
		preview: ['stash', 'show', '--stat', stash],
	};
}

export function gitStashDropArgs(args: Record<string, unknown>): (GitArgv & { title: string; stash: string; preview: string[] }) | { error: string } {
	const stash = gitStashRef(args);
	if (typeof stash !== 'string') return stash;
	return {
		argv: ['stash', 'drop', stash],
		canonical: `git stash drop ${stash}`,
		operands: [stash],
		title: `Drop ${stash}`,
		stash,
		preview: ['stash', 'list'],
	};
}

export function stashListLine(stdout: string, stash: string): string | null {
	const prefix = `${stash}:`;
	for (const line of stdout.split(/\r?\n/)) {
		if (line.startsWith(prefix)) return line;
	}
	return null;
}

export function gitTagListArgs(args: Record<string, unknown>): GitArgv | { error: string } {
	const prefix = gitTagPrefix(args);
	if (typeof prefix !== 'string' && prefix !== null) return prefix;
	if (!prefix) return { argv: ['tag', '--list'], canonical: 'git tag --list', operands: [] };
	const pattern = `${prefix}*`;
	return { argv: ['tag', '--list', pattern], canonical: `git tag --list ${pattern}`, operands: [pattern] };
}

function gitTagPrefix(args: Record<string, unknown>): string | null | { error: string } {
	const value = args.prefix;
	if (value === undefined || value === null) return null;
	if (typeof value !== 'string') return { error: 'Pass a prefix as text.' };
	const text = value.trim();
	if (!text) return null;
	const problem = tokenProblem(text);
	if (problem) return { error: problem };
	if (/[*?[]/.test(text)) return { error: 'That prefix cannot contain *, ?, or [.' };
	return text;
}

export function gitTagCreateArgs(args: Record<string, unknown>): (GitArgv & { title: string; name: string; commit: string; message: string | null; annotated: boolean; verify: string[]; preview: string[] }) | { error: string } {
	const name = gitTagName(args);
	if (typeof name !== 'string') return name;
	const commit = gitOptionalToken(args, 'commit');
	if (typeof commit !== 'string' && commit !== null) return commit;
	const message = gitOptionalMessage(args);
	if (typeof message !== 'string' && message !== null) return message;
	const rev = commit ?? 'HEAD';
	const argv = ['-c', 'tag.gpgsign=false', 'tag'];
	const canonical = ['git', 'tag'];
	const operands = [name];
	if (message) {
		argv.push('-a', '-m', message);
		canonical.push('-a');
		operands.push(message);
	}
	argv.push(name, rev);
	canonical.push(name, rev);
	operands.push(rev);
	return {
		argv,
		canonical: canonical.join(' '),
		operands,
		title: `Tag ${name}`,
		name,
		commit: rev,
		message,
		annotated: message !== null,
		verify: ['rev-parse', '--verify', `refs/tags/${name}`],
		preview: ['log', '-1', '--oneline', rev],
	};
}

export function gitTagDeleteArgs(args: Record<string, unknown>): (GitArgv & { title: string }) | { error: string } {
	const name = gitTagName(args);
	if (typeof name !== 'string') return name;
	return {
		argv: ['tag', '-d', name],
		canonical: `git tag -d ${name}`,
		operands: [name],
		title: `Delete tag ${name}`,
	};
}

export function gitTagCheckoutArgs(args: Record<string, unknown>): (GitArgv & { title: string }) | { error: string } {
	const name = gitTagName(args);
	if (typeof name !== 'string') return name;
	const rev = `refs/tags/${name}`;
	return {
		argv: ['switch', '--detach', '--', rev],
		canonical: `git switch --detach ${rev}`,
		operands: [rev],
		title: `Checkout tag ${name}`,
	};
}

export function gitTagPushArgs(args: Record<string, unknown>): (GitArgv & { title: string; remote: string; name: string }) | { error: string } {
	const name = gitTagName(args);
	if (typeof name !== 'string') return name;
	const remote = gitNamedRemote(args, 'remote');
	if (typeof remote !== 'string' && remote !== null) return remote;
	if (!remote) return { error: 'Pass a remote.' };
	const rev = `refs/tags/${name}`;
	return {
		argv: ['push', remote, rev],
		canonical: `git push ${remote} ${rev}`,
		operands: [remote, rev],
		title: `Push tag ${name} to ${remote}`,
		remote,
		name,
	};
}

export function gitMergeArgs(args: Record<string, unknown>): (GitArgv & { title: string; branch: string; squash: boolean; log: string[]; diff: string[] }) | { error: string } {
	const branch = gitBranchName(args, 'branch');
	if (typeof branch !== 'string') return branch;
	const ffOnly = gitFlag(args, 'ff_only', false);
	if (typeof ffOnly !== 'boolean') return ffOnly;
	const squash = gitFlag(args, 'squash', false);
	if (typeof squash !== 'boolean') return squash;
	if (ffOnly && squash) return { error: 'Pass ff_only or squash, not both.' };
	const argv = ['-c', 'commit.gpgsign=false', 'merge', '--no-edit'];
	const canonical = ['git', 'merge', '--no-edit'];
	if (ffOnly) {
		argv.push('--ff-only');
		canonical.push('--ff-only');
	}
	if (squash) {
		argv.push('--squash');
		canonical.push('--squash');
	}
	argv.push(branch);
	canonical.push(branch);
	return {
		argv,
		canonical: canonical.join(' '),
		operands: [branch],
		title: `Merge ${branch}`,
		branch,
		squash,
		log: ['log', '--oneline', '-n', '41', `HEAD..${branch}`],
		diff: ['diff', '--stat', `HEAD...${branch}`],
	};
}

export function gitMergeAbortArgs(): GitArgv & { title: string; verify: string[] } {
	return {
		argv: ['merge', '--abort'],
		canonical: 'git merge --abort',
		operands: [],
		title: 'Abort the merge',
		verify: ['rev-parse', '-q', '--verify', 'MERGE_HEAD'],
	};
}

export function gitRebaseArgs(args: Record<string, unknown>): (GitArgv & { title: string; preview: string[] }) | { error: string } {
	const upstream = gitRefToken(args, 'upstream');
	if (typeof upstream !== 'string') return upstream ?? { error: 'Pass an upstream.' };
	const branch = gitRefToken(args, 'branch');
	if (typeof branch !== 'string' && branch !== null) return branch;
	const onto = gitRefToken(args, 'onto');
	if (typeof onto !== 'string' && onto !== null) return onto;
	const argv = ['rebase'];
	const canonical = ['git', 'rebase'];
	const operands: string[] = [];
	if (onto) {
		argv.push('--onto', onto);
		canonical.push('--onto', onto);
		operands.push(onto);
	}
	argv.push(upstream);
	canonical.push(upstream);
	operands.push(upstream);
	if (branch) {
		argv.push(branch);
		canonical.push(branch);
		operands.push(branch);
	}
	const tip = branch ?? 'HEAD';
	return {
		argv,
		canonical: canonical.join(' '),
		operands,
		title: `Rebase onto ${upstream}`,
		preview: ['log', '--oneline', '-n', '41', `${upstream}..${tip}`],
	};
}

export function gitRebaseContinueArgs(): GitArgv & { title: string } {
	return {
		argv: ['rebase', '--continue'],
		canonical: 'git rebase --continue',
		operands: [],
		title: 'Continue the rebase',
	};
}

export function gitRebaseAbortArgs(): GitArgv & { title: string } {
	return {
		argv: ['rebase', '--abort'],
		canonical: 'git rebase --abort',
		operands: [],
		title: 'Abort the rebase',
	};
}

export function gitRebaseSkipArgs(): GitArgv & { title: string } {
	return {
		argv: ['rebase', '--skip'],
		canonical: 'git rebase --skip',
		operands: [],
		title: 'Skip this rebase commit',
	};
}

export function gitCherryPickArgs(args: Record<string, unknown>): (GitArgv & { title: string; commit: string; preview: string[] }) | { error: string } {
	const commit = oneCommit(args);
	if (typeof commit !== 'string') return commit;
	return {
		argv: ['-c', 'commit.gpgsign=false', 'cherry-pick', '--no-edit', commit],
		canonical: `git cherry-pick --no-edit ${commit}`,
		operands: [commit],
		title: `Cherry-pick ${commit}`,
		commit,
		preview: ['show', '-s', '--format=medium', commit],
	};
}

export function gitCherryPickAbortArgs(): GitArgv & { title: string; verify: string[] } {
	return {
		argv: ['cherry-pick', '--abort'],
		canonical: 'git cherry-pick --abort',
		operands: [],
		title: 'Abort the cherry-pick',
		verify: ['rev-parse', '-q', '--verify', 'CHERRY_PICK_HEAD'],
	};
}

export function gitResetArgs(args: Record<string, unknown>): (GitArgv & { title: string; mode: 'soft' | 'mixed' | 'hard'; to: string; sentence: string; log: string[]; diff: string[] | null }) | { error: string } {
	const paths = resetPaths(args);
	if (paths) return { error: paths };
	const to = gitRefToken(args, 'to');
	if (typeof to !== 'string') return to ?? { error: 'Pass a commit.' };
	const mode = gitResetMode(args);
	if (typeof mode !== 'string') return mode;
	return {
		argv: ['reset', `--${mode}`, to],
		canonical: `git reset --${mode} ${to}`,
		operands: [to],
		title: `Reset ${mode} to ${to}`,
		mode,
		to,
		sentence: resetSentence(mode, to),
		log: ['log', '--oneline', '-n', '41', `${to}..HEAD`],
		diff: mode === 'hard' ? ['diff', '--stat'] : null,
	};
}

function resetPaths(args: Record<string, unknown>): string | null {
	const value = args.paths;
	if (value === undefined || value === null) return null;
	if (typeof value === 'string') return value.trim() ? 'Paths belong on git_unstage or git_restore.' : null;
	if (!Array.isArray(value)) return 'Paths belong on git_unstage or git_restore.';
	for (const item of value) {
		if (typeof item !== 'string' || item.trim() !== '') return 'Paths belong on git_unstage or git_restore.';
	}
	return null;
}

function gitResetMode(args: Record<string, unknown>): 'soft' | 'mixed' | 'hard' | { error: string } {
	const value = args.mode;
	if (value === undefined || value === null) return { error: 'Pass a mode.' };
	if (typeof value !== 'string') return { error: 'Pass mode as text.' };
	const text = value.trim();
	if (!text) return { error: 'Pass a mode.' };
	if (text !== 'soft' && text !== 'mixed' && text !== 'hard') return { error: 'Pass soft, mixed, or hard.' };
	return text;
}

function resetSentence(mode: 'soft' | 'mixed' | 'hard', to: string): string {
	if (mode === 'soft') return `This moves the branch to ${to} and keeps the index and the work tree. Those commits leave the branch. They can remain in the reflog until Git prunes them.`;
	if (mode === 'mixed') return `This moves the branch to ${to} and unstages. The work tree files stay. Those commits leave the branch.`;
	return `This moves the branch to ${to} and discards staged and unstaged changes. Undo does not bring them back.`;
}

export interface GitCleanPlan {
	directories: boolean;
	ignored: boolean;
	paths: string[];
	dry: string[];
	write: GitArgv;
}

export function gitCleanArgs(args: Record<string, unknown>): GitCleanPlan | { error: string } {
	const directories = gitFlag(args, 'directories', false);
	if (typeof directories !== 'boolean') return directories;
	const ignored = gitFlag(args, 'ignored', false);
	if (typeof ignored !== 'boolean') return ignored;
	const paths = gitPaths(args);
	if ('error' in paths) return paths;
	return {
		directories,
		ignored,
		paths: paths.paths,
		dry: gitCleanArgv(directories, ignored, '-n', paths.paths),
		write: gitCleanWrite(directories, ignored, paths.paths),
	};
}

export function gitCleanWrite(directories: boolean, ignored: boolean, paths: readonly string[]): GitArgv {
	const canonical = ['git', 'clean', '-f'];
	if (directories) canonical.push('-d');
	if (ignored) canonical.push('-x');
	if (paths.length > 0) canonical.push('--', ...paths);
	return {
		argv: gitCleanArgv(directories, ignored, '-f', paths),
		canonical: canonical.join(' '),
		operands: [...paths],
	};
}

function gitCleanArgv(directories: boolean, ignored: boolean, mode: '-n' | '-f', paths: readonly string[]): string[] {
	const argv = ['-c', 'core.quotepath=false', 'clean', mode];
	if (directories) argv.push('-d');
	if (ignored) argv.push('-x');
	if (paths.length > 0) argv.push('--', ...paths);
	return argv;
}

export function parseCleanDryRun(stdout: string): { paths: string[] } | { error: string } {
	const paths: string[] = [];
	for (const line of stdout.split(/\r?\n/)) {
		if (line.length === 0) continue;
		if (!line.startsWith('Would remove ')) return { error: 'Decaf could not read the clean list.' };
		const parsed = cleanPath(line.slice('Would remove '.length));
		if (!parsed) return { error: 'Decaf could not read the clean list.' };
		paths.push(parsed);
	}
	if (paths.length > PATH_LIMIT) return { error: 'That clean would delete more than 40 paths. Pass paths.' };
	if (paths.length === 0) return { error: 'There is nothing to clean.' };
	return { paths };
}

function cleanPath(text: string): string | null {
	if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) return unquoteGitC(text.slice(1, -1));
	return text;
}

function unquoteGitC(text: string): string | null {
	let out = '';
	for (let index = 0; index < text.length; index++) {
		const ch = text[index] ?? '';
		if (ch !== '\\') {
			out += ch;
			continue;
		}
		const next = text[++index];
		if (next === undefined) return null;
		if (next === '\\' || next === '"') {
			out += next;
			continue;
		}
		if (next === 'n') {
			out += '\n';
			continue;
		}
		if (next === 't') {
			out += '\t';
			continue;
		}
		if (next === 'r') {
			out += '\r';
			continue;
		}
		if (next === 'a' || next === 'b' || next === 'f' || next === 'v') {
			out += next === 'a' ? '\u0007' : next === 'b' ? '\b' : next === 'f' ? '\f' : '\v';
			continue;
		}
		if (next < '0' || next > '7') return null;
		let octal = next;
		for (let extra = 0; extra < 2; extra++) {
			const digit = text[index + 1];
			if (digit === undefined || digit < '0' || digit > '7') break;
			octal += digit;
			index++;
		}
		out += String.fromCharCode(Number.parseInt(octal, 8));
	}
	return out;
}

export function gitRevertAbortArgs(): GitArgv & { title: string; verify: string[] } {
	return {
		argv: ['revert', '--abort'],
		canonical: 'git revert --abort',
		operands: [],
		title: 'Abort the revert',
		verify: ['rev-parse', '-q', '--verify', 'REVERT_HEAD'],
	};
}

export function gitRevertArgs(args: Record<string, unknown>): (GitArgv & { title: string; commit: string; preview: string[] }) | { error: string } {
	const commit = oneCommit(args);
	if (typeof commit !== 'string') return commit;
	return {
		argv: ['-c', 'commit.gpgsign=false', 'revert', '--no-edit', commit],
		canonical: `git revert --no-edit ${commit}`,
		operands: [commit],
		title: `Revert ${commit}`,
		commit,
		preview: ['show', '-s', '--format=medium', commit],
	};
}

function oneCommit(args: Record<string, unknown>): string | { error: string } {
	const commit = gitRefToken(args, 'commit');
	if (typeof commit !== 'string') return commit ?? { error: 'Pass a commit.' };
	if (commit.includes('..')) return { error: 'Pass one commit, not a range.' };
	return commit;
}

function gitRefToken(args: Record<string, unknown>, key: string): string | null | { error: string } {
	const value = args[key];
	if (value === undefined || value === null) return null;
	if (typeof value !== 'string') return { error: `Pass ${key} as text.` };
	const text = value.trim();
	if (!text) return null;
	const problem = tokenProblem(text);
	if (problem) return { error: problem };
	if (text.includes(' ')) return { error: 'That name cannot contain a space.' };
	return text;
}

function gitTagName(args: Record<string, unknown>): string | { error: string } {
	const value = args.name;
	if (typeof value !== 'string' || value.trim() === '') return { error: 'Pass a tag name.' };
	const text = value.trim();
	const problem = tokenProblem(text);
	if (problem) return { error: problem };
	if (text.includes(' ')) return { error: 'That name cannot contain a space.' };
	return text;
}

function gitStashRef(args: Record<string, unknown>): string | { error: string } {
	const value = args.stash;
	if (value === undefined || value === null) return 'stash@{0}';
	if (typeof value !== 'string') return { error: 'Pass a stash as stash@{n}.' };
	const text = value.trim();
	if (!text) return 'stash@{0}';
	if (!/^stash@\{\d+\}$/.test(text)) return { error: 'Pass a stash as stash@{n}.' };
	return text;
}

function gitOptionalMessage(args: Record<string, unknown>): string | null | { error: string } {
	const value = args.message;
	if (value === undefined || value === null) return null;
	if (typeof value !== 'string') return { error: 'Pass a message.' };
	if (value.length > MESSAGE_LIMIT) return { error: 'That message is too long.' };
	if (value.includes('\0')) return { error: 'That message cannot contain a null.' };
	const text = value.trim();
	if (!text) return null;
	if (text.startsWith('-')) return { error: 'That message cannot start with a dash.' };
	return text;
}

export function upstreamRemote(short: string): string | null {
	const text = short.trim();
	const slash = text.indexOf('/');
	if (slash <= 0) return null;
	const name = text.slice(0, slash);
	if (!name || name.includes(':') || name.startsWith('-')) return null;
	return name;
}

export function listedOrigin(stdout: string): boolean {
	return stdout.split(/\r?\n/).some((line) => line.trim() === 'origin');
}

function gitNamedRemote(args: Record<string, unknown>, key: string): string | null | { error: string } {
	const value = args[key];
	if (value === undefined || value === null) return null;
	if (typeof value !== 'string') return { error: key === 'branch' ? 'Pass a branch.' : 'Pass a remote.' };
	const text = value.trim();
	if (!text) return null;
	const problem = tokenProblem(text);
	if (problem) return { error: problem };
	if (text.includes(' ')) return { error: 'That name cannot contain a space.' };
	if (text.includes(':')) return { error: 'That name cannot contain a colon.' };
	return text;
}

function gitRefspec(args: Record<string, unknown>): string | null | { error: string } {
	const value = args.refspec;
	if (value === undefined || value === null) return null;
	if (typeof value !== 'string') return { error: 'Pass a refspec as text.' };
	const text = value.trim();
	if (!text) return null;
	if (text.startsWith('+')) return { error: 'That refspec cannot start with +.' };
	if (text.includes(':')) return { error: 'That refspec cannot contain a colon.' };
	const problem = tokenProblem(text);
	if (problem) return { error: problem };
	return text;
}

function gitRemoteName(args: Record<string, unknown>): string | { error: string } {
	const value = args.name;
	if (typeof value !== 'string' || value.trim() === '') return { error: 'Pass a remote name.' };
	const text = value.trim();
	const problem = tokenProblem(text);
	if (problem) return { error: problem };
	if (text.includes(' ')) return { error: 'That name cannot contain a space.' };
	return text;
}

function gitRemoteUrl(args: Record<string, unknown>): string | { error: string } {
	const value = args.url;
	if (typeof value !== 'string' || value.trim() === '') return { error: 'Pass a URL.' };
	const text = value.trim();
	if (text.length > TOKEN_LIMIT) return { error: 'That URL is too long.' };
	if (text.includes('\0') || /[\r\n]/.test(text)) return { error: 'That URL cannot contain a new line.' };
	if (text.startsWith('-')) return { error: 'That URL cannot start with a dash.' };
	if (text.includes(' ')) return { error: 'That URL cannot contain a space.' };
	if (/^file:/i.test(text)) return { error: 'That URL cannot use the file scheme.' };
	const hierarchical = /^([a-zA-Z][a-zA-Z0-9+.-]*):\/\/(.*)$/.exec(text);
	if (hierarchical?.[1] && hierarchical[2] !== undefined) {
		const scheme = hierarchical[1].toLowerCase();
		if (scheme !== 'http' && scheme !== 'https' && scheme !== 'ssh' && scheme !== 'git') return { error: 'That URL scheme is not allowed.' };
		const rest = hierarchical[2];
		const slash = rest.indexOf('/');
		const authority = slash === -1 ? rest : rest.slice(0, slash);
		const at = authority.lastIndexOf('@');
		if (at >= 0 && authority.slice(0, at).includes(':')) return { error: 'That URL cannot contain a password.' };
		return text;
	}
	const scp = /^(?:([^@\s:/]+)@)?([^@\s:/]+):([^\\]+)$/.exec(text);
	if (scp?.[2] && scp[3]) {
		if (/^[a-zA-Z]$/.test(scp[2])) return { error: 'That URL scheme is not allowed.' };
		return text;
	}
	return { error: 'That URL scheme is not allowed.' };
}

export function gitBranchRenameArgs(args: Record<string, unknown>): (GitArgv & { title: string; from: string; to: string }) | { error: string } {
	const from = gitBranchName(args, 'from');
	if (typeof from !== 'string') return from;
	const to = gitBranchName(args, 'to');
	if (typeof to !== 'string') return to;
	return {
		argv: ['branch', '-m', '--', from, to],
		canonical: `git branch -m ${from} ${to}`,
		operands: [from, to],
		title: `Rename branch ${from}`,
		from,
		to,
	};
}

export function gitSwitchTrackArgs(args: Record<string, unknown>): (GitArgv & { title: string }) | { error: string } {
	const branch = gitBranchName(args, 'branch');
	if (typeof branch !== 'string') return branch;
	return {
		argv: ['switch', '--track', '--', branch],
		canonical: 'git switch --track',
		operands: [branch],
		title: `Switch to ${branch}`,
	};
}

export function gitBranchDeleteArgs(args: Record<string, unknown>): (GitArgv & { title: string; name: string; force: boolean; preview: string[] }) | { error: string } {
	const name = gitBranchName(args, 'name');
	if (typeof name !== 'string') return name;
	const force = gitFlag(args, 'force', false);
	if (typeof force !== 'boolean') return force;
	return {
		argv: ['branch', force ? '-D' : '-d', name],
		canonical: `git branch ${force ? '-D' : '-d'} ${name}`,
		operands: [name],
		title: `Delete branch ${name}`,
		name,
		force,
		preview: ['merge-base', '--is-ancestor', name, 'HEAD'],
	};
}

function gitMessage(args: Record<string, unknown>): string | { error: string } {
	const value = args.message;
	if (typeof value !== 'string') return { error: 'Pass a message.' };
	if (value.length > MESSAGE_LIMIT) return { error: 'That message is too long.' };
	if (value.includes('\0')) return { error: 'That message cannot contain a null.' };
	const text = value.trim();
	if (!text) return { error: 'Pass a message.' };
	if (text.startsWith('-')) return { error: 'That message cannot start with a dash.' };
	return text;
}

export function gitSearchTextMode(record: { legacy: boolean; versionControl: 'none' | 'git'; type?: 'vault' | 'code' | 'folder' }): 'legacy' | 'git' | 'walk' {
	if (record.legacy) return 'legacy';
	if (record.type === 'vault') return 'walk';
	if (record.versionControl === 'git') return 'git';
	return 'walk';
}

function gitQuery(args: Record<string, unknown>): string | { error: string } {
	const value = args.query;
	if (typeof value !== 'string' || value.trim() === '') return { error: 'Pass a query.' };
	const text = value.trim();
	const problem = tokenProblem(text);
	if (problem) return { error: problem };
	return text;
}

export function gitFile(args: Record<string, unknown>): string | { error: string } {
	const value = args.file;
	if (typeof value !== 'string' || value.trim() === '') return { error: 'Pass a file.' };
	const paths = gitPaths({ paths: [value] });
	if ('error' in paths) return paths.error === 'Pass a path.' ? { error: 'Pass a file.' } : paths;
	return paths.paths[0] ?? { error: 'Pass a file.' };
}

export function gitLimit(args: Record<string, unknown>, fallback: number): number | { error: string } {
	const value = args.max;
	if (value === undefined || value === null) return fallback;
	const number = typeof value === 'number' ? value : null;
	if (number === null || !Number.isInteger(number) || number < 1 || number > LIST_MAX) return { error: 'Pass a max from 1 to 100.' };
	return number;
}

export function gitFlag(args: Record<string, unknown>, key: string, fallback: boolean): boolean | { error: string } {
	const value = args[key];
	if (value === undefined || value === null) return fallback;
	if (typeof value === 'boolean') return value;
	return { error: `Pass ${key} as true or false.` };
}

export function gitOptionalToken(args: Record<string, unknown>, key: string): string | null | { error: string } {
	const value = args[key];
	if (value === undefined || value === null) return null;
	if (typeof value !== 'string') return { error: `Pass ${key} as text.` };
	const text = value.trim();
	if (!text) return null;
	const problem = tokenProblem(text);
	if (problem) return { error: problem };
	return text;
}

export function gitPaths(args: Record<string, unknown>): { paths: string[] } | { error: string } {
	const value = args.paths;
	if (value === undefined || value === null) return { paths: [] };
	if (typeof value === 'string') return onePathList([value]);
	if (!Array.isArray(value)) return { error: 'Pass paths as a list.' };
	return onePathList(value);
}

function onePathList(value: unknown[]): { paths: string[] } | { error: string } {
	if (value.length > PATH_LIMIT) return { error: 'Pass at most 40 paths.' };
	const paths: string[] = [];
	for (const item of value) {
		if (typeof item !== 'string') return { error: 'Pass paths as a list.' };
		const text = item.trim();
		const problem = pathProblem(text);
		if (problem) return { error: problem };
		paths.push(text);
	}
	return { paths };
}

function tokenProblem(text: string): string | null {
	if (text.length > TOKEN_LIMIT) return 'That name is too long.';
	if (text.includes('\0') || /[\r\n]/.test(text)) return 'That name cannot contain a new line.';
	if (text.startsWith('-')) return 'That name cannot start with a dash.';
	return null;
}

function pathProblem(text: string): string | null {
	if (!text) return 'Pass a path.';
	if (text.length > TOKEN_LIMIT) return 'That path is too long.';
	if (text.includes('\0') || /[\r\n]/.test(text)) return 'That path cannot contain a new line.';
	if (text.startsWith('-')) return 'That path cannot start with a dash.';
	if (text.startsWith('/') || text.startsWith('\\') || /^[A-Za-z]:/.test(text)) return 'That path must stay inside the repository.';
	const segments = text.split(/[\\/]+/);
	if (segments.some((segment) => segment.length === 0 || segment === '.' || segment === '..' || segment === '.git')) return 'That path cannot leave the repository.';
	return null;
}

export function gitClientPath(value: string): string | { error: string } {
	const text = value.trim();
	const problem = pathProblem(text);
	if (problem) return { error: problem };
	return text;
}

export function gitApplyArgs(cached: boolean, reverse: boolean): GitArgv {
	const argv = ['apply'];
	const canonical = ['git', 'apply'];
	if (cached) {
		argv.push('--cached');
		canonical.push('--cached');
	}
	if (reverse) {
		argv.push('--reverse');
		canonical.push('--reverse');
	}
	return { argv, canonical: canonical.join(' '), operands: [] };
}

export function gitCommitVariantArgs(kind: 'reword' | 'extend' | 'fixup' | 'squash', message: string, commit: string): GitArgv | { error: string } {
	if (kind === 'reword') {
		const text = message.trim();
		if (!text) return { error: 'Pass a message.' };
		if (text.startsWith('-')) return { error: 'That message cannot start with a dash.' };
		return {
			argv: ['-c', 'commit.gpgsign=false', 'commit', '--amend', '-m', text],
			canonical: 'git commit --amend',
			operands: [text],
		};
	}
	if (kind === 'extend') {
		return {
			argv: ['-c', 'commit.gpgsign=false', 'commit', '--amend', '--no-edit'],
			canonical: 'git commit --amend --no-edit',
			operands: [],
		};
	}
	const rev = commit.trim();
	if (!rev) return { error: 'Pass a commit.' };
	const problem = tokenProblem(rev);
	if (problem) return { error: problem };
	if (rev.includes('..')) return { error: 'Pass one commit, not a range.' };
	if (kind === 'fixup') {
		return {
			argv: ['-c', 'commit.gpgsign=false', 'commit', `--fixup=${rev}`],
			canonical: `git commit --fixup=${rev}`,
			operands: [rev],
		};
	}
	return {
		argv: ['-c', 'commit.gpgsign=false', 'commit', `--squash=${rev}`],
		canonical: `git commit --squash=${rev}`,
		operands: [rev],
	};
}

export function gitIgnoreArgs(file: string): GitArgv | { error: string } {
	const directory = file.endsWith('/');
	const path = gitClientPath(directory ? file.slice(0, -1) : file);
	if (typeof path !== 'string') return path;
	return { argv: ['check-ignore', '-q', '--', path], canonical: 'git check-ignore', operands: [path] };
}

export function gitBisectArgs(action: 'start' | 'good' | 'bad' | 'skip' | 'reset' | 'log', rev: string): GitArgv | { error: string } {
	if (action === 'start') return { argv: ['bisect', 'start'], canonical: 'git bisect start', operands: [] };
	if (action === 'reset') return { argv: ['bisect', 'reset'], canonical: 'git bisect reset', operands: [] };
	if (action === 'log') return { argv: ['bisect', 'log'], canonical: 'git bisect log', operands: [] };
	if (action === 'skip' && !rev.trim()) return { argv: ['bisect', 'skip'], canonical: 'git bisect skip', operands: [] };
	const token = rev.trim();
	if (token) {
		const problem = tokenProblem(token);
		if (problem) return { error: problem };
	}
	if (action === 'good') {
		return token
			? { argv: ['bisect', 'good', token], canonical: 'git bisect good', operands: [token] }
			: { argv: ['bisect', 'good'], canonical: 'git bisect good', operands: [] };
	}
	if (action === 'bad') {
		return token
			? { argv: ['bisect', 'bad', token], canonical: 'git bisect bad', operands: [token] }
			: { argv: ['bisect', 'bad'], canonical: 'git bisect bad', operands: [] };
	}
	return { argv: ['bisect', 'skip', token], canonical: 'git bisect skip', operands: [token] };
}

export function gitSubmoduleArgs(action: 'status' | 'init' | 'update' | 'sync', path: string): GitArgv | { error: string } {
	if (action === 'status') return { argv: ['submodule', 'status'], canonical: 'git submodule status', operands: [] };
	const argv = ['submodule', action];
	const canonical = ['git', 'submodule', action];
	const operands: string[] = [];
	if (path.trim()) {
		const checked = gitClientPath(path);
		if (typeof checked !== 'string') return checked;
		argv.push('--', checked);
		operands.push(checked);
	}
	return { argv, canonical: canonical.join(' '), operands };
}

export function gitWorktreeArgs(action: 'list' | 'add' | 'remove' | 'prune', folder: string, branch: string): GitArgv | { error: string } {
	if (action === 'list') return { argv: ['worktree', 'list'], canonical: 'git worktree list', operands: [] };
	if (action === 'prune') return { argv: ['worktree', 'prune'], canonical: 'git worktree prune', operands: [] };
	const target = folder.trim();
	if (!target) return { error: 'Pass a folder.' };
	if (target.includes('\0') || /[\r\n]/.test(target)) return { error: 'That path cannot contain a new line.' };
	if (action === 'remove') return { argv: ['worktree', 'remove', target], canonical: 'git worktree remove', operands: [target] };
	const argv = ['worktree', 'add', target];
	const operands = [target];
	if (branch.trim()) {
		const problem = tokenProblem(branch.trim());
		if (problem) return { error: problem };
		argv.push(branch.trim());
		operands.push(branch.trim());
	}
	return { argv, canonical: 'git worktree add', operands };
}

export function gitUntrackedDiffArgs(file: string): GitArgv | { error: string } {
	const path = gitClientPath(file);
	if (typeof path !== 'string') return path;
	return {
		argv: ['diff', '--no-index', '--', '/dev/null', path],
		canonical: 'git diff --no-index',
		operands: [path],
	};
}

export function gitRestoreHeadArgs(paths: readonly string[]): GitArgv | { error: string } {
	if (paths.length === 0) return { error: 'Pass paths.' };
	for (const item of paths) {
		const checked = gitClientPath(item);
		if (typeof checked !== 'string') return checked;
	}
	return {
		argv: ['restore', '--source=HEAD', '--staged', '--worktree', '--', ...paths],
		canonical: 'git restore --source=HEAD --staged --worktree',
		operands: [...paths],
	};
}

export function gitMvArgs(from: string, to: string): GitArgv | { error: string } {
	const source = gitClientPath(from);
	if (typeof source !== 'string') return source;
	const dest = gitClientPath(to);
	if (typeof dest !== 'string') return dest;
	return {
		argv: ['mv', '--', source, dest],
		canonical: 'git mv',
		operands: [source, dest],
	};
}

export function gitRmArgs(file: string): GitArgv | { error: string } {
	const checked = gitClientPath(file);
	if (typeof checked !== 'string') return checked;
	return {
		argv: ['rm', '--', checked],
		canonical: 'git rm',
		operands: [checked],
	};
}
