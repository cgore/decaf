// The catalog sent with a turn. A vault note with the same name replaces the
// bundled skill. The bundled text stays in the plugin.

export interface SkillCatalogEntry {
	name: string;
	description: string;
	whenToUse: string;
	disableModelInvocation: boolean;
	source: 'bundled' | 'vault';
	version: string | null;
	path: string | null;
	replacesBundled: boolean;
}

export function mergeSkillCatalog(bundled: SkillCatalogEntry[], vault: SkillCatalogEntry[]): SkillCatalogEntry[] {
	const byName = new Map(vault.map((skill) => [skill.name, skill]));
	const used = new Set<string>();
	const merged: SkillCatalogEntry[] = [];
	for (const skill of bundled) {
		const over = byName.get(skill.name);
		if (over) {
			merged.push({ ...over, replacesBundled: true });
			used.add(skill.name);
		} else {
			merged.push(skill);
		}
	}
	const rest = vault.filter((skill) => !used.has(skill.name));
	rest.sort((left, right) => left.name.localeCompare(right.name));
	return merged.concat(rest);
}

export function skillCatalogLine(skill: SkillCatalogEntry): string {
	const origin = skill.source === 'bundled' ? `Decaf ${skill.version ?? ''}`.trim() : `vault ${skill.path ?? ''}`.trim();
	const when = skill.whenToUse ? ` When: ${skill.whenToUse}` : '';
	const gate = skill.disableModelInvocation ? ' Only when the user names it.' : '';
	const replaced = skill.replacesBundled ? ' This note replaces the Decaf skill of the same name.' : '';
	return `- ${skill.name} (${origin}): ${skill.description}${when}${gate}${replaced}`;
}
