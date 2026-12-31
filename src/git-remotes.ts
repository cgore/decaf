// Reads a remote list. Nothing here talks to Obsidian or runs Git.

export interface GitRemoteRef {
	name: string;
	fetchUrl: string;
	pushUrl: string;
}

export function parseGitRemotes(stdout: string): GitRemoteRef[] {
	const remotes: GitRemoteRef[] = [];
	const index = new Map<string, GitRemoteRef>();
	for (const line of stdout.split(/\r?\n/)) {
		if (!line) continue;
		const match = line.match(/^(\S+)\s+(\S+)(?:\s+\((fetch|push)\))?$/);
		if (!match?.[1] || !match[2]) continue;
		const name = match[1];
		const url = match[2];
		const kind = match[3] ?? '';
		let remote = index.get(name);
		if (!remote) {
			remote = { name, fetchUrl: '', pushUrl: '' };
			index.set(name, remote);
			remotes.push(remote);
		}
		if (kind === 'push') remote.pushUrl = url;
		else if (kind === 'fetch' || !remote.fetchUrl) remote.fetchUrl = url;
		if (!remote.pushUrl) remote.pushUrl = remote.fetchUrl;
	}
	for (const remote of remotes) {
		if (!remote.fetchUrl) remote.fetchUrl = remote.pushUrl;
	}
	return remotes;
}

export function gitRemoteDefaultSelection(remotes: readonly GitRemoteRef[]): string | null {
	if (remotes.some((remote) => remote.name === 'origin')) return 'origin';
	return remotes[0]?.name ?? null;
}

export function gitRemoteNamed(remotes: readonly GitRemoteRef[], name: string): GitRemoteRef | null {
	return remotes.find((remote) => remote.name === name) ?? null;
}
