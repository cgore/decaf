// Builds and reads a commit log. Nothing here talks to Obsidian or runs Git.

export type GitClientInnerTab = 'status' | 'log' | 'rest';

export type GitLogKind =
	| 'current'
	| 'head'
	| 'related'
	| 'other'
	| 'local'
	| 'all-branches'
	| 'all'
	| 'reflog-objects'
	| 'matching-branches'
	| 'matching-tags'
	| 'merged'
	| 'reflog-current'
	| 'reflog-other'
	| 'reflog-head'
	| 'wip-index'
	| 'wip-worktree'
	| 'shortlog'
	| 'cherry';

export type GitLogFindKind = 'containing' | 'paths' | 'changes';
export type GitLogFindField = 'all' | 'headline' | 'comment' | 'author' | 'committer';
export type GitLogOrder = 'default' | 'topo' | 'author-date' | 'date';
export type GitLogMerges = 'all' | 'only' | 'omit';
export type GitLogLimitChange = 'double' | 'half' | 'toggle';
export type GitLogRefKind = 'head' | 'local' | 'remote' | 'tag' | 'other';

export const GIT_LOG_SPLIT_DEFAULT = 0.5;

export function gitLogSplitShare(value: number): number {
	if (!Number.isFinite(value)) return GIT_LOG_SPLIT_DEFAULT;
	return Math.min(0.8, Math.max(0.2, value));
}

export const GIT_CLIENT_TABS: { id: GitClientInnerTab; label: string }[] = [
	{ id: 'status', label: 'Status' },
	{ id: 'log', label: 'Log' },
	{ id: 'rest', label: 'The Rest' },
];

export const GIT_LOG_KINDS: { id: GitLogKind; label: string }[] = [
	{ id: 'current', label: 'Current branch' },
	{ id: 'head', label: 'HEAD' },
	{ id: 'related', label: 'Related' },
	{ id: 'other', label: 'Other revisions' },
	{ id: 'local', label: 'Local branches' },
	{ id: 'all-branches', label: 'All branches' },
	{ id: 'all', label: 'All references' },
	{ id: 'reflog-objects', label: 'Reflog objects' },
	{ id: 'matching-branches', label: 'Matching branches' },
	{ id: 'matching-tags', label: 'Matching tags' },
	{ id: 'merged', label: 'Merged' },
	{ id: 'reflog-current', label: 'Reflog current' },
	{ id: 'reflog-other', label: 'Reflog other' },
	{ id: 'reflog-head', label: 'Reflog HEAD' },
	{ id: 'wip-index', label: 'WIP index' },
	{ id: 'wip-worktree', label: 'WIP worktree' },
	{ id: 'shortlog', label: 'Shortlog' },
	{ id: 'cherry', label: 'Cherry' },
];

export const GIT_LOG_DEFAULT_LIMIT = 256;
export const GIT_LOG_FORMAT = '%x1e%H%x1f%h%x1f%P%x1f%an%x1f%ae%x1f%aI%x1f%cn%x1f%ce%x1f%cI%x1f%s%x1f%D%x1f%G?%x1f%GS%x1f%N';

export interface GitLogQuery {
	kind: GitLogKind;
	revs: string;
	pattern: string;
	mergedCommit: string;
	mergedInto: string;
	cherryHead: string;
	cherryUpstream: string;
	file: string;
	limit: number;
	author: string;
	since: string;
	until: string;
	grep: string;
	pickaxe: string;
	occurrences: string;
	trace: string;
	traceFile: string;
	ignoreCase: boolean;
	invertGrep: boolean;
	merges: GitLogMerges;
	firstParent: boolean;
	simplifyDecoration: boolean;
	follow: boolean;
	sparse: boolean;
	dense: boolean;
	ancestryPath: boolean;
	fullHistory: boolean;
	simplifyMerges: boolean;
	order: GitLogOrder;
	reverse: boolean;
	graph: boolean;
	colorGraph: boolean;
	graphLanes: string;
	decorate: boolean;
	signatures: boolean;
	header: boolean;
	patch: boolean;
	stat: boolean;
	showAuthor: boolean;
	showDate: boolean;
	showHash: boolean;
	findKind: GitLogFindKind;
	findField: GitLogFindField;
	find: string;
	context: number;
	ignoreSpace: boolean;
}

export interface GitLogFacts {
	branch: string | null;
	previous: string | null;
	upstream: string | null;
	push: string | null;
	upup: string | null;
	wipIndex: string | null;
	wipWorktree: string | null;
	mergedRange: string | null;
	mergedFirstParent: boolean;
	head: string | null;
}

