// Builds one Git argv list and checks deny rules. No Obsidian and no child process.

import { commandMatches, dangerousCommandReason, type PermissionRule } from './permissions';

const STATUS_FILE_LIMIT = 40;

export function gitCommandDenied(canonical: string, operands: readonly string[], rules: readonly PermissionRule[]): string | null {
	if (dangerousCommandReason('git')) return 'Decaf denied that command.';
	for (const operand of operands) {
		if (dangerousCommandReason(operand)) return 'Decaf denied that command.';
	}
	for (const rule of rules) {
		if (rule.kind === 'command' && rule.effect === 'deny' && commandMatches(rule.pattern, canonical)) return 'Decaf denied that command.';
	}
	return null;
}

export function formatGitStatus(stdout: string, linked: boolean): string {
	const lines = stdout.split(/\r?\n/).filter((line) => line.length > 0);
	const header = lines[0]?.startsWith('## ') ? lines[0].slice(3) : null;
	const files = header === null ? lines : lines.slice(1);
	const out: string[] = [];
	if (linked) out.push('Linked work tree.');
	if (header !== null) out.push(...rewriteStatusHeader(header));
	out.push(...files.slice(0, STATUS_FILE_LIMIT));
	if (files.length > STATUS_FILE_LIMIT) out.push('There are more.');
	return out.join('\n');
}

function rewriteStatusHeader(header: string): string[] {
	let text = header;
	let ahead: string | null = null;
	let behind: string | null = null;
	const bracket = text.match(/ \[([^\]]*)\]$/);
	if (bracket?.[1] !== undefined) {
		text = text.slice(0, text.length - bracket[0].length);
		const aheadMatch = bracket[1].match(/(?:^|,\s*)ahead (\d+)/);
		const behindMatch = bracket[1].match(/(?:^|,\s*)behind (\d+)/);
		ahead = aheadMatch?.[1] ?? null;
		behind = behindMatch?.[1] ?? null;
	}
	const tracking: string[] = [];
	if (ahead) tracking.push(`Ahead ${ahead}`);
	if (behind) tracking.push(`Behind ${behind}`);
	if (text === 'HEAD (no branch)') return ['Detached', ...tracking];
	if (text.startsWith('No commits yet on ')) {
		const rest = text.slice('No commits yet on '.length);
		const dot = rest.indexOf('...');
		const branch = dot === -1 ? rest : rest.slice(0, dot);
		const upstream = dot === -1 ? '' : rest.slice(dot + 3);
		const lines = [`No commits yet on ${branch}`];
		if (upstream) lines.push(`Upstream ${upstream}`);
		lines.push(...tracking);
		return lines;
	}
	const dot = text.indexOf('...');
	const branch = dot === -1 ? text : text.slice(0, dot);
	const upstream = dot === -1 ? '' : text.slice(dot + 3);
	const lines = [`Branch ${branch}`, upstream ? `Upstream ${upstream}` : 'No upstream'];
	lines.push(...tracking);
	return lines;
}
