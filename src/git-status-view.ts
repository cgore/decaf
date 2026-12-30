// Turns porcelain status and a unified diff into the sections the root tab draws.
// Nothing here talks to Obsidian or runs Git.

export type GitFileSection = 'conflict' | 'untracked' | 'unstaged' | 'staged';
export type GitFileAction = 'stage' | 'unstage' | 'discard' | 'ignore' | 'blame';
export type GitHunkAction = 'stage' | 'unstage' | 'discard';

export interface GitStatusHead {
	branch: string | null;
	detached: boolean;
	noCommits: boolean;
	upstream: string | null;
	ahead: number | null;
	behind: number | null;
	linked: boolean;
	bare: boolean;
}

export interface GitStatusFile {
	path: string;
	from: string | null;
	xy: string;
	section: GitFileSection;
}

export interface GitStatusView {
	head: GitStatusHead;
	conflicts: GitStatusFile[];
	untracked: GitStatusFile[];
	unstaged: GitStatusFile[];
	staged: GitStatusFile[];
}

export interface GitHeaderLine {
	label: string;
	name: string;
	detail: string;
	warning: boolean;
}

export interface GitHeaderFacts {
	noCommits: boolean;
	detached: boolean;
	branch: string | null;
	headHash: string | null;
	headSubject: string | null;
	upstreamRemote: string | null;
	upstreamMerge: string | null;
	upstreamName: string | null;
	upstreamSubject: string | null;
	upstreamExists: boolean;
	rebase: boolean;
	pushRemote: string | null;
	pushName: string | null;
	pushSubject: string | null;
	pushExists: boolean;
	pushRemoteExists: boolean;
	currentTag: string | null;
	currentTagCount: number;
	nextTag: string | null;
	nextTagCount: number;
}

export interface GitDiffHunk {
	header: string;
	oldStart: number;
	oldCount: number;
	newStart: number;
	newCount: number;
	lines: string[];
}

export interface GitDiffFile {
	oldPath: string;
	newPath: string;
	preamble: string[];
	hunks: GitDiffHunk[];
	binary: boolean;
}

const CONFLICT = new Set(['DD', 'AU', 'UD', 'UA', 'DU', 'AA', 'UU']);

export function parseGitStatus(stdout: string, linked: boolean, bare = false): GitStatusView {
	const lines = stdout.split(/\r?\n/).filter((line) => line.length > 0);
	const header = lines[0]?.startsWith('## ') ? lines[0].slice(3) : null;
	const files = header === null ? lines : lines.slice(1);
	const view: GitStatusView = {
		head: parseHead(header, linked, bare),
		conflicts: [],
		untracked: [],
		unstaged: [],
		staged: [],
	};
	if (bare) return view;
	for (const line of files) {
		const parsed = parseStatusLine(line);
		if (!parsed) continue;
		if (CONFLICT.has(parsed.xy)) {
			view.conflicts.push({ ...parsed, section: 'conflict' });
			continue;
		}
		if (parsed.xy === '??') {
			view.untracked.push({ ...parsed, section: 'untracked' });
			continue;
		}
		const index = parsed.xy[0] ?? ' ';
		const work = parsed.xy[1] ?? ' ';
		if (index !== ' ' && index !== '?') view.staged.push({ ...parsed, section: 'staged' });
		if (work !== ' ' && work !== '?') view.unstaged.push({ ...parsed, section: 'unstaged' });
	}
	return view;
}

export function fileRowActions(section: GitFileSection): GitFileAction[] {
	if (section === 'untracked') return ['stage', 'discard', 'ignore'];
	if (section === 'unstaged') return ['stage', 'discard', 'ignore', 'blame'];
	if (section === 'staged') return ['unstage', 'blame'];
	return ['blame'];
}

export function hunkActions(section: GitFileSection): GitHunkAction[] {
	if (section === 'unstaged' || section === 'untracked') return ['stage', 'discard'];
	if (section === 'staged') return ['unstage', 'discard'];
	return [];
}

export function checkedSetActions(section: GitFileSection): GitHunkAction[] {
	if (section === 'untracked' || section === 'unstaged') return ['stage', 'discard'];
	if (section === 'staged') return ['unstage', 'discard'];
	return [];
}

export function sectionToolbarActions(section: GitFileSection): GitFileAction[] {
	if (section === 'untracked') return ['stage', 'discard', 'ignore'];
	if (section === 'unstaged') return ['stage', 'discard', 'ignore', 'blame'];
	if (section === 'staged') return ['unstage', 'discard', 'blame'];
	return ['blame'];
}