export interface GitLogRef {
	name: string;
	kind: GitLogRefKind;
	current: boolean;
}

export interface GitLogCommit {
	id: string;
	short: string;
	parents: string[];
	author: string;
	authorEmail: string;
	authorDate: string;
	committer: string;
	committerEmail: string;
	committerDate: string;
	subject: string;
	refs: GitLogRef[];
	signature: string;
	signer: string;
	notes: string;
	extra: string;
	head: boolean;
}

export interface GitLogRow {
	graph: string;
	commit: GitLogCommit | null;
}

export interface GitShortlogEntry {
	count: number;
	name: string;
	email: string;
}

export interface GitReflogEntry {
	id: string;
	short: string;
	selector: string;
	subject: string;
}

export interface GitCherryEntry {
	id: string;
	mark: '+' | '-';
	subject: string;
}

export interface GitLogArgv {
	argv: string[];
	canonical: string;
	operands: string[];
	command: 'log' | 'shortlog' | 'reflog' | 'cherry';
}

export function gitClientInnerTab(saved: unknown): GitClientInnerTab {
	if (saved === 'log' || saved === 'rest') return saved;
	return 'status';
}

export function gitStatusQuiet(snapshot: {
	bare: boolean;
	conflict: string | null;
	status: { conflicts: readonly unknown[]; untracked: readonly unknown[]; unstaged: readonly unknown[]; staged: readonly unknown[] };
	stashes: readonly unknown[];
	unpulled: readonly unknown[];
	unpushed: readonly unknown[];
}): boolean {
	if (snapshot.bare || snapshot.conflict) return false;
	return snapshot.status.conflicts.length === 0
		&& snapshot.status.untracked.length === 0
		&& snapshot.status.unstaged.length === 0
		&& snapshot.status.staged.length === 0
		&& snapshot.stashes.length === 0
		&& snapshot.unpulled.length === 0
		&& snapshot.unpushed.length === 0;
}

export function gitLogAllOpen(paths: readonly string[], open: ReadonlySet<string>): boolean {
	return paths.length > 0 && paths.every((path) => open.has(path));
}

export function gitLogDetailLead(text: string): string {
	const match = /^diff --git /m.exec(text);
	if (!match) return text.trimEnd();
	return text.slice(0, match.index).trimEnd();
}

export function emptyGitLogQuery(): GitLogQuery {
	return {
		kind: 'current',
		revs: '',
		pattern: '',
		mergedCommit: '',
		mergedInto: '',
		cherryHead: '',
		cherryUpstream: '',
		file: '',
		limit: GIT_LOG_DEFAULT_LIMIT,
		author: '',
		since: '',
		until: '',
		grep: '',
		pickaxe: '',
		occurrences: '',
		trace: '',
		traceFile: '',
		ignoreCase: false,
		invertGrep: false,
		merges: 'all',
		firstParent: false,
		simplifyDecoration: false,
		follow: false,
		sparse: false,
		dense: false,
		ancestryPath: false,
		fullHistory: false,
		simplifyMerges: false,
		order: 'default',
		reverse: false,
		graph: true,
		colorGraph: true,
		graphLanes: '',
		decorate: true,
		signatures: false,
		header: false,
		patch: false,
		stat: false,
		showAuthor: true,
		showDate: true,
		showHash: true,
		findKind: 'containing',
		findField: 'all',
		find: '',
		context: 3,
		ignoreSpace: false,
	};
}

export function emptyGitLogFacts(): GitLogFacts {
	return {
		branch: null,
		previous: null,
		upstream: null,
		push: null,
		upup: null,
		wipIndex: null,
		wipWorktree: null,
		mergedRange: null,
		mergedFirstParent: false,
		head: null,
	};
}

export function gitLogKinds(facts: GitLogFacts): { id: GitLogKind; label: string }[] {
	return GIT_LOG_KINDS.filter((kind) => {
		if (kind.id === 'wip-index') return Boolean(facts.wipIndex);
		if (kind.id === 'wip-worktree') return Boolean(facts.wipWorktree);
		return true;
	});
}

export function gitLogRelatedRevs(facts: GitLogFacts): string[] {
	const revs: string[] = [];
	const add = (value: string | null) => {
		if (value && !revs.includes(value)) revs.push(value);
	};
	if (facts.branch) {
		add(facts.branch);
		add(facts.push);
		add(facts.upstream);
		add(facts.upup);
	} else {
		add('HEAD');
		add(facts.previous);
		if (facts.previous) {
			add(facts.upstream);
			add(facts.push);
		}
	}
	return revs;
}

