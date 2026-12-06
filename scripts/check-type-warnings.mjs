import { ESLint } from 'eslint';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rules = new Set([
	'@typescript-eslint/no-redundant-type-constituents',
	'@typescript-eslint/no-unsafe-argument',
	'@typescript-eslint/no-unsafe-assignment',
]);

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const eslint = new ESLint({ cwd: root });
const results = await eslint.lintFiles(['src/**/*.ts']);
const lines = [];
for (const result of results) {
	for (const message of result.messages) {
		if (message.fatal) {
			lines.push(`${path.relative(root, result.filePath)}:${message.line ?? 0} ${message.message}`);
			continue;
		}
		if (!message.ruleId || !rules.has(message.ruleId)) continue;
		lines.push(`${path.relative(root, result.filePath)}:${message.line ?? 0} ${message.message}`);
	}
}
if (lines.length > 0) {
	process.stderr.write(`${lines.join('\n')}\n`);
	process.exit(1);
}
