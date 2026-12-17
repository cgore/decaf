import { TFile, type App } from 'obsidian';
import { BUNDLED_SKILL_MARKDOWN } from './bundled-skills';
import { mergeSkillCatalog, type SkillCatalogEntry } from './skill-catalog';
import { formatSkillRead, parseSkillMarkdown } from './skill-format';

export function skillCatalog(app: App, version: string): SkillCatalogEntry[] {
	return mergeSkillCatalog(bundledCatalog(version), vaultCatalog(app));
}

export function bundledSkillMarkdown(name: string): string | null {
	const wanted = name.trim();
	if (!wanted) return null;
	for (const markdown of BUNDLED_SKILL_MARKDOWN) {
		const parsed = parseSkillMarkdown(markdown);
		if (parsed?.name === wanted) return markdown;
	}
	return null;
}

export function vaultSkillPaths(app: App, name: string): string[] {
	return vaultSkillsNamed(app, name.trim()).map((file) => file.path);
}

export async function readSkillText(app: App, version: string, name: string): Promise<string> {
	const wanted = name.trim();
	if (!wanted) return 'Name the skill to read.';
	const matches = vaultSkillsNamed(app, wanted);
	if (matches.length > 1) return `More than one vault skill is named ${wanted}: ${matches.map((file) => file.path).join(', ')}.`;
	const vaultSkill = matches[0];
	if (vaultSkill) {
		const parsed = parseSkillMarkdown(await app.vault.cachedRead(vaultSkill));
		if (!parsed || parsed.name !== wanted) return `${vaultSkill.path} could not be read as a skill.`;
		const replaces = bundledNames().has(wanted);
		const source = replaces ? `vault ${vaultSkill.path}. This note replaces the Decaf skill of the same name.` : `vault ${vaultSkill.path}`;
		return formatSkillRead(parsed, source);
	}
	for (const markdown of BUNDLED_SKILL_MARKDOWN) {
		const parsed = parseSkillMarkdown(markdown);
		if (parsed?.name !== wanted) continue;
		return formatSkillRead(parsed, `Decaf ${version}`);
	}
	return `No skill named ${wanted}.`;
}

function bundledCatalog(version: string): SkillCatalogEntry[] {
	const entries: SkillCatalogEntry[] = [];
	for (const markdown of BUNDLED_SKILL_MARKDOWN) {
		const parsed = parseSkillMarkdown(markdown);
		if (!parsed) continue;
		entries.push({
			name: parsed.name,
			description: parsed.description,
			whenToUse: parsed.whenToUse,
			disableModelInvocation: parsed.disableModelInvocation,
			source: 'bundled',
			version,
			path: null,
			replacesBundled: false,
		});
	}
	return entries;
}

function vaultCatalog(app: App): SkillCatalogEntry[] {
	const entries: SkillCatalogEntry[] = [];
	for (const file of app.vault.getMarkdownFiles()) {
		const frontmatter = app.metadataCache.getFileCache(file)?.frontmatter;
		if (stringField(frontmatter, 'decaf') !== 'skill') continue;
		const name = stringField(frontmatter, 'decaf-skill-name');
		if (!name) continue;
		entries.push({
			name,
			description: stringField(frontmatter, 'decaf-skill-description'),
			whenToUse: stringField(frontmatter, 'decaf-skill-when-to-use'),
			disableModelInvocation: ownField(frontmatter, 'decaf-skill-disable-model-invocation') === true,
			source: 'vault',
			version: null,
			path: file.path,
			replacesBundled: false,
		});
	}
	return entries;
}

function vaultSkillsNamed(app: App, name: string): TFile[] {
	return app.vault.getMarkdownFiles().filter((file) => {
		const frontmatter = app.metadataCache.getFileCache(file)?.frontmatter;
		return stringField(frontmatter, 'decaf') === 'skill' && stringField(frontmatter, 'decaf-skill-name') === name;
	});
}

function bundledNames(): Set<string> {
	const names = new Set<string>();
	for (const markdown of BUNDLED_SKILL_MARKDOWN) {
		const parsed = parseSkillMarkdown(markdown);
		if (parsed) names.add(parsed.name);
	}
	return names;
}

function stringField(frontmatter: object | undefined, key: string): string {
	const value = ownField(frontmatter, key);
	return typeof value === 'string' ? value.trim() : '';
}

function ownField(source: object | undefined, key: string): unknown {
	if (!source || !Object.prototype.hasOwnProperty.call(source, key)) return undefined;
	return (source as Record<string, unknown>)[key];
}
