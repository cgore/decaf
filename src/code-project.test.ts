import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatArgv, formatCodeProject, formatTestResult, nodeBinPath, npxPackage, readCodeProject, testCommand } from './code-project';
import { toolStatus } from './tools';

test('a node manifest reports the scripts and a single-file formatter', () => {
	const read = readCodeProject({
		'package.json': JSON.stringify({
			scripts: { build: 'tsc -b', typecheck: 'tsc --noEmit', test: 'vitest run', format: 'prettier --write .' },
			devDependencies: { prettier: '3.0.0', typescript: '5.0.0' },
		}),
	});
	assert.equal('project' in read, true);
	if (!('project' in read)) return;
	assert.equal(formatCodeProject(read), [
		'Node',
		'Manifest: package.json',
		'Build: npm run build',
		'Check: npm run typecheck',
		'Format: npx --no-install prettier',
		'Test: npm test',
	].join('\n'));
});

test('a node manifest falls through when a script is dangerous or a placeholder', () => {
	const read = readCodeProject({
		'package.json': JSON.stringify({
			scripts: {
				lint: 'format C:',
				test: 'echo "Error: no test specified" && exit 1',
			},
			devDependencies: { typescript: '5.0.0', vitest: '2.0.0' },
		}),
		'tsconfig.json': '',
	});
	assert.equal('project' in read, true);
	if (!('project' in read)) return;
	assert.equal(read.project.check?.program, 'npx');
	assert.deepEqual(read.project.check?.args, ['--no-install', 'tsc', '--noEmit', '--pretty', 'false']);
	assert.equal(read.project.test?.args.join(' '), '--no-install vitest run');
	assert.equal(read.project.build, null);
	assert.equal(read.project.format, null);
});

test('a check script that rewrites source is not the checker', () => {
	const read = readCodeProject({
		'package.json': JSON.stringify({
			scripts: { lint: 'eslint . --fix' },
			devDependencies: { typescript: '5.0.0' },
		}),
	});
	if (!('project' in read)) throw new Error('expected a project');
	assert.equal(read.project.check?.args.join(' '), '--no-install tsc --noEmit --pretty false');
});

test('eslint is the check when the project has no TypeScript', () => {
	const read = readCodeProject({
		'package.json': JSON.stringify({ devDependencies: { eslint: '9.0.0' } }),
	});
	if (!('project' in read)) throw new Error('expected a project');
	assert.equal(read.project.check?.args.join(' '), '--no-install eslint . --format unix');
	assert.equal(read.project.format?.label, undefined);
});

test('biome formats when prettier is absent', () => {
	const read = readCodeProject({
		'package.json': JSON.stringify({ devDependencies: { '@biomejs/biome': '1.0.0' } }),
	});
	if (!('project' in read)) throw new Error('expected a project');
	assert.equal(read.project.format?.label, 'npx --no-install biome format');
	assert.equal(read.project.format?.mode, 'stdin');
});

test('an unreadable package.json stays an error when another manifest is present', () => {
	const read = readCodeProject({ 'package.json': '{', 'go.mod': 'module example.com/demo\n' });
	assert.deepEqual(read, { error: 'package.json could not be read.' });
});

test('a rust manifest names cargo and rustfmt', () => {
	const read = readCodeProject({
		'Cargo.toml': '[package]\nname = "demo"\nversion = "0.1.0"\n',
		'go.mod': 'module example.com/demo\n',
	});
	if (!('project' in read)) throw new Error('expected a project');
	const text = formatCodeProject(read);
	assert.match(text, /^Rust/);
	assert.match(text, /Check: cargo check --message-format=short/);
	assert.match(text, /Format: rustfmt/);
	assert.match(text, /Test: cargo test/);
	assert.match(text, /Also found: go\.mod/);
});

test('a go manifest names gofmt and go vet', () => {
	const read = readCodeProject({ 'go.mod': 'module example.com/demo\n\ngo 1.22\n' });
	if (!('project' in read)) throw new Error('expected a project');
	assert.match(formatCodeProject(read), /Check: go vet \.\/\.\.\./);
	assert.match(formatCodeProject(read), /Format: gofmt/);
	assert.deepEqual(readCodeProject({ 'go.mod': 'go 1.22\n' }), { error: 'go.mod could not be read.' });
});