export function nextGitLogLimit(limit: number, change: GitLogLimitChange): number {
	if (change === 'toggle') return limit > 0 ? 0 : GIT_LOG_DEFAULT_LIMIT;
	if (limit <= 0) return GIT_LOG_DEFAULT_LIMIT;
	if (change === 'double') return limit * 2;
	return Math.max(1, Math.floor(limit / 2));
}

export function gitLogHeadGraph(graph: string): { before: string; after: string } | null {
	const star = graph.indexOf('*');
	if (star < 0) return null;
	return { before: graph.slice(0, star), after: graph.slice(star + 1) };
}

export function gitLogGraphWanted(query: GitLogQuery): boolean {
	if (!query.graph) return false;
	if (query.kind === 'shortlog' || query.kind === 'cherry' || query.kind.startsWith('reflog-')) return false;
	if (query.follow || query.pickaxe || query.occurrences || query.trace) return false;
	return true;
}

export function gitLogColorWanted(query: GitLogQuery): boolean {
	if (!query.colorGraph || !gitLogGraphWanted(query)) return false;
	if (query.limit <= 0 || query.limit > GIT_LOG_DEFAULT_LIMIT) return false;
	return true;
}

export function gitLogSignaturesWanted(query: GitLogQuery): boolean {
	if (!query.signatures) return false;
	if (query.limit <= 0 || query.limit > GIT_LOG_DEFAULT_LIMIT) return false;
	return true;
}

export function buildGitLogArgv(query: GitLogQuery, facts: GitLogFacts): GitLogArgv | { error: string } {
	if (query.kind === 'shortlog') return buildShortlog(query, facts);
	if (query.kind === 'cherry') return buildCherry(query, facts);
	if (query.kind === 'reflog-current' || query.kind === 'reflog-other' || query.kind === 'reflog-head') return buildReflog(query, facts);
	return buildLog(query, facts);
}

export function parseGitLogOutput(stdout: string, head: string | null, currentBranch: string | null = null): GitLogRow[] {
	const rows: GitLogRow[] = [];
	let current: GitLogCommit | null = null;
	let pending: string[] = [];
	for (const raw of stdout.split(/\r?\n/)) {
		const mark = raw.indexOf('\x1e');
		if (mark >= 0) {
			const commit = parseCommitRecord(raw.slice(mark + 1), head, currentBranch);
			if (pending.length > 0) commit.extra = pending.join('\n');
			pending = [];
			current = commit;
			rows.push({ graph: raw.slice(0, mark), commit });
			continue;
		}
		if (!raw) continue;
		if (isGraphLine(raw)) {
			rows.push({ graph: raw, commit: null });
			continue;
		}
		if (current) current.extra = current.extra ? `${current.extra}\n${raw}` : raw;
		else pending.push(raw);
	}
	return rows;
}

export function parseGitShortlog(stdout: string): GitShortlogEntry[] {
	const entries: GitShortlogEntry[] = [];
	for (const line of stdout.split(/\r?\n/)) {
		const match = line.match(/^\s*(\d+)\s+(.*?)(?:\s+<([^>]*)>)?\s*$/);
		if (!match?.[1] || match[2] === undefined) continue;
		entries.push({ count: Number(match[1]), name: match[2].trim(), email: match[3] ?? '' });
	}
	return entries;
}

export function parseGitReflog(stdout: string): GitReflogEntry[] {
	const entries: GitReflogEntry[] = [];
	for (const line of stdout.split(/\r?\n/)) {
		if (!line.trim()) continue;
		const match = line.match(/^([0-9a-f]+)\s+(\S+)\s+(.*)$/i);
		if (!match?.[1] || !match[2]) continue;
		entries.push({
			id: match[1],
			short: match[1].slice(0, 7),
			selector: match[2],
			subject: match[3] ?? '',
		});
	}
	return entries;
}

export function parseGitCherry(stdout: string): GitCherryEntry[] {
	const entries: GitCherryEntry[] = [];
	for (const line of stdout.split(/\r?\n/)) {
		const match = line.match(/^([+-])\s+([0-9a-f]+)\s+(.*)$/i);
		if (!match?.[1] || !match[2]) continue;
		entries.push({
			mark: match[1] === '-' ? '-' : '+',
			id: match[2],
			subject: match[3] ?? '',
		});
	}
	return entries;
}

