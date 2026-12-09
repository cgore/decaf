// Classifies a folder with git rev-parse. Decaf does not stat .git.

import { realpathSync, statSync } from 'fs';
import path from 'path';
import { runGit } from './git-run';

export interface WorkTreeProbe {
	bare: false;
	linked: boolean;
	toplevel: string;
	gitDir: string;
}

export interface BareProbe {
	bare: true;
	linked: false;
	toplevel: null;
	gitDir: string;
}

export type RepoProbe =
	| { kind: 'missing-git' }
	| { kind: 'not-repo' }
	| { kind: 'repo'; repo: WorkTreeProbe | BareProbe };

export function classifyWorkTree(toplevel: string, gitDir: string): boolean {
	const expected = path.resolve(toplevel, '.git');
	const actual = path.resolve(gitDir);
	if (process.platform === 'win32') return expected.toLowerCase() !== actual.toLowerCase();
	return expected !== actual;
}

export function gitFolderProblem(input: string): string | null {
	const trimmed = input.trim();
	if (!trimmed) return 'Enter a folder path.';
	if (isDriveRoot(trimmed)) return 'The path is a drive root.';
	if (!path.isAbsolute(trimmed)) return 'The path must be absolute.';
	if (isDriveRoot(path.resolve(trimmed))) return 'The path is a drive root.';
	return null;
}

export function folderKind(folder: string): string | null {
	let info;
	try {
		info = statSync(folder);
	} catch {
		return 'That folder is missing.';
	}
	if (!info.isDirectory()) return 'That path is not a folder.';
	return null;
}

export function configFolderProblem(candidate: string, vault: string, configDir: string): string | null {
	const root = configDir.trim();
	if (!root || root === '.' || root === '..') return null;
	const configReal = existingReal(path.resolve(vault, root));
	const candidateReal = existingReal(path.resolve(candidate));
	if (samePath(candidateReal, configReal) || insidePath(candidateReal, configReal)) return 'That path is inside the configuration folder.';
	return null;
}

export async function probeRepo(folder: string): Promise<RepoProbe> {
	const inside = await runGit(['rev-parse', '--is-inside-work-tree'], folder);
	if (inside.enoent) return { kind: 'missing-git' };
	if (inside.code !== 0) return { kind: 'not-repo' };
	const answer = firstLine(inside.stdout);
	if (answer === 'false') {
		const dir = await runGit(['rev-parse', '--git-dir'], folder);
		if (dir.enoent) return { kind: 'missing-git' };
		if (dir.code !== 0) return { kind: 'not-repo' };
		return { kind: 'repo', repo: { bare: true, linked: false, toplevel: null, gitDir: firstLine(dir.stdout) } };
	}
	if (answer !== 'true') return { kind: 'not-repo' };
	const details = await runGit(['rev-parse', '--show-toplevel', '--absolute-git-dir'], folder);
	if (details.enoent) return { kind: 'missing-git' };
	if (details.code !== 0) return { kind: 'not-repo' };
	const lines = details.stdout.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0);
	const toplevel = lines[0] ?? '';
	const gitDir = lines[1] ?? '';
	if (!toplevel || !gitDir) return { kind: 'not-repo' };
	return { kind: 'repo', repo: { bare: false, linked: classifyWorkTree(toplevel, gitDir), toplevel, gitDir } };
}

function firstLine(text: string): string {
	return text.split(/\r?\n/).map((line) => line.trim()).find((line) => line.length > 0) ?? '';
}

function isDriveRoot(full: string): boolean {
	return /^[A-Za-z]:[\\/]?$/.test(full) || full === '/' || /^\\+$/.test(full) || /^[A-Za-z]:\\$/.test(full);
}

function samePath(left: string, right: string): boolean {
	if (process.platform === 'win32') return left.toLowerCase() === right.toLowerCase();
	return left === right;
}

function insidePath(child: string, parent: string): boolean {
	const prefix = parent.endsWith(path.sep) ? parent : parent + path.sep;
	if (process.platform === 'win32') return child.toLowerCase().startsWith(prefix.toLowerCase());
	return child.startsWith(prefix);
}

function existingReal(full: string): string {
	let current = path.resolve(full);
	const missing: string[] = [];
	while (true) {
		try {
			return path.join(realpathSync(current), ...missing);
		} catch {
			const parent = path.dirname(current);
			if (parent === current) return path.resolve(full);
			missing.unshift(path.basename(current));
			current = parent;
		}
	}
}
