import { ESLint } from 'eslint';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const rules = new Set([
	'@typescript-eslint/no-redundant-type-constituents',
	'@typescript-eslint/no-unnecessary-type-assertion',
	'@typescript-eslint/no-unsafe-argument',
	'@typescript-eslint/no-unsafe-assignment',
	'@typescript-eslint/no-unused-vars',
	'no-control-regex',
	'no-useless-escape',
	'obsidianmd/detach-leaves',
	'obsidianmd/hardcoded-config-path',
	'obsidianmd/prefer-window-timers',
]);

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const eslint = new ESLint({ cwd: root });
const configured = await eslint.calculateConfigForFile(path.join(root, 'src', 'main.ts'));
const lines = [];
for (const rule of rules) {
	const setting = configured.rules?.[rule];
	const severity = Array.isArray(setting) ? setting[0] : setting;
	if (severity !== 'error' && severity !== 2) lines.push(`src/main.ts:0 ${rule} is not checked`);
}
const results = await eslint.lintFiles(['src/**/*.ts']);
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
