import { normalizePath, TFile, type App } from 'obsidian';
import { newSkillDocument, skillBaseName } from './skill-format';

export async function createSkillFile(app: App, now = new Date()): Promise<TFile> {
	const directory = folderForNewSkill(app);
	const path = uniqueSkillPath(app, directory, skillBaseName(now));
	return app.vault.create(path, newSkillDocument());
}

function folderForNewSkill(app: App): string {
	const parent = app.workspace.getActiveFile()?.parent;
	if (!parent || parent.isRoot()) return '';
	return parent.path;
}

function uniqueSkillPath(app: App, directory: string, base: string): string {
	const candidate = (suffix: string) => normalizePath(directory ? `${directory}/${base}${suffix}.md` : `${base}${suffix}.md`);
	if (!app.vault.getAbstractFileByPath(candidate(''))) return candidate('');
	for (let n = 2; n < 1000; n += 1) {
		const path = candidate(` ${n}`);
		if (!app.vault.getAbstractFileByPath(path)) return path;
	}
	throw new Error('No free name for a new Decaf skill.');
}
