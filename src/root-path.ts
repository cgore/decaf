import { statSync } from 'fs';
import path from 'path';
import { rootPathProblem } from './roots';

export function inspectRootFolder(input: string, vaultRoot: string): { path: string } | { error: string } {
	const problem = rootPathProblem(input, vaultRoot);
	if (problem) return { error: problem };
	const full = path.resolve(input.trim());
	let info;
	try {
		info = statSync(full);
	} catch {
		return { error: 'That folder is missing.' };
	}
	if (!info.isDirectory()) return { error: 'That path is not a folder.' };
	return { path: full };
}