export function gitSectionTargets(paths: readonly string[], checked: ReadonlySet<string>, section: GitFileSection): string[] {
	const chosen = paths.filter((path) => checked.has(`${section}:${path}`));
	return chosen.length > 0 ? chosen : [...paths];
}

export function gitSectionAllChecked(paths: readonly string[], checked: ReadonlySet<string>, section: GitFileSection): boolean {
	return paths.length > 0 && paths.every((path) => checked.has(`${section}:${path}`));
}

export type GitPathCheck = 'all' | 'some' | 'none';

export interface GitUntrackedEntry {
	name: string;
	path: string;
	kind: 'dir' | 'file';
	children: GitUntrackedEntry[];
	files: string[];
}

export function gitPathCheckState(paths: readonly string[], checked: ReadonlySet<string>, section: GitFileSection): GitPathCheck {
	if (paths.length === 0) return 'none';
	let count = 0;
	for (const path of paths) {
		if (checked.has(`${section}:${path}`)) count += 1;
	}
	if (count === 0) return 'none';
	if (count === paths.length) return 'all';
	return 'some';
}

export function gitUntrackedTree(paths: readonly string[]): GitUntrackedEntry[] {
	const root: GitUntrackedEntry = { name: '', path: '', kind: 'dir', children: [], files: [] };
	for (const raw of paths) {
		const path = raw.replace(/\\/g, '/').replace(/\/+$/, '');
		if (!path) continue;
		const parts = path.split('/').filter((part) => part.length > 0);
		if (parts.length === 0) continue;
		let node = root;
		root.files.push(path);
		for (let index = 0; index < parts.length; index += 1) {
			const name = parts[index] ?? '';
			const childPath = parts.slice(0, index + 1).join('/');
			const kind = index === parts.length - 1 ? 'file' : 'dir';
			let child = node.children.find((item) => item.name === name && item.kind === kind);
			if (!child) {
				child = { name, path: childPath, kind, children: [], files: [] };
				node.children.push(child);
			}
			child.files.push(path);
			node = child;
		}
	}
	sortUntracked(root);
	return root.children;
}

function sortUntracked(node: GitUntrackedEntry): void {
	node.children.sort((left, right) => {
		if (left.kind !== right.kind) return left.kind === 'dir' ? -1 : 1;
		return left.name.localeCompare(right.name);
	});
	for (const child of node.children) sortUntracked(child);
}

export function parseUnifiedDiff(text: string): GitDiffFile[] {
	const lines = text.split(/\r?\n/);
	const files: GitDiffFile[] = [];
	let current: GitDiffFile | null = null;
	let hunk: GitDiffHunk | null = null;
	const pushHunk = () => {
		if (current && hunk) current.hunks.push(hunk);
		hunk = null;
	};
	const pushFile = () => {
		pushHunk();
		if (current) files.push(current);
		current = null;
	};
	for (const line of lines) {
		if (line.startsWith('diff --git ')) {
			pushFile();
			const paths = diffGitPaths(line);
			current = { oldPath: paths.oldPath, newPath: paths.newPath, preamble: [line], hunks: [], binary: false };
			continue;
		}
		if (!current) continue;
		if (line.startsWith('@@ ')) {
			pushHunk();
			const parsed = parseHunkHeader(line);
			hunk = parsed ?? { header: line, oldStart: 0, oldCount: 0, newStart: 0, newCount: 0, lines: [] };
			continue;
		}
		if (hunk) {
			hunk.lines.push(line);
			continue;
		}
		current.preamble.push(line);
		if (line.startsWith('Binary files ') || line === 'GIT binary patch') current.binary = true;
		if (line.startsWith('--- ')) current.oldPath = stripDiffPath(line.slice(4), current.oldPath);
		if (line.startsWith('+++ ')) current.newPath = stripDiffPath(line.slice(4), current.newPath);
	}
	pushFile();
	return files;
}

export function gitDiffView(text: string): { lead: string; files: GitDiffFile[] } {
	const files = parseUnifiedDiff(text);
	if (files.length === 0) return { lead: text, files: [] };
	const lines = text.split(/\r?\n/);
	const at = lines.findIndex((line) => line.startsWith('diff --git '));
	return { lead: at > 0 ? lines.slice(0, at).join('\n') : '', files };
}

