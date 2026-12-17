import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { browserLaunch, directoryDialogStart, loadElectron, pickDirectory } from './desktop';

function place(...parts: string[]): string {
	return path.resolve(path.join(...parts));
}

test('the folder dialog starts at the typed folder, then its parent, then home', () => {
	const root = path.parse(place('.')).root;
	const home = place(root, 'home', 'ada');
	const project = place(home, 'src');
	const missing = place(project, 'missing');
	const exists = (candidate: string) => candidate === root || candidate === home || candidate === project;
	assert.equal(directoryDialogStart(project, home, exists), project);
	assert.equal(directoryDialogStart(missing, home, exists), project);
	assert.equal(directoryDialogStart('notes', home, exists), home);
	assert.equal(directoryDialogStart('', home, exists), home);
	assert.equal(directoryDialogStart('', '', () => false), '');
});

test('an https address opens in the default browser, and the query stays one argument', () => {
	const url = 'https://accounts.google.com/o/oauth2/v2/auth?client_id=a&state=b';
	assert.deepEqual(browserLaunch('win32', url), { program: 'rundll32.exe', args: ['url.dll,FileProtocolHandler', url] });
	assert.equal(browserLaunch('darwin', url)?.program, 'open');
	assert.deepEqual(browserLaunch('linux', url)?.args, [url]);
	assert.equal(browserLaunch('win32', 'javascript:alert(1)'), null);
	assert.equal(browserLaunch('win32', 'https://user:secret@accounts.google.com/'), null);
	assert.equal(browserLaunch('win32', 'https://example.com/\u0000'), null);
});

test('browse uses the folder dialog Obsidian attaches to the window', async () => {
	const previousElectron = 'electron' in window ? window.electron : undefined;
	const previousRequire = 'require' in window ? window.require : undefined;
	const folder = path.resolve('.');
	let title = '';
	let properties: string[] = [];
	let start = '';
	Object.assign(window, {
		electron: {
			remote: {
				dialog: {
					showOpenDialogSync(options: { title?: string; defaultPath?: string; properties?: string[] }) {
						title = options.title ?? '';
						properties = options.properties ?? [];
						start = options.defaultPath ?? '';
						return [folder];
					},
				},
			},
		},
		require: () => {
			throw new Error('require should not run when the window already has the dialog');
		},
	});
	try {
		const chosen = await pickDirectory(folder);
		assert.equal(chosen.path, folder);
		assert.equal(chosen.unavailable, false);
		assert.equal(title, 'Choose a folder');
		assert.equal(start, folder);
		assert.ok(properties.includes('openDirectory'));
	} finally {
		Object.assign(window, { electron: previousElectron, require: previousRequire });
	}
});

test('a missing window dialog loads electron, then the remote dialog', () => {
	const dialog = { showOpenDialogSync: () => ['/vault'] };
	const electron = { shell: { openExternal: () => undefined } };
	const names: string[] = [];
	const loaded = loadElectron({
		require(name: string) {
			names.push(name);
			if (name === 'electron') return electron;
			if (name === '@electron/remote') return { dialog };
			throw new Error(name);
		},
	});
	assert.equal(loaded?.remote?.dialog, dialog);
	assert.equal(loaded, electron);
	assert.deepEqual(names, ['electron', '@electron/remote']);
});
