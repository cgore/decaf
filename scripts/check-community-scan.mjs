import { spawnSync } from 'node:child_process';
import { ESLint } from 'eslint';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import stylelint from 'stylelint';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const lines = [];

function rel(file) {
	return path.relative(root, file);
}

const tracked = spawnSync('git', ['ls-files', '--error-unmatch', '--', 'main.js'], {
	cwd: root,
	encoding: 'utf8',
});
if (tracked.status === 0) {
	lines.push('main.js is committed. The scanner warns when the build output is in the repository.');
} else if (tracked.status !== 1) {
	lines.push(tracked.stderr?.trim() || 'git could not say whether main.js is committed.');
}

const eslint = new ESLint({
	cwd: root,
	overrideConfigFile: path.join(root, 'eslint.config.scanner.mjs'),
	errorOnUnmatchedPattern: false,
});
const results = await eslint.lintFiles(['.']);
for (const result of results) {
	for (const message of result.messages) {
		// The date-format test compares its fallback with moment, which is the
		// clock Obsidian ships. The scanner still lists that devDependency.
		if (message.ruleId === 'depend/ban-dependencies' && message.message.includes('"moment"')) continue;
		const security = message.ruleId === 'obsidianmd/rule-custom-message'
			&& message.message.startsWith('[no-new-func]');
		if (!message.fatal && message.severity !== 2 && message.severity !== 1 && !security) continue;
		const where = message.line ? `${rel(result.filePath)}:${message.line}` : rel(result.filePath);
		lines.push(`${where} ${message.message}`);
	}
}

const css = await stylelint.lint({
	cwd: root,
	files: '**/*.css',
	configFile: path.join(root, 'stylelint.config.mjs'),
});
for (const result of css.results) {
	for (const warning of result.warnings) {
		if (warning.severity !== 'error' && warning.severity !== 'warning') continue;
		lines.push(`${rel(result.source)}:${warning.line} ${warning.text}`);
	}
	if (result.errored && result.warnings.length === 0 && result.parseErrors?.length) {
		for (const error of result.parseErrors) {
			lines.push(`${rel(result.source)} ${error.text ?? error}`);
		}
	}
}

if (lines.length > 0) {
	process.stderr.write(`${lines.join('\n')}\n`);
	process.exit(1);
}
