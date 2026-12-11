// Reads a code root's manifest and the commands Decaf can run for it.
// The read does not run those commands.

import { dangerousCommandReason } from './permissions';

export const CODE_MANIFESTS = ['package.json', 'Cargo.toml', 'go.mod', 'pyproject.toml'] as const;
export const CODE_PROJECT_FILES = [...CODE_MANIFESTS, 'tsconfig.json'] as const;

export interface CodeCommand {
	program: string;
	args: string[];
}

export interface CodeFormat {
	program: string;
	args: string[];
	mode: 'stdin' | 'stdout';
	label: string;
	trailing: string[];
	packageName: string | null;
}

export interface CodeProject {
	kind: 'node' | 'rust' | 'go' | 'python';
	label: string;
	manifest: string;
	build: CodeCommand | null;
	check: CodeCommand | null;
	format: CodeFormat | null;
	test: CodeCommand | null;
}

export function formatArgv(format: CodeFormat, relative: string): string[] {
	return [...format.args, relative, ...format.trailing];
}

export function npxPackage(format: CodeFormat): { name: string; command: string; flags: string[] } | null {
	if (format.program !== 'npx') return null;
	const index = format.args.indexOf('--no-install');
	const command = format.args[index + 1];
	if (!command) return null;
	return { name: format.packageName || command, command, flags: format.args.slice(index + 2) };
}

