// Checks a project or root config form before it writes the note.
// Nothing here talks to Obsidian.

import { parseContext } from './models';
import type { ProjectConfig } from './project-note';
import { rootNameProblem, type RootNote } from './root-note';

export function projectConfigProblem(config: { model: string; context: string; effort: string }): string | null {
	const model = config.model.trim();
	const context = config.context.trim();
	const effort = config.effort.trim();
	if (context && !model) return 'Set a model before a context window.';
	if (effort && !model) return 'Set a model before an effort.';
	if (context && parseContext(context) === null) return 'That context window is not a token count.';
	return null;
}

export function projectConfigFromForm(input: {
	roots: readonly string[];
	account: string;
	model: string;
	context: string;
	effort: string;
	approval: string;
}): { config: ProjectConfig } | { error: string } {
	const problem = projectConfigProblem(input);
	if (problem) return { error: problem };
	const model = input.model.trim();
	const context = input.context.trim();
	const parsed = context ? parseContext(context) : null;
	const approval = input.approval === 'ask' || input.approval === 'smart' || input.approval === 'always' ? input.approval : null;
	return {
		config: {
			roots: [...input.roots],
			account: input.account.trim() || null,
			model: model || null,
			context: parsed === null ? null : String(parsed),
			effort: model ? input.effort.trim() || null : null,
			approval,
		},
	};
}

export function rootConfigProblem(note: RootNote, taken: readonly string[]): string | null {
	const named = rootNameProblem(note.name);
	if (named) return named;
	if (taken.some((name) => name === note.name.trim())) return 'That root name is already used.';
	for (const [machine, folder] of Object.entries(note.paths)) {
		if (!machine.trim()) return 'Enter a computer name.';
		if (/[\r\n]/.test(machine) || /[\r\n]/.test(folder)) return 'That path cannot contain a new line.';
		if (!folder.trim()) return 'Enter a folder for each computer.';
	}
	return null;
}

export function rootLinkTaken(link: string, row: { path: string; name: string; id: string }): boolean {
	const key = link.trim().replace(/\\/g, '/').replace(/\.md$/i, '').toLowerCase();
	if (!key) return false;
	const path = row.path.replace(/\\/g, '/').replace(/\.md$/i, '').toLowerCase();
	return key === path || key === row.name.trim().toLowerCase() || key === row.id.trim().toLowerCase();
}

export function rootNoteOpen(row: { path: string; name: string; id: string }, links: readonly string[]): boolean {
	return !links.some((link) => rootLinkTaken(link, row));
}

export function projectRootLinkMatches(link: string, root: { path: string; name: string; id: string }, destPath: string | null): boolean {
	if (destPath) {
		const dest = destPath.replace(/\\/g, '/').replace(/\.md$/i, '').toLowerCase();
		const path = root.path.replace(/\\/g, '/').replace(/\.md$/i, '').toLowerCase();
		return dest === path;
	}
	return rootLinkTaken(link, root);
}

export function projectUsesRoot(links: readonly string[], root: { path: string; name: string; id: string }, destPath: (link: string) => string | null): boolean {
	return links.some((link) => projectRootLinkMatches(link, root, destPath(link)));
}

export function linksWithoutRoot(links: readonly string[], root: { path: string; name: string; id: string }, destPath: (link: string) => string | null): string[] {
	return links.filter((link) => !projectRootLinkMatches(link, root, destPath(link)));
}

export function thisComputerHasFolder(rows: readonly { machine: string; folder: string }[], machine: string): boolean {
	return rows.some((row) => row.machine.trim() === machine && row.folder.trim() !== '');
}

export function thisComputerRowLabel(machine: string): string {
	return `${machine} (this computer)`;
}

export function missingThisComputerFolder(machine: string): string {
	return `No folder is set for this computer (${machine}).`;
}

export function rootPathsFromRows(rows: readonly { machine: string; folder: string }[]): { paths: Record<string, string> } | { error: string } {
	const paths: Record<string, string> = {};
	for (const row of rows) {
		const machine = row.machine.trim();
		const folder = row.folder.trim();
		if (!machine && !folder) continue;
		if (!machine) return { error: 'Enter a computer name.' };
		if (paths[machine] !== undefined) return { error: 'That computer is already listed.' };
		if (!folder) return { error: 'Enter a folder for each computer.' };
		if (/[\r\n]/.test(machine) || /[\r\n]/.test(folder)) return { error: 'That path cannot contain a new line.' };
		paths[machine] = folder;
	}
	return { paths };
}