export function hunkPatch(file: GitDiffFile, hunk: GitDiffHunk): string {
	const body = [...file.preamble, hunk.header, ...hunk.lines];
	const text = body.join('\n');
	return text.endsWith('\n') ? text : `${text}\n`;
}

export function capDiffText(text: string, limit = 100_000): string {
	if (text.length <= limit) return text;
	return `${text.slice(0, limit)}The output was cut at 100000 characters.`;
}

export type GitDiffLineKind = 'add' | 'del' | 'hunk' | 'meta' | 'text';

export function gitDiffLineKind(line: string): GitDiffLineKind {
	if (line.startsWith('@@')) return 'hunk';
	if (line.startsWith('+++ ') || line === '+++' || line.startsWith('--- ') || line === '---') return 'meta';
	if (line.startsWith('+')) return 'add';
	if (line.startsWith('-')) return 'del';
	if (
		line.startsWith('diff --git ') ||
		line.startsWith('index ') ||
		line.startsWith('new file mode ') ||
		line.startsWith('deleted file mode ') ||
		line.startsWith('old mode ') ||
		line.startsWith('new mode ') ||
		line.startsWith('similarity index ') ||
		line.startsWith('dissimilarity index ') ||
		line.startsWith('rename from ') ||
		line.startsWith('rename to ') ||
		line.startsWith('copy from ') ||
		line.startsWith('copy to ') ||
		line.startsWith('Binary files ') ||
		line === 'GIT binary patch' ||
		line.startsWith('\\ ')
	) return 'meta';
	return 'text';
}

export function formatGitHeaderLines(facts: GitHeaderFacts): GitHeaderLine[] {
	const lines: GitHeaderLine[] = [];
	if (facts.noCommits) {
		lines.push({ label: 'Head', name: facts.branch ?? 'HEAD', detail: 'No commits yet', warning: false });
		return lines;
	}
	const headName = facts.detached ? (facts.headHash ?? 'HEAD') : (facts.branch ?? facts.headHash ?? 'HEAD');
	lines.push({ label: 'Head', name: headName, detail: subjectText(facts.headSubject), warning: false });
	if (!facts.detached && facts.branch && (facts.upstreamRemote || facts.upstreamMerge)) {
		lines.push(upstreamHeader(facts));
	}
	if (!facts.detached && facts.branch && facts.pushRemote && facts.pushName) {
		lines.push(pushHeader(facts));
	}
	const tags = tagHeader(facts);
	if (tags) lines.push(tags);
	return lines;
}

export function parseDescribeLong(text: string): { tag: string; count: number } | null {
	const match = /^(.+)-(?:0[0-9]*|([0-9]+))-g[0-9a-z]+(?:-dirty)?$/i.exec(text.trim());
	if (!match?.[1]) return null;
	return { tag: match[1], count: match[2] ? Number(match[2]) : 0 };
}

export function parseDescribeContains(text: string): string | null {
	const match = /^[^^~\s]+/.exec(text.trim());
	return match?.[0] ?? null;
}

export function gitPullRebase(branchRebase: string | null, pullRebase: boolean): boolean {
	if (branchRebase === 'true') return true;
	if (branchRebase === 'false') return false;
	return pullRebase;
}

export function shortUpstreamName(remote: string, merge: string): string {
	const branch = merge.startsWith('refs/heads/') ? merge.slice('refs/heads/'.length) : merge;
	if (!remote || remote === '.') return branch;
	if (unnamedRemote(remote)) return `${branch} from ${remote}`;
	return `${remote}/${branch}`;
}

function upstreamHeader(facts: GitHeaderFacts): GitHeaderLine {
	const label = facts.rebase ? 'Rebase' : 'Merge';
	if (facts.upstreamExists && facts.upstreamName) {
		return { label, name: facts.upstreamName, detail: subjectText(facts.upstreamSubject), warning: false };
	}
	const remote = facts.upstreamRemote ?? '';
	const merge = facts.upstreamMerge ?? '';
	if (unnamedRemote(remote) && merge) {
		return { label, name: shortUpstreamName(remote, merge), detail: '', warning: false };
	}
	if (remote === '.' && merge) {
		return { label, name: shortUpstreamName(remote, merge), detail: 'does not exist', warning: true };
	}
	if (remote && merge) {
		return { label, name: shortUpstreamName(remote, merge), detail: `does not exist on ${remote}`, warning: true };
	}
	return { label, name: 'Upstream', detail: 'invalid upstream configuration', warning: true };
}