export function parseGitLogRefs(text: string, currentBranch: string | null): GitLogRef[] {
	if (!text.trim()) return [];
	return text.split(',').map((part) => part.trim()).filter((part) => part.length > 0).map((part) => {
		const arrow = part.match(/^HEAD -> (.+)$/);
		if (arrow?.[1]) return { name: arrow[1], kind: 'local', current: true };
		if (part === 'HEAD') return { name: 'HEAD', kind: 'head', current: true };
		if (part.startsWith('tag: ')) return { name: part.slice(5), kind: 'tag', current: false };
		const remote = part.includes('/');
		return {
			name: part,
			kind: remote ? 'remote' : 'local',
			current: Boolean(currentBranch && part === currentBranch),
		};
	});
}

export function gitLogFindMatches(commits: readonly GitLogCommit[], query: GitLogQuery, pathHits: ReadonlySet<string> | null): string[] {
	const needle = query.find.trim();
	if (!needle) return [];
	if (query.findKind === 'paths' || query.findKind === 'changes') {
		if (!pathHits) return [];
		return commits.filter((commit) => pathHits.has(commit.id) || pathHits.has(commit.short)).map((commit) => commit.id);
	}
	const ignore = query.ignoreCase;
	const text = ignore ? needle.toLowerCase() : needle;
	return commits.filter((commit) => gitLogCommitContains(commit, text, query.findField, ignore)).map((commit) => commit.id);
}

export function gitLogJump(commits: readonly GitLogCommit[], rev: string): GitLogCommit | null {
	const needle = rev.trim().toLowerCase();
	if (!needle) return null;
	return commits.find((commit) => {
		if (commit.id.toLowerCase() === needle || commit.short.toLowerCase() === needle) return true;
		if (commit.id.toLowerCase().startsWith(needle) || commit.short.toLowerCase().startsWith(needle)) return true;
		return commit.refs.some((ref) => ref.name.toLowerCase() === needle);
	}) ?? null;
}

export function gitLogParent(commit: GitLogCommit, index = 0): string | null {
	return commit.parents[index] ?? null;
}

export function gitLogChildren(commits: readonly GitLogCommit[], id: string): GitLogCommit[] {
	return commits.filter((commit) => commit.parents.includes(id));
}

export function formatGitLogAge(iso: string, now = Date.now()): string {
	const then = Date.parse(iso);
	if (!Number.isFinite(then)) return '';
	const seconds = Math.max(0, Math.round((now - then) / 1000));
	if (seconds < 60) return `${seconds}s`;
	const minutes = Math.round(seconds / 60);
	if (minutes < 60) return `${minutes}m`;
	const hours = Math.round(minutes / 60);
	if (hours < 48) return `${hours}h`;
	const days = Math.round(hours / 24);
	if (days < 14) return `${days}d`;
	const weeks = Math.round(days / 7);
	if (weeks < 10) return `${weeks}w`;
	const months = Math.round(days / 30);
	if (months < 18) return `${months}mo`;
	return `${Math.round(days / 365)}y`;
}

export function gitLogRevProblem(text: string): string | null {
	const value = text.trim();
	if (!value) return 'Pass a revision.';
	if (value.length > 1024) return 'That name is too long.';
	if (value.includes('\0') || /[\r\n]/.test(value)) return 'That name cannot contain a new line.';
	if (value.startsWith('-')) return 'That name cannot start with a dash.';
	return null;
}

export function gitLogPathProblem(text: string): string | null {
	const value = text.trim();
	if (!value) return 'Pass a path.';
	if (value.length > 1024) return 'That path is too long.';
	if (value.includes('\0') || /[\r\n]/.test(value)) return 'That path cannot contain a new line.';
	if (value.startsWith('-')) return 'That path cannot start with a dash.';
	if (value.startsWith('/') || value.startsWith('\\') || /^[A-Za-z]:/.test(value)) return 'That path must stay inside the repository.';
	const segments = value.split(/[\\/]+/);
	if (segments.some((segment) => segment.length === 0 || segment === '.' || segment === '..' || segment === '.git')) return 'That path cannot leave the repository.';
	return null;
}