test('a python manifest uses ruff, black, pytest, and poetry when they are declared', () => {
	const ruff = readCodeProject({
		'pyproject.toml': '[project]\nname = "demo"\ndependencies = ["ruff>=0.1", "pytest"]\n',
	});
	if (!('project' in ruff)) throw new Error('expected a project');
	assert.equal(ruff.project.check?.args.join(' '), '-m ruff check --output-format concise');
	assert.equal(ruff.project.format?.label, 'python -m ruff format');
	assert.equal(ruff.project.test?.args.join(' '), '-m pytest');
	const black = readCodeProject({ 'pyproject.toml': '[tool.poetry]\nname = "demo"\n\n[tool.black]\n' });
	if (!('project' in black)) throw new Error('expected a project');
	assert.equal(black.project.build?.program, 'poetry');
	assert.equal(black.project.format?.label, 'python -m black');
	assert.equal(black.project.format?.trailing.join(' '), '-');
	assert.deepEqual(readCodeProject({ 'pyproject.toml': 'name = "demo"\n' }), { error: 'pyproject.toml could not be read.' });
});

test('a folder with no manifest says so', () => {
	assert.deepEqual(readCodeProject({}), { error: 'This folder has no project manifest.' });
	assert.deepEqual(readCodeProject({ 'tsconfig.json': '{}' }), { error: 'This folder has no project manifest.' });
});

test('a formatter argv keeps the file path and a node bin stays inside the package', () => {
	const read = readCodeProject({
		'package.json': JSON.stringify({ devDependencies: { prettier: '3.0.0', '@biomejs/biome': '1.0.0' } }),
	});
	if (!('project' in read) || !read.project.format) throw new Error('expected prettier');
	assert.deepEqual(formatArgv(read.project.format, 'src/main.ts'), ['--no-install', 'prettier', '--stdin-filepath', 'src/main.ts']);
	assert.equal(npxPackage(read.project.format)?.name, 'prettier');
	assert.equal(nodeBinPath('{"bin":"./bin/prettier.cjs"}', 'prettier'), 'bin/prettier.cjs');
	assert.equal(nodeBinPath('{"bin":{"biome":"./bin/biome"}}', 'biome'), 'bin/biome');
	assert.equal(nodeBinPath('{"bin":"../prettier.cjs"}', 'prettier'), null);
});

test('a test target is one extra argument and a failure report keeps the failing lines', () => {
	const node = readCodeProject({
		'package.json': JSON.stringify({ scripts: { test: 'vitest run' } }),
	});
	if (!('project' in node)) throw new Error('expected a project');
	assert.deepEqual(testCommand(node.project, ''), { program: 'npm', args: ['test'] });
	assert.deepEqual(testCommand(node.project, 'src/app.test.ts'), { program: 'npm', args: ['test', '--', 'src/app.test.ts'] });
	assert.equal('error' in testCommand(node.project, 'a&b'), true);
	const go = readCodeProject({ 'go.mod': 'module example.com/demo\n' });
	if (!('project' in go)) throw new Error('expected go');
	assert.deepEqual(testCommand(go.project, './pkg'), { program: 'go', args: ['test', './pkg'] });
	const passed = formatTestResult('npm test', 0, 'ok');
	assert.match(passed, /All tests passed\./);
	const failed = formatTestResult('npm test', 1, 'ok\nFAIL src/app.test.ts\nAssertionError: expected 1\n');
	assert.match(failed, /exit 1/);
	assert.match(failed, /FAIL src\/app\.test\.ts/);
	assert.doesNotMatch(failed, /^ok/m);
	assert.equal(toolStatus('code_test', '{"root":"decaf","target":"src/app.test.ts"}'), 'Running src/app.test.ts…');
	assert.equal(toolStatus('code_test', '{"root":"decaf"}'), 'Running tests in decaf…');
	assert.equal(toolStatus('code_test', '{}'), 'Running tests…');
});

test('code project status names the root', () => {
	assert.equal(toolStatus('code_project', '{"root":"decaf"}'), 'Reading the project in decaf…');
	assert.equal(toolStatus('code_project', '{}'), 'Reading a code project…');
});
