import assert from 'node:assert/strict';
import { test } from 'node:test';
import { diagnosticFile, formatDiagnostics, parseDiagnostics, sameCodePath } from './code-diagnostics';

test('checker lines become file, line, and message', () => {
	const text = [
		'src/main.ts(4,2): error TS2322: Type \'string\' is not assignable to type \'number\'.',
		'src/main.ts:8:1: \'x\' is defined but never used. [Error/no-unused-vars]',
		'src/main.rs:10:5: error[E0425]: cannot find value `x` in this scope',
		'./main.go:3:2: undefined: fmt',
		'src/main.py:1:8: F401 `os` imported but unused',
		'note.go:4: missing return',
		'\u001b[31msrc/color.ts\u001b[0m:2:1: error: nope',
		'npm ERR! missing script: typecheck',
		'https://example.com:1:1: not a file',
	].join('\n');
	const items = parseDiagnostics(text);
	assert.deepEqual(items.map((item) => `${item.file}:${item.line}:${item.column ?? ''}: ${item.message}`), [
		'src/main.ts:4:2: error TS2322: Type \'string\' is not assignable to type \'number\'.',
		'src/main.ts:8:1: \'x\' is defined but never used. [Error/no-unused-vars]',
		'src/main.rs:10:5: error[E0425]: cannot find value `x` in this scope',
		'main.go:3:2: undefined: fmt',
		'src/main.py:1:8: F401 `os` imported but unused',
		'note.go:4:: missing return',
		'src/color.ts:2:1: error: nope',
	]);
	assert.equal(sameCodePath('src/main.ts', 'src'), true);
	assert.equal(sameCodePath('src/main.ts', 'src/main.ts'), true);
	assert.equal(sameCodePath('src/main.ts', 'src/main'), false);
	assert.equal(diagnosticFile('C:/Code/Decaf/src/main.ts', 'C:/Code/Decaf'), 'src/main.ts');
	assert.equal(diagnosticFile('src/main.ts', 'C:/Code/Decaf'), 'src/main.ts');
});

test('a long diagnostic list stops at 40', () => {
	const items = Array.from({ length: 41 }, (_, index) => ({
		file: 'src/main.ts',
		line: index + 1,
		column: 1,
		message: 'error',
	}));
	const text = formatDiagnostics(items);
	assert.equal(text.split('\n').length, 41);
	assert.match(text, /More problems were left out\.$/);
	assert.equal(formatDiagnostics([]), 'No problems.');
});
