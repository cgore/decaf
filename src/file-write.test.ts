import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, symlink, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';
import { test } from 'node:test';
import { applyFileWrite, placeInRoot } from './file-write';

function placedError(result: { absolute: string } | { error: string }): string {
	return 'error' in result ? result.error : '';
}

test('a write stays inside the root and creates a missing parent', async () => {
	const root = await mkdtemp(path.join(tmpdir(), 'decaf-root-'));
	try {
		const outside = path.join(path.dirname(root), 'outside.txt');
		assert.equal(placedError(await placeInRoot(root, '../outside.txt')), 'That path cannot leave the root.');
		assert.equal(placedError(await placeInRoot(root, 'src/.git/config')), 'That path cannot leave the root.');
		await applyFileWrite({
			kind: 'file',
			title: 'Write src/main.ts',
			body: '',
			note: '',
			preview: '',
			rootFolder: root,
			relative: 'src/main.ts',
			before: null,
			after: 'export const answer = 42;\n',
			hunks: null,
		});
		assert.equal(await readFile(path.join(root, 'src', 'main.ts'), 'utf8'), 'export const answer = 42;\n');
		await writeFile(path.join(root, 'src', 'main.ts'), 'export const answer = 1;\n');
		await applyFileWrite({
			kind: 'file',
			title: 'Write src/main.ts',
			body: '',
			note: '',
			preview: '',
			rootFolder: root,
			relative: 'src/main.ts',
			before: 'export const answer = 1;\n',
			after: 'export const answer = 42;\n',
			hunks: [{ oldString: 'answer = 1', newString: 'answer = 42' }],
		});
		assert.equal(await readFile(path.join(root, 'src', 'main.ts'), 'utf8'), 'export const answer = 42;\n');
		await applyFileWrite({
			kind: 'file',
			title: 'Format src/main.ts',
			body: '',
			note: '',
			preview: '',
			rootFolder: root,
			relative: 'src/main.ts',
			before: 'export const answer = 42;\n',
			after: 'export const answer = 42\n',
			hunks: null,
		});
		assert.equal(await readFile(path.join(root, 'src', 'main.ts'), 'utf8'), 'export const answer = 42\n');
		await assert.rejects(() => applyFileWrite({
			kind: 'file',
			title: 'Format src/main.ts',
			body: '',
			note: '',
			preview: '',
			rootFolder: root,
			relative: 'src/main.ts',
			before: 'export const answer = 1;\n',
			after: 'export const answer = 2;\n',
			hunks: null,
		}), /The note changed/);
		const missing = await placeInRoot(path.join(root, 'missing'), 'a.txt');
		assert.equal('error' in missing ? missing.error : '', 'That root folder is missing.');
		assert.equal(await readFile(outside, 'utf8').catch(() => ''), '');
	} finally {
		await rm(root, { recursive: true, force: true });
	}
});

test('a symlink that leaves the root is refused', async () => {
	const root = await mkdtemp(path.join(tmpdir(), 'decaf-root-'));
	const outside = await mkdtemp(path.join(tmpdir(), 'decaf-out-'));
	try {
		await symlink(outside, path.join(root, 'link'), 'junction');
		const placed = await placeInRoot(root, 'link/note.txt');
		assert.equal('error' in placed, true);
	} catch (error) {
		const code = (error as { code?: string }).code;
		if (code !== 'EPERM' && code !== 'ENOTSUP') throw error;
	} finally {
		await rm(path.join(root, 'link'), { force: true });
		await rm(root, { recursive: true, force: true });
		await rm(outside, { recursive: true, force: true });
	}
});
