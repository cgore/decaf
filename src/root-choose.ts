// Turns a typed note name into a root note. An existing note keeps its body.
// A name that matches nothing creates a note.

import { TFile, type App } from 'obsidian';
import { frontmatterValue } from './chat-format';
import { chosenNote, type VaultNote } from './note-choice';
import { CONFIG_PATH_ERROR, pathInConfigDir } from './note-text';
import { createRootFile, rootNoteText, saveRootDocument } from './root-files';
import { adoptRootDocument, readRootNote, type RootNote, type RootType, type RootVersionControl, type RootWrites } from './root-note';
import { inspectRootFolder } from './root-path';
import { listRootNotes } from './root-records';
import { rootIdFor } from './roots';

export interface RootChoiceInput {
	typed: string;
	selectedPath: string | null;
	creating: boolean;
	type: RootType;
	versionControl: RootVersionControl;
	writes: RootWrites;
	folder: string;
	machine: string;
	vaultPath: string;
	directory?: string;
}

export function vaultNotes(app: App): VaultNote[] {
	const notes: VaultNote[] = [];
	for (const file of app.vault.getMarkdownFiles()) {
		if (pathInConfigDir(file.path, app.vault.configDir)) continue;
		const parent = file.parent;
		const frontmatter = app.metadataCache.getFileCache(file)?.frontmatter;
		notes.push({
			path: file.path,
			name: file.basename,
			parent: parent && !parent.isRoot() ? parent.path : '',
			aliases: aliasNames(frontmatter?.aliases, frontmatter?.alias),
		});
	}
	return notes;
}

export async function commitRootChoice(app: App, input: RootChoiceInput): Promise<TFile> {
	const typed = input.typed.trim();
	if (!typed) throw new Error('Enter a note.');
	const choice = input.creating ? { kind: 'create' as const, name: typed } : chosenNote(vaultNotes(app), typed, input.selectedPath);
	if ('error' in choice) throw new Error(choice.error);
	const checked = inspectRootFolder(input.folder, input.vaultPath);
	if ('error' in checked) throw new Error(checked.error);
	let target: TFile | null = null;
	if (choice.kind === 'note') {
		const file = app.vault.getAbstractFileByPath(choice.path);
		if (!(file instanceof TFile)) throw new Error('That note is missing.');
		target = file;
	}
	if (target && pathInConfigDir(target.path, app.vault.configDir)) throw new Error(CONFIG_PATH_ERROR);
	const text = target ? await rootNoteText(app, target) : '';
	const existingName = target && frontmatterValue(text, 'decaf') === 'root' ? frontmatterValue(text, 'decaf-root-name')?.trim() ?? '' : '';
	const id = existingName || rootIdFor(target ? target.basename : choice.name, []);
	if (id === 'vault') throw new Error('The name vault is the running vault.');
	if (listRootNotes(app).some((row) => row.id === id && row.path !== target?.path)) throw new Error('That root name is already used.');
	const parsed = target ? readRootNote(text) : null;
	const paths = parsed && 'note' in parsed ? { ...parsed.note.paths } : {};
	paths[input.machine] = checked.path;
	const note: RootNote = { name: id, type: input.type, versionControl: input.versionControl, writes: input.writes, paths };
	if (!target) {
		if (input.directory === undefined) return createRootFile(app, note, choice.name);
		return createRootFile(app, note, choice.name, input.directory);
	}
	const adopted = adoptRootDocument(text, note);
	if ('error' in adopted) throw new Error(adopted.error);
	await saveRootDocument(app, target, adopted.text);
	return target;
}

function aliasNames(aliases: unknown, alias: unknown): string[] {
	const values = [aliases, alias].flatMap((value) => unknownList(value));
	return values.filter((value): value is string => typeof value === 'string' && value.trim().length > 0).map((value) => value.trim());
}

function unknownList(value: unknown): unknown[] {
	if (!isUnknownArray(value)) return [value];
	return value;
}

function isUnknownArray(value: unknown): value is unknown[] {
	return Array.isArray(value);
}
