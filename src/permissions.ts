// Allow and deny rules for commands, paths, and fetch domains.
// A matching deny refuses the call. A matching allow skips the prompt.
// Anything else asks. The vault and a chat's extra roots stay allowed
// until a path rule denies them.

export type PermissionKind = 'command' | 'path' | 'domain';
export type PermissionEffect = 'allow' | 'deny';
export type PermissionDecision = 'allow' | 'deny' | 'ask';
export type PermissionVerdict = 'allow' | 'deny' | 'stopped';

export interface PermissionRule {
	kind: PermissionKind;
	effect: PermissionEffect;
	pattern: string;
}

export interface PermissionPrompt {
	kind: PermissionKind;
	subject: string;
	detail: string;
}

const RULE_LIMIT = 200;
const KINDS = new Set<PermissionKind>(['command', 'path', 'domain']);
const EFFECTS = new Set<PermissionEffect>(['allow', 'deny']);

export function normalizeHooks(raw: unknown): string[] {
	if (!Array.isArray(raw)) return [];
	const hooks: string[] = [];
	for (const entry of raw) {
		if (hooks.length >= 20) break;
		if (typeof entry !== 'string') continue;
		const command = entry.trim();
		if (!command || command.length > 500) continue;
		hooks.push(command);
	}
	return hooks;
}

export function normalizePermissionRules(raw: unknown): PermissionRule[] {
	if (!Array.isArray(raw)) return [];
	const rules: PermissionRule[] = [];
	for (const entry of raw) {
		if (rules.length >= RULE_LIMIT) break;
		const rule = normalizeRule(entry);
		if (rule) rules.push(rule);
	}
	return rules;
}

export function decideDomain(rules: readonly PermissionRule[], hostname: string): PermissionDecision {
	const host = hostname.trim().toLowerCase().replace(/\.$/, '').replace(/^\[|\]$/g, '');
	return decide(rules, 'domain', (pattern) => domainMatches(pattern, host));
}

export function decidePath(rules: readonly PermissionRule[], target: string, allowedRoots: readonly string[]): PermissionDecision {
	const path = normalizePermissionPath(target);
	const denied = rules.some((rule) => rule.kind === 'path' && rule.effect === 'deny' && pathMatches(rule.pattern, path));
	if (denied) return 'deny';
	if (allowedRoots.some((root) => pathInside(root, path))) return 'allow';
	const allowed = rules.some((rule) => rule.kind === 'path' && rule.effect === 'allow' && pathMatches(rule.pattern, path));
	return allowed ? 'allow' : 'ask';
}

export function decideCommand(rules: readonly PermissionRule[], command: string): PermissionDecision {
	if (dangerousCommandReason(command)) return 'deny';
	const relevant = rules.filter((rule) => rule.kind === 'command');
	if (relevant.some((rule) => rule.effect === 'deny' && commandMatches(rule.pattern, command))) return 'deny';
	if (isReadOnlyCommand(command)) return 'allow';
	if (relevant.some((rule) => rule.effect === 'allow' && commandMatches(rule.pattern, command))) return 'allow';
	return 'ask';
}

// A read-only command skips the prompt. A deny rule still refuses it.
export function isReadOnlyCommand(command: string): boolean {
	const text = command.trim();
	if (!text || hasCommandChain(text)) return false;
	const program = programName(firstToken(text));
	if (READ_ONLY_PROGRAMS.has(program)) return true;
	if (program !== 'git' && program !== 'git.exe') return false;
	const rest = text.slice(firstToken(text).length).trim();
	const sub = programName(firstToken(rest)).toLowerCase();
	return GIT_READ_ONLY.has(sub);
}

