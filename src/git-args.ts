// Builds one Git argv list and checks deny rules. No Obsidian and no child process.

import { commandMatches, dangerousCommandReason, type PermissionRule } from './permissions';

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
