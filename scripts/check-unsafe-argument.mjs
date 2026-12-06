import { ESLint } from 'eslint';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const eslint = new ESLint({ cwd: root });
const results = await eslint.lintFiles(['src/**/*.ts']);
const lines = [];
for (const result of results) {
	for (const message of result.messages) {
		if (message.ruleId !== '@typescript-eslint/no-unsafe-argument') continue;
		const place = path.relative(root, result.filePath);
		lines.push(`${place}:${message.line ?? 0} ${message.message}`);
	}
	if (result.messages.some((message) => message.fatal)) {
		for (const message of result.messages) {
			if (!message.fatal) continue;
			lines.push(`${path.relative(root, result.filePath)}:${message.line ?? 0} ${message.message}`);
		}
	}
}
if (lines.length > 0) {
	process.stderr.write(`${lines.join('\n')}\n`);
	process.exit(1);
}
