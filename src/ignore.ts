// A small root-.gitignore check for searching a folder that is not a Git checkout.
// A checkout is searched with git grep instead, which applies the real ignore rules.

interface IgnoreRule {
	negate: boolean;
	dirOnly: boolean;
	anchored: boolean;
	regex: RegExp;
}

export function gitignoreMatcher(text: string): (relativePosix: string, isDir: boolean) => boolean {
	const rules = compileGitignore(text);
	return (relativePosix, isDir) => {
		const relative = relativePosix.replace(/\\/g, '/').replace(/^\.?\//, '');
		let ignored = false;
		for (const rule of rules) {
			if (rule.dirOnly && !isDir) continue;
			const hit = rule.anchored ? rule.regex.test(relative) : rule.regex.test(basename(relative));
			if (hit) ignored = !rule.negate;
		}
		return ignored;
	};
}

function compileGitignore(text: string): IgnoreRule[] {
	const rules: IgnoreRule[] = [];
	for (const raw of text.split(/\r?\n/)) {
		const rule = compileLine(raw);
		if (rule) rules.push(rule);
	}
	return rules;
}

function compileLine(raw: string): IgnoreRule | null {
	const trimmed = raw.trim();
	if (!trimmed || trimmed.startsWith('#')) return null;
	let body = trimmed;
	let negate = false;
	if (body.startsWith('!')) {
		negate = true;
		body = body.slice(1);
	}
	if (body.startsWith('\\')) body = body.slice(1);
	let dirOnly = false;
	if (body.endsWith('/') && body.length > 1) {
		dirOnly = true;
		body = body.slice(0, -1);
	}
	let anchored = body.startsWith('/');
	if (anchored) body = body.slice(1);
	if (!body) return null;
	if (body.includes('/')) anchored = true;
	return { negate, dirOnly, anchored, regex: globToRegExp(body) };
}

function globToRegExp(pattern: string): RegExp {
	let source = '';
	for (let index = 0; index < pattern.length; index += 1) {
		const char = pattern[index];
		if (char === '*') {
			if (pattern[index + 1] === '*') {
				if (pattern[index + 2] === '/') {
					source += '(?:.*/)?';
					index += 2;
					continue;
				}
				source += '.*';
				index += 1;
				continue;
			}
			source += '[^/]*';
			continue;
		}
		if (char === '?') {
			source += '[^/]';
			continue;
		}
		if (char === '\\') {
			const escaped = pattern[index + 1];
			if (escaped) {
				source += escapeRegExp(escaped);
				index += 1;
				continue;
			}
		}
		source += escapeRegExp(char ?? '');
	}
	return new RegExp(`^${source}$`);
}

function basename(relative: string): string {
	const slash = relative.lastIndexOf('/');
	return slash < 0 ? relative : relative.slice(slash + 1);
}

function escapeRegExp(char: string): string {
	return /[\\^$+?.()|[\]{}]/.test(char) ? `\\${char}` : char;
}