// A built-in denylist. An allow rule does not override it.
export function dangerousCommandReason(command: string): string | null {
	const text = command.trim();
	if (!text) return null;
	if (/:\(\)\s*\{/.test(text)) return 'That command can fork until the machine stops.';
	for (const part of text.split(/&&|\|\||[|&;]/)) {
		const reason = dangerousPart(part);
		if (reason) return reason;
	}
	return null;
}

function dangerousPart(part: string): string | null {
	const text = part.trim();
	if (!text) return null;
	const program = programName(firstToken(text));
	if (DISK_PROGRAMS.has(program)) return `${program} is on the denylist.`;
	if (program === 'dd' && /\b(?:if|of)=/i.test(text)) return 'dd can overwrite a disk.';
	if (program === 'cipher' && /\/w\b/i.test(text)) return 'cipher /w wipes free space.';
	if ((program === 'reg' || program === 'reg.exe') && /^\s*reg(?:\.exe)?\s+delete\b/i.test(text)) return 'reg delete can remove registry keys.';
	if (DELETE_PROGRAMS.has(program) && recursiveDelete(text) && targetsRoot(text)) return 'That command can delete a whole drive.';
	return null;
}

const READ_ONLY_PROGRAMS = new Set(['dir', 'ls', 'pwd', 'type', 'cat', 'where', 'where.exe', 'findstr', 'rg', 'get-content', 'gc', 'get-childitem', 'gci', 'get-location', 'gl']);
const GIT_READ_ONLY = new Set(['status', 'diff', 'log', 'show', 'blame', 'grep', 'rev-parse', 'ls-files']);

function hasCommandChain(command: string): boolean {
	return /[|&;<>`\n]|\$(?:\(|\{)/.test(command);
}

export function normalizePermissionPath(value: string): string {
	let text = value.trim().replace(/\\/g, '/').replace(/^\.\//, '');
	if (/^[A-Za-z]:/.test(text)) text = text.charAt(0).toUpperCase() + text.slice(1);
	while (text.length > 1 && text.endsWith('/')) text = text.slice(0, -1);
	return text;
}

export function pathMatches(pattern: string, target: string): boolean {
	const rule = normalizePermissionPath(pattern).toLowerCase();
	const path = normalizePermissionPath(target).toLowerCase();
	if (!rule || !path) return false;
	const ruleParts = parts(rule);
	const pathParts = parts(path);
	if (ruleParts.length === 0 || pathParts.length === 0) return false;
	if (isAbsolutePattern(rule)) return partsMatch(ruleParts, pathParts, false);
	return partsMatch(ruleParts, pathParts, true);
}

export function commandMatches(pattern: string, command: string): boolean {
	const rule = pattern.trim();
	const text = command.trim();
	if (!rule || !text) return false;
	if (/[*?]/.test(rule)) return wildcard(rule, text);
	const left = rule.toLowerCase();
	const right = text.toLowerCase();
	if (right === left || right.startsWith(`${left} `)) return true;
	const token = firstToken(text).toLowerCase();
	return token === left;
}

export function domainMatches(pattern: string, hostname: string): boolean {
	const rule = pattern.trim().toLowerCase().replace(/\.$/, '');
	const host = hostname.trim().toLowerCase().replace(/\.$/, '');
	if (!rule || !host) return false;
	if (rule === '*') return true;
	if (rule.startsWith('*.')) {
		const suffix = rule.slice(1);
		return host.endsWith(suffix) && host.length > suffix.length;
	}
	return host === rule || host.endsWith(`.${rule}`);
}

export function reviewPrompt(prompt: PermissionPrompt): string {
	return [
		'Decide whether Decaf can run this without asking the person.',
		'Lean toward allow. Reply with one word: allow or escalate.',
		'allow for ordinary work: a public page, reading a project file, or a command that stays in the project.',
		'escalate for a real concern: deleting or overwriting files, installing or updating software, publishing, pushing, or sending a message, credentials or tokens or SSH keys or an env file, a login or payment or account page, or a path outside the vault that is not an ordinary project file.',
		'Otherwise reply allow.',
		`Kind: ${prompt.kind}`,
		`Subject: ${prompt.subject}`,
		prompt.detail,
	].join('\n');
}

export function permissionByMode(mode: 'ask' | 'smart' | 'always', review: 'allow' | 'escalate' | null): 'allow' | 'card' | 'smart-card' {
	if (mode === 'always') return 'allow';
	if (mode === 'smart' && review === 'allow') return 'allow';
	if (mode === 'smart' && review === 'escalate') return 'smart-card';
	return 'card';
}

export function reviewVerdict(text: string): 'allow' | 'escalate' {
	const line = text.trim().split(/\r?\n/, 1)[0]?.trim().toLowerCase() ?? '';
	if (line === 'allow' || line.startsWith('allow ')) return 'allow';
	return 'escalate';
}

export function permissionTitle(prompt: PermissionPrompt): string {
	if (prompt.kind === 'domain') return `Fetch ${prompt.subject}`;
	if (prompt.kind === 'path') return `Read ${prompt.subject}`;
	return 'Run a command';
}

function decide(rules: readonly PermissionRule[], kind: PermissionKind, matches: (pattern: string) => boolean): PermissionDecision {
	const relevant = rules.filter((rule) => rule.kind === kind);
	if (relevant.some((rule) => rule.effect === 'deny' && matches(rule.pattern))) return 'deny';
	if (relevant.some((rule) => rule.effect === 'allow' && matches(rule.pattern))) return 'allow';
	return 'ask';
}

function pathInside(root: string, target: string): boolean {
	const base = normalizePermissionPath(root).toLowerCase();
	const path = target.toLowerCase();
	if (!base || !path) return false;
	return path === base || path.startsWith(`${base}/`);
}

function normalizeRule(value: unknown): PermissionRule | null {
	if (!value || typeof value !== 'object') return null;
	const record = value as Record<string, unknown>;
	if (typeof record.kind !== 'string' || !KINDS.has(record.kind as PermissionKind)) return null;
	if (typeof record.effect !== 'string' || !EFFECTS.has(record.effect as PermissionEffect)) return null;
	if (typeof record.pattern !== 'string') return null;
	const pattern = record.pattern.trim();
	if (!pattern || pattern.length > 500) return null;
	return { kind: record.kind as PermissionKind, effect: record.effect as PermissionEffect, pattern };
}

function isAbsolutePattern(pattern: string): boolean {
	return /^[a-z]:/.test(pattern) || pattern.startsWith('/');
}

function parts(value: string): string[] {
	return value.split('/').filter((part) => part.length > 0);
}

function partsMatch(rule: string[], path: string[], relative: boolean): boolean {
	if (rule.some((part) => part.includes('*') || part.includes('?'))) {
		if (!relative) return globParts(rule, path);
		for (let start = 0; start < path.length; start += 1) {
			if (globParts(rule, path.slice(start))) return true;
		}
		return false;
	}
	if (!relative) return isPrefix(rule, path);
	for (let start = 0; start <= path.length - rule.length; start += 1) {
		if (isPrefix(rule, path.slice(start))) return true;
	}
	return false;
}

function isPrefix(rule: string[], path: string[]): boolean {
	if (rule.length > path.length) return false;
	return rule.every((part, index) => part === path[index]);
}

function globParts(rule: string[], segs: string[]): boolean {
	if (rule.length === 0) return segs.length === 0;
	const head = rule[0] ?? '';
	if (head === '**') {
		const rest = rule.slice(1);
		if (rest.length === 0) return true;
		for (let index = 0; index <= segs.length; index += 1) {
			if (globParts(rest, segs.slice(index))) return true;
		}
		return false;
	}
	if (segs.length === 0) return false;
	if (!segmentMatch(head, segs[0] ?? '')) return false;
	return globParts(rule.slice(1), segs.slice(1));
}

function segmentMatch(pattern: string, segment: string): boolean {
	let expression = '';
	for (const char of pattern) {
		if (char === '*') expression += '.*';
		else if (char === '?') expression += '.';
		else expression += char.replace(/[.+^${}()|[\]\\]/g, '\\$&');
	}
	return new RegExp(`^${expression}$`, 'i').test(segment);
}

function wildcard(pattern: string, value: string): boolean {
	let expression = '';
	for (const char of pattern) {
		if (char === '*') expression += '[\\s\\S]*';
		else if (char === '?') expression += '[\\s\\S]';
		else expression += char.replace(/[.+^${}()|[\]\\]/g, '\\$&');
	}
	return new RegExp(`^${expression}$`, 'i').test(value.trim());
}

const DISK_PROGRAMS = new Set(['format', 'format.com', 'diskpart', 'diskpart.exe', 'mkfs', 'shutdown', 'shutdown.exe', 'bcdedit', 'bcdedit.exe', 'clear-disk', 'format-volume', 'initialize-disk', 'stop-computer', 'restart-computer']);
const DELETE_PROGRAMS = new Set(['rm', 'rm.exe', 'del', 'del.exe', 'erase', 'erase.exe', 'rd', 'rd.exe', 'rmdir', 'rmdir.exe', 'ri', 'remove-item']);

function programName(token: string): string {
	const base = token.replace(/\\/g, '/').split('/').pop() ?? token;
	return base.toLowerCase();
}

function recursiveDelete(command: string): boolean {
	return /(?:^|\s)(?:-[a-z]*r[a-z]*|--recursive|-recurse)(?:\s|$)|\/s\b/i.test(command);
}

function targetsRoot(command: string): boolean {
	const tokens = command.replace(/\\/g, '/').split(/\s+/);
	return tokens.some((token) => {
		const value = token.replace(/^['"]|['"]$/g, '').toLowerCase();
		if (value === '/' || value === '/*' || value === '~' || value === '~/*' || value === '$home' || value === '$env:userprofile') return true;
		return /^[a-z]:\/\*?$/.test(value);
	});
}

function firstToken(command: string): string {
	const trimmed = command.trim();
	if (trimmed.startsWith('"')) {
		const end = trimmed.indexOf('"', 1);
		return end > 1 ? trimmed.slice(1, end) : trimmed.slice(1);
	}
	const space = trimmed.search(/\s/);
	return space < 0 ? trimmed : trimmed.slice(0, space);
}