function buildLog(query: GitLogQuery, facts: GitLogFacts): GitLogArgv | { error: string } {
	const revs = logRevs(query, facts);
	if ('error' in revs) return revs;
	const paths = logPaths(query);
	if ('error' in paths) return paths;
	const argv = ['log'];
	const operands = [...revs.revs, ...paths];
	if (query.limit > 0) argv.push('-n', String(query.limit));
	if (gitLogGraphWanted(query)) argv.push('--graph');
	if (query.decorate) argv.push('--decorate=short');
	if (gitLogSignaturesWanted(query)) argv.push('--show-signature');
	if (query.stat) argv.push('--stat');
	if (query.patch) argv.push('--patch');
	if (query.author.trim()) argv.push(`--author=${query.author.trim()}`);
	if (query.since.trim()) argv.push(`--since=${query.since.trim()}`);
	if (query.until.trim()) argv.push(`--until=${query.until.trim()}`);
	if (query.grep.trim()) argv.push(`--grep=${query.grep.trim()}`);
	if (query.ignoreCase) argv.push('--regexp-ignore-case');
	if (query.invertGrep) argv.push('--invert-grep');
	if (query.pickaxe.trim()) argv.push('-G', query.pickaxe.trim());
	if (query.occurrences.trim()) argv.push('-S', query.occurrences.trim());
	if (query.trace.trim()) {
		const file = (query.traceFile || query.file).trim();
		const pathProblem = gitLogPathProblem(file);
		if (pathProblem) return { error: pathProblem };
		argv.push(`-L${query.trace.trim()}:${file}`);
	}
	if (query.merges === 'only') argv.push('--merges');
	if (query.merges === 'omit') argv.push('--no-merges');
	if (query.firstParent || facts.mergedFirstParent && query.kind === 'merged') argv.push('--first-parent');
	if (query.simplifyDecoration) argv.push('--simplify-by-decoration');
	if (query.follow && paths.length === 1) argv.push('--follow');
	if (query.sparse) argv.push('--sparse');
	if (query.dense) argv.push('--dense');
	if (query.ancestryPath) argv.push('--ancestry-path');
	if (query.fullHistory) argv.push('--full-history');
	if (query.simplifyMerges) argv.push('--simplify-merges');
	if (query.order === 'topo') argv.push('--topo-order');
	if (query.order === 'author-date') argv.push('--author-date-order');
	if (query.order === 'date') argv.push('--date-order');
	if (query.reverse) argv.push('--reverse');
	if (query.graphLanes.trim()) {
		if (!/^\d+$/.test(query.graphLanes.trim())) return { error: 'Pass graph lanes as a number.' };
		argv.push(`--graph-lane-limit=${query.graphLanes.trim()}`);
	}
	argv.push(`--format=${GIT_LOG_FORMAT}`);
	argv.push(...revs.revs);
	if (paths.length > 0) argv.push('--', ...paths);
	return { argv, canonical: 'git log', operands, command: 'log' };
}

function buildShortlog(query: GitLogQuery, facts: GitLogFacts): GitLogArgv | { error: string } {
	const revs = logRevs({ ...query, kind: query.revs.trim() ? 'other' : 'current' }, facts);
	if ('error' in revs) return revs;
	const argv = ['shortlog', '-sne'];
	if (query.limit > 0) argv.push('-n', String(query.limit));
	argv.push(...revs.revs);
	return { argv, canonical: 'git shortlog', operands: revs.revs, command: 'shortlog' };
}

function buildCherry(query: GitLogQuery, facts: GitLogFacts): GitLogArgv | { error: string } {
	const head = query.cherryHead.trim() || facts.branch || 'HEAD';
	const upstream = query.cherryUpstream.trim() || facts.upstream || '';
	const headProblem = gitLogRevProblem(head);
	if (headProblem) return { error: headProblem };
	if (!upstream) return { error: 'Pass an upstream.' };
	const upstreamProblem = gitLogRevProblem(upstream);
	if (upstreamProblem) return { error: upstreamProblem };
	return {
		argv: ['cherry', '-v', '--abbrev=7', upstream, head],
		canonical: 'git cherry',
		operands: [upstream, head],
		command: 'cherry',
	};
}

function buildReflog(query: GitLogQuery, facts: GitLogFacts): GitLogArgv | { error: string } {
	let rev = 'HEAD';
	if (query.kind === 'reflog-current') rev = facts.branch || 'HEAD';
	if (query.kind === 'reflog-other') {
		rev = query.revs.trim();
		const problem = gitLogRevProblem(rev);
		if (problem) return { error: problem };
	}
	const argv = ['reflog', 'show', '--format=%H %gd %gs'];
	if (query.limit > 0) argv.push('-n', String(query.limit));
	argv.push(rev);
	return { argv, canonical: 'git reflog', operands: [rev], command: 'reflog' };
}