export function nodeBinPath(packageJson: string, command: string): string | null {
	let value: unknown;
	try {
		value = JSON.parse(stripBom(packageJson));
	} catch {
		return null;
	}
	if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
	const bin = (value as Record<string, unknown>).bin;
	const named = typeof bin === 'string' ? bin : bin && typeof bin === 'object' && !Array.isArray(bin) ? (bin as Record<string, unknown>)[command] : null;
	if (typeof named !== 'string') return null;
	const text = named.trim().replace(/\\/g, '/').replace(/^\.\//, '');
	if (!text || text.startsWith('/') || text.split('/').some((part) => part === '..' || part.length === 0)) return null;
	return text;
}

const TEST_TARGET = /^[A-Za-z0-9_./:+@=\\-]+$/;
const TEST_FAILURE = /(?:^|\s)(?:FAIL|FAILED|not ok|AssertionError|panic(?:ked)?)(?:\b|:)|[✘✖×●]/i;

export function testCommand(project: CodeProject, target: string): CodeCommand | { error: string } {
	if (!project.test) return { error: 'This project has no test command.' };
	const cleaned = target.trim();
	if (!cleaned) return { program: project.test.program, args: [...project.test.args] };
	if (cleaned.length > 500 || !TEST_TARGET.test(cleaned)) return { error: 'That test target cannot be passed to the command.' };
	const args = project.kind === 'go' ? ['test', cleaned]
		: project.kind === 'node' && (project.test.args[0] === 'test' || project.test.args[0] === 'run') ? [...project.test.args, '--', cleaned]
			: [...project.test.args, cleaned];
	return { program: project.test.program, args };
}

export function formatTestResult(command: string, status: number | null, output: string): string {
	if (status === 0) return `${command}\nAll tests passed.`;
	const lines = output.split(/\r?\n/).map((line) => line.trimEnd()).filter((line) => line.trim().length > 0);
	const hits = lines.filter((line) => TEST_FAILURE.test(line));
	const chosen = (hits.length > 0 ? hits : lines.slice(-20)).slice(0, 40);
	const body = chosen.join('\n');
	const more = (hits.length > 0 ? hits.length : lines.slice(-20).length) > 40 ? '\nMore failures were left out.' : '';
	const label = status === null ? 'unknown' : String(status);
	return body ? `${command}\nexit ${label}\n${body}${more}` : `${command}\nexit ${label}\n(no output)`;
}

export function commandText(command: CodeCommand | null): string {
	if (!command) return 'none';
	return [command.program, ...command.args].join(' ');
}

export function formatCodeProject(found: { project: CodeProject; also: readonly string[] }): string {
	const project = found.project;
	const lines = [
		project.label,
		`Manifest: ${project.manifest}`,
		`Build: ${commandText(project.build)}`,
		`Check: ${commandText(project.check)}`,
		`Format: ${project.format?.label ?? 'none'}`,
		`Test: ${commandText(project.test)}`,
	];
	if (found.also.length > 0) lines.push(`Also found: ${found.also.join(', ')}`);
	return lines.join('\n');
}

export function readCodeProject(files: Readonly<Record<string, string>>): { project: CodeProject; also: string[] } | { error: string } {
	const present = CODE_MANIFESTS.filter((name) => typeof files[name] === 'string');
	const chosen = present[0];
	if (!chosen) return { error: 'This folder has no project manifest.' };
	const text = stripBom(files[chosen] ?? '');
	const project = chosen === 'package.json' ? readNode(text, files)
		: chosen === 'Cargo.toml' ? readRust(text)
			: chosen === 'go.mod' ? readGo(text)
				: readPython(text);
	if ('error' in project) return project;
	return { project, also: present.slice(1) };
}

function readNode(text: string, files: Readonly<Record<string, string>>): CodeProject | { error: string } {
	let value: unknown;
	try {
		value = JSON.parse(text);
	} catch {
		return { error: 'package.json could not be read.' };
	}
	if (!value || typeof value !== 'object' || Array.isArray(value)) return { error: 'package.json could not be read.' };
	const pkg = value as Record<string, unknown>;
	const typescript = hasDep(pkg, 'typescript') || typeof files['tsconfig.json'] === 'string';
	return {
		kind: 'node',
		label: 'Node',
		manifest: 'package.json',
		build: npmScript(pkg, ['build']),
		check: npmCheck(pkg) ?? nodeCheck(pkg, typescript),
		format: nodeFormat(pkg),
		test: nodeTest(pkg),
	};
}

function readRust(text: string): CodeProject | { error: string } {
	if (!/^\s*\[(?:package|workspace)\]/m.test(text)) return { error: 'Cargo.toml could not be read.' };
	return {
		kind: 'rust',
		label: 'Rust',
		manifest: 'Cargo.toml',
		build: { program: 'cargo', args: ['build'] },
		check: { program: 'cargo', args: ['check', '--message-format=short'] },
		format: { program: 'rustfmt', args: ['--emit', 'stdout'], mode: 'stdout', label: 'rustfmt', trailing: [], packageName: null },
		test: { program: 'cargo', args: ['test'] },
	};
}

function readGo(text: string): CodeProject | { error: string } {
	if (!/^module\s+\S+/m.test(text)) return { error: 'go.mod could not be read.' };
	return {
		kind: 'go',
		label: 'Go',
		manifest: 'go.mod',
		build: { program: 'go', args: ['build', './...'] },
		check: { program: 'go', args: ['vet', './...'] },
		format: { program: 'gofmt', args: [], mode: 'stdout', label: 'gofmt', trailing: [], packageName: null },
		test: { program: 'go', args: ['test', './...'] },
	};
}

function readPython(text: string): CodeProject | { error: string } {
	if (!/^\s*\[/m.test(text)) return { error: 'pyproject.toml could not be read.' };
	const ruff = pyprojectHas(text, 'ruff');
	const black = pyprojectHas(text, 'black');
	const pytest = pyprojectHas(text, 'pytest');
	return {
		kind: 'python',
		label: 'Python',
		manifest: 'pyproject.toml',
		build: /^\s*\[tool\.poetry\]/m.test(text) ? { program: 'poetry', args: ['build'] }
			: /^\s*\[build-system\]/m.test(text) ? { program: 'python', args: ['-m', 'build'] }
				: null,
		check: ruff ? { program: 'python', args: ['-m', 'ruff', 'check', '--output-format', 'concise'] } : null,
		format: ruff
			? { program: 'python', args: ['-m', 'ruff', 'format', '--stdin-filename'], mode: 'stdin', label: 'python -m ruff format', trailing: [], packageName: null }
			: black
				? { program: 'python', args: ['-m', 'black', '--stdin-filename'], mode: 'stdin', label: 'python -m black', trailing: ['-'], packageName: null }
				: null,
		test: pytest ? { program: 'python', args: ['-m', 'pytest'] } : null,
	};
}

function nodeCheck(pkg: Record<string, unknown>, typescript: boolean): CodeCommand | null {
	if (typescript) return { program: 'npx', args: ['--no-install', 'tsc', '--noEmit', '--pretty', 'false'] };
	if (hasDep(pkg, 'eslint')) return { program: 'npx', args: ['--no-install', 'eslint', '.', '--format', 'unix'] };
	return null;
}

function nodeFormat(pkg: Record<string, unknown>): CodeFormat | null {
	if (hasDep(pkg, 'prettier')) {
		return { program: 'npx', args: ['--no-install', 'prettier', '--stdin-filepath'], mode: 'stdin', label: 'npx --no-install prettier', trailing: [], packageName: 'prettier' };
	}
	if (hasDep(pkg, '@biomejs/biome')) {
		return { program: 'npx', args: ['--no-install', 'biome', 'format', '--stdin-file-path'], mode: 'stdin', label: 'npx --no-install biome format', trailing: [], packageName: '@biomejs/biome' };
	}
	return null;
}

function nodeTest(pkg: Record<string, unknown>): CodeCommand | null {
	const body = scriptBody(pkg, 'test');
	if (body && !/no test specified/i.test(body)) {
		const command = npmRun('test', body);
		if (command) return command;
	}
	if (hasDep(pkg, 'vitest')) return { program: 'npx', args: ['--no-install', 'vitest', 'run'] };
	if (hasDep(pkg, 'jest')) return { program: 'npx', args: ['--no-install', 'jest', '--watchAll=false'] };
	return null;
}

function npmCheck(pkg: Record<string, unknown>): CodeCommand | null {
	for (const name of ['typecheck', 'type-check', 'check', 'lint']) {
		const body = scriptBody(pkg, name);
		if (!body || rewritesSource(body)) continue;
		const command = npmRun(name, body);
		if (command) return command;
	}
	return null;
}

function rewritesSource(body: string): boolean {
	return /(?:^|\s)(?:--fix|--write|--apply|-w)(?:\s|=|$)/.test(body);
}

function npmScript(pkg: Record<string, unknown>, names: readonly string[]): CodeCommand | null {
	for (const name of names) {
		const body = scriptBody(pkg, name);
		if (!body) continue;
		const command = npmRun(name, body);
		if (command) return command;
	}
	return null;
}

function npmRun(name: string, body: string): CodeCommand | null {
	if (!/^[A-Za-z0-9:_-]+$/.test(name)) return null;
	if (body.length > 4000 || dangerousCommandReason(body)) return null;
	if (name === 'test') return { program: 'npm', args: ['test'] };
	return { program: 'npm', args: ['run', name] };
}

function scriptBody(pkg: Record<string, unknown>, name: string): string | null {
	const scripts = table(pkg.scripts);
	const value = scripts[name];
	if (typeof value !== 'string') return null;
	const text = value.trim();
	return text ? text : null;
}

function hasDep(pkg: Record<string, unknown>, name: string): boolean {
	for (const key of ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']) {
		if (Object.prototype.hasOwnProperty.call(table(pkg[key]), name)) return true;
	}
	return false;
}

function table(value: unknown): Record<string, unknown> {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
	return value as Record<string, unknown>;
}

function pyprojectHas(text: string, name: string): boolean {
	if (text.includes(`[tool.${name}]`)) return true;
	const assignment = new RegExp(`(^|\\n)\\s*["']?${name}["']?\\s*=`, 'm');
	if (assignment.test(text)) return true;
	return new RegExp(`["']${name}(?:\\[|["'\\s<>=!~]|$)`).test(text);
}

function stripBom(text: string): string {
	return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}
