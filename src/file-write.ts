// Writes one text file inside an extra root. Accept creates missing parents. Undo does not remove the file.

import { lstat, mkdir, readFile, realpath, writeFile } from 'fs/promises';
import path from 'path';
import { applyHunks, normalizeNewlines, type FileWrite } from './note-text';
import { relativeFileProblem } from './root-note';

export async function placeInRoot(rootFolder: string, relative: string): Promise<{ absolute: string } | { error: string }> {
	const problem = relativeFileProblem(relative);
	if (problem) return { error: problem };
	let rootReal: string;
	try {
		rootReal = await realpath(rootFolder);
	} catch {
		return { error: 'That root folder is missing.' };
	}
	const rootInfo = await lstat(rootReal).catch(() => null);
	if (!rootInfo?.isDirectory()) return { error: 'That root folder is missing.' };
	const joined = path.resolve(rootReal, relative);
	const ancestor = await existingAncestor(joined);
	if (!ancestor) return { error: 'That path must stay inside the root.' };
	if (!inside(rootReal, ancestor.real)) return { error: 'That path must stay inside the root.' };
	const absolute = ancestor.missing.length === 0 ? ancestor.real : path.resolve(ancestor.real, ...ancestor.missing);
	if (!inside(rootReal, absolute) || path.resolve(absolute) === path.resolve(rootReal)) return { error: 'That path must stay inside the root.' };
	return { absolute };
}

export async function applyFileWrite(proposal: FileWrite): Promise<void> {
	const placed = await placeInRoot(proposal.rootFolder, proposal.relative);
	if ('error' in placed) throw new Error(placed.error);
	const info = await lstat(placed.absolute).catch(() => null);
	if (info && !info.isFile()) throw new Error('That path is not a file.');
	if (proposal.hunks) {
		if (!info) throw new Error('That file is missing.');
		const current = (await readFile(placed.absolute)).toString('utf8');
		const next = applyHunks(current, proposal.hunks);
		await writeFile(placed.absolute, next);
		return;
	}
	if (proposal.before !== null) {
		if (!info?.isFile()) throw new Error('That file is missing.');
		const current = (await readFile(placed.absolute)).toString('utf8');
		if (current === proposal.before) {
			await writeFile(placed.absolute, proposal.after);
			return;
		}
		const next = applyHunks(current, [{ oldString: normalizeNewlines(proposal.before), newString: normalizeNewlines(proposal.after) }]);
		await writeFile(placed.absolute, next);
		return;
	}
	if (info) throw new Error('That file already exists.');
	const parent = path.dirname(placed.absolute);
	await mkdir(parent, { recursive: true });
	const rootReal = await realpath(proposal.rootFolder);
	const parentReal = await realpath(parent);
	if (!inside(rootReal, parentReal)) throw new Error('That path must stay inside the root.');
	await writeFile(placed.absolute, proposal.after);
}

async function existingAncestor(start: string): Promise<{ real: string; missing: string[] } | null> {
	const missing: string[] = [];
	let current = start;
	for (let step = 0; step < 64; step += 1) {
		try {
			return { real: await realpath(current), missing };
		} catch {
			const parent = path.dirname(current);
			if (parent === current) return null;
			missing.unshift(path.basename(current));
			current = parent;
		}
	}
	return null;
}

function inside(rootReal: string, candidate: string): boolean {
	const relative = path.relative(path.resolve(rootReal), path.resolve(candidate));
	return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative));
}