function logRevs(query: GitLogQuery, facts: GitLogFacts): { revs: string[] } | { error: string } {
	if (query.kind === 'current') return { revs: [facts.branch || 'HEAD'] };
	if (query.kind === 'head') return { revs: ['HEAD'] };
	if (query.kind === 'related') {
		const revs = gitLogRelatedRevs(facts);
		return { revs: revs.length > 0 ? revs : ['HEAD'] };
	}
	if (query.kind === 'other') {
		const revs = query.revs.split(/\s+/).map((part) => part.trim()).filter((part) => part.length > 0);
		if (revs.length === 0) return { error: 'Pass one or more revisions.' };
		for (const rev of revs) {
			const problem = gitLogRevProblem(rev);
			if (problem) return { error: problem };
		}
		return { revs };
	}
	if (query.kind === 'local') return { revs: facts.branch ? ['--branches'] : ['HEAD', '--branches'] };
	if (query.kind === 'all-branches') return { revs: facts.branch ? ['--branches', '--remotes'] : ['HEAD', '--branches', '--remotes'] };
	if (query.kind === 'all') return { revs: ['--all'] };
	if (query.kind === 'reflog-objects') return { revs: ['--reflog'] };
	if (query.kind === 'matching-branches') {
		const pattern = query.pattern.trim();
		if (!pattern) return { error: 'Pass a branch pattern.' };
		if (pattern.startsWith('-') || /[\r\n\0]/.test(pattern)) return { error: 'That pattern cannot be used.' };
		return { revs: ['HEAD', `--branches=${pattern}`] };
	}
	if (query.kind === 'matching-tags') {
		const pattern = query.pattern.trim();
		if (!pattern) return { error: 'Pass a tag pattern.' };
		if (pattern.startsWith('-') || /[\r\n\0]/.test(pattern)) return { error: 'That pattern cannot be used.' };
		return { revs: ['HEAD', `--tags=${pattern}`] };
	}
	if (query.kind === 'merged') {
		if (!facts.mergedRange) return { error: 'Pass the commit and the branch it merged into.' };
		return { revs: [facts.mergedRange] };
	}
	if (query.kind === 'wip-index') {
		if (!facts.wipIndex) return { error: 'This branch has no index WIP ref.' };
		return { revs: [facts.wipIndex] };
	}
	if (query.kind === 'wip-worktree') {
		if (!facts.wipWorktree) return { error: 'This branch has no worktree WIP ref.' };
		return { revs: [facts.wipWorktree] };
	}
	return { revs: [facts.branch || 'HEAD'] };
}

function logPaths(query: GitLogQuery): string[] | { error: string } {
	const file = query.file.trim();
	if (!file) return [];
	const problem = gitLogPathProblem(file);
	if (problem) return { error: problem };
	return [file];
}

function parseCommitRecord(record: string, head: string | null, currentBranch: string | null): GitLogCommit {
	const fields = record.split('\x1f');
	const id = fields[0] ?? '';
	const refs = parseGitLogRefs(fields[10] ?? '', currentBranch);
	return {
		id,
		short: fields[1] || id.slice(0, 7),
		parents: (fields[2] ?? '').split(/\s+/).filter((part) => part.length > 0),
		author: fields[3] ?? '',
		authorEmail: fields[4] ?? '',
		authorDate: fields[5] ?? '',
		committer: fields[6] ?? '',
		committerEmail: fields[7] ?? '',
		committerDate: fields[8] ?? '',
		subject: fields[9] ?? '',
		refs,
		signature: fields[11] ?? '',
		signer: fields[12] ?? '',
		notes: fields[13] ?? '',
		extra: '',
		head: Boolean(head && (id === head || id.startsWith(head) || head.startsWith(id))),
	};
}

function isGraphLine(line: string): boolean {
	return /^[\s|\\/*._]+$/.test(line);
}

function gitLogCommitContains(commit: GitLogCommit, needle: string, field: GitLogFindField, ignore: boolean): boolean {
	const values: string[] = [];
	if (field === 'all' || field === 'headline') values.push(commit.subject);
	if (field === 'all' || field === 'comment') values.push(commit.extra);
	if (field === 'all' || field === 'author') values.push(commit.author, commit.authorEmail);
	if (field === 'all' || field === 'committer') values.push(commit.committer, commit.committerEmail);
	if (field === 'all') values.push(commit.id, commit.short, ...commit.refs.map((ref) => ref.name));
	return values.some((value) => (ignore ? value.toLowerCase() : value).includes(needle));
}
