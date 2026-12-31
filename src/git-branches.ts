// Reads a branch list. Nothing here talks to Obsidian or runs Git.

export const GIT_BRANCH_FORMAT = '%(refname)%00%(refname:short)%00%(objectname)%00%(subject)%00%(HEAD)%00%(ahead-behind:HEAD)%00%(symref)';
export const GIT_BRANCH_LOG_LIMIT = 256;

export interface GitBranchRef {
	name: string;
	full: string;
	id: string;
	subject: string;
	current: boolean;
	ahead: number;
	behind: number;
	remote: string | null;
}

export interface GitBranchGroups {
	local: GitBranchRef[];
	remotes: { name: string; branches: GitBranchRef[] }[];
}

export function parseGitBranchRefs(stdout: string): GitBranchRef[] {
	const refs: GitBranchRef[] = [];
	for (const line of stdout.split(/\r?\n/)) {
		if (!line) continue;
		const fields = line.split('\0');
		const full = fields[0] ?? '';
		const name = fields[1] ?? '';
		if (!full || !name) continue;
		if (fields[6]) continue;
		if (full.startsWith('refs/remotes/') && full.endsWith('/HEAD')) continue;
		const remote = remoteName(full);
		if (full.startsWith('refs/remotes/') && !remote) continue;
		if (!full.startsWith('refs/heads/') && !remote) continue;
		const counts = parseAheadBehind(fields[5] ?? '');
		refs.push({
			name,
			full,
			id: fields[2] ?? '',
			subject: fields[3] ?? '',
			current: (fields[4] ?? '').trim() === '*',
			ahead: counts.ahead,
			behind: counts.behind,
			remote,
		});
	}
	return refs;
}

export function groupGitBranches(refs: readonly GitBranchRef[]): GitBranchGroups {
	const local = refs.filter((ref) => ref.remote === null);
	const names: string[] = [];
	for (const ref of refs) {
		if (ref.remote && !names.includes(ref.remote)) names.push(ref.remote);
	}
	return {
		local,
		remotes: names.map((name) => ({
			name,
			branches: refs.filter((ref) => ref.remote === name),
		})),
	};
}

export function formatGitBranchDistance(ahead: number, behind: number): string {
	if (ahead <= 0 && behind <= 0) return 'same commit';
	const parts: string[] = [];
	if (ahead > 0) parts.push(`${ahead} ahead`);
	if (behind > 0) parts.push(`${behind} behind`);
	return parts.join(', ');
}

export function gitRemoteLocalName(remoteBranch: string): string | null {
	const cut = remoteBranch.indexOf('/');
	if (cut <= 0 || cut === remoteBranch.length - 1) return null;
	return remoteBranch.slice(cut + 1);
}

export function gitBranchCreateStart(openCommit: string | null): string {
	return openCommit?.trim() || 'HEAD';
}

function remoteName(full: string): string | null {
	if (!full.startsWith('refs/remotes/')) return null;
	const rest = full.slice('refs/remotes/'.length);
	const cut = rest.indexOf('/');
	if (cut <= 0) return null;
	return rest.slice(0, cut);
}

function parseAheadBehind(text: string): { ahead: number; behind: number } {
	const match = text.trim().match(/^(\d+)\s+(\d+)$/);
	if (!match?.[1] || !match[2]) return { ahead: 0, behind: 0 };
	return { ahead: Number(match[1]), behind: Number(match[2]) };
}