function pushHeader(facts: GitHeaderFacts): GitHeaderLine {
	const name = facts.pushName ?? '';
	if (facts.pushExists) return { label: 'Push', name, detail: subjectText(facts.pushSubject), warning: false };
	if (facts.pushRemoteExists) return { label: 'Push', name, detail: 'does not exist', warning: true };
	return { label: 'Push', name: facts.pushRemote ?? name, detail: 'remote does not exist', warning: true };
}

function tagHeader(facts: GitHeaderFacts): GitHeaderLine | null {
	if (!facts.currentTag && !facts.nextTag) return null;
	const both = Boolean(facts.currentTag && facts.nextTag);
	const parts: string[] = [];
	if (facts.currentTag) parts.push(tagCount(facts.currentTag, facts.currentTagCount));
	if (facts.nextTag) parts.push(tagCount(facts.nextTag, facts.nextTagCount));
	return { label: both ? 'Tags' : 'Tag', name: parts.join(', '), detail: '', warning: false };
}

function tagCount(tag: string, count: number): string {
	return count > 0 ? `${tag} (${count})` : tag;
}

function subjectText(subject: string | null): string {
	return subject?.trim() ? subject.trim() : '(no commit message)';
}

function unnamedRemote(remote: string): boolean {
	return remote.includes('://') || remote.startsWith('/') || /^[A-Za-z]:[\\/]/.test(remote);
}

function parseHead(header: string | null, linked: boolean, bare: boolean): GitStatusHead {
	const empty: GitStatusHead = {
		branch: null,
		detached: false,
		noCommits: false,
		upstream: null,
		ahead: null,
		behind: null,
		linked,
		bare,
	};
	if (!header) return empty;
	let text = header;
	const bracket = text.match(/ \[([^\]]*)\]$/);
	if (bracket?.[1] !== undefined) {
		text = text.slice(0, text.length - bracket[0].length);
		const aheadMatch = bracket[1].match(/(?:^|,\s*)ahead (\d+)/);
		const behindMatch = bracket[1].match(/(?:^|,\s*)behind (\d+)/);
		empty.ahead = aheadMatch?.[1] ? Number(aheadMatch[1]) : null;
		empty.behind = behindMatch?.[1] ? Number(behindMatch[1]) : null;
	}
	if (text === 'HEAD (no branch)') {
		empty.detached = true;
		return empty;
	}
	if (text.startsWith('No commits yet on ')) {
		const rest = text.slice('No commits yet on '.length);
		const dot = rest.indexOf('...');
		empty.noCommits = true;
		empty.branch = dot === -1 ? rest : rest.slice(0, dot);
		empty.upstream = dot === -1 ? null : rest.slice(dot + 3) || null;
		return empty;
	}
	const dot = text.indexOf('...');
	empty.branch = dot === -1 ? text : text.slice(0, dot);
	empty.upstream = dot === -1 ? null : text.slice(dot + 3) || null;
	return empty;
}

function parseStatusLine(line: string): { path: string; from: string | null; xy: string } | null {
	if (line.length < 4) return null;
	const xy = line.slice(0, 2);
	const rest = line.slice(3);
	if (!rest) return null;
	const arrow = rest.indexOf(' -> ');
	if (arrow !== -1) {
		return { xy, from: unquotePath(rest.slice(0, arrow)), path: unquotePath(rest.slice(arrow + 4)) };
	}
	return { xy, from: null, path: unquotePath(rest) };
}

function unquotePath(text: string): string {
	if (text.length >= 2 && text.startsWith('"') && text.endsWith('"')) return text.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\');
	return text;
}

function diffGitPaths(line: string): { oldPath: string; newPath: string } {
	const rest = line.slice('diff --git '.length);
	const match = /^a\/(.+) b\/(.+)$/.exec(rest);
	if (match?.[1] && match[2]) return { oldPath: match[1], newPath: match[2] };
	return { oldPath: rest, newPath: rest };
}

function stripDiffPath(text: string, fallback: string): string {
	const trimmed = text.trim();
	if (trimmed === '/dev/null') return fallback;
	if (trimmed.startsWith('a/') || trimmed.startsWith('b/')) return trimmed.slice(2);
	return trimmed || fallback;
}

function parseHunkHeader(line: string): GitDiffHunk | null {
	const match = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
	if (!match) return null;
	return {
		header: line,
		oldStart: Number(match[1]),
		oldCount: match[2] === undefined ? 1 : Number(match[2]),
		newStart: Number(match[3]),
		newCount: match[4] === undefined ? 1 : Number(match[4]),
		lines: [],
	};
}
