// Opens a folder with the same dialog Obsidian uses to open a vault.
// Obsidian exposes Electron on window.require. A dynamic import() does not see it, so the dialog never opened.
// The synchronous call navigates on Windows, Mac, and Linux. The async call does not.

import { spawn } from 'child_process';
import { statSync } from 'fs';
import { homedir } from 'os';
import path from 'path';

interface ElectronDialogResult {
	canceled?: boolean;
	filePaths?: string[];
}

interface OpenDialogOptions {
	title?: string;
	defaultPath?: string;
	buttonLabel?: string;
	properties?: string[];
}

interface ElectronDialog {
	showOpenDialogSync?: (options: OpenDialogOptions) => string[] | undefined;
	showOpenDialog?: (options: OpenDialogOptions) => Promise<ElectronDialogResult>;
}

interface ElectronBridge {
	dialog?: ElectronDialog;
	remote?: { dialog?: ElectronDialog };
	shell?: { openExternal?: (target: string) => Promise<void> | void };
}

const FOLDER_PROPERTIES = ['openDirectory', 'createDirectory', 'dontAddToRecent'];

export function directoryDialogStart(typed: string, home: string, exists: (candidate: string) => boolean): string {
	const trimmed = typed.trim();
	if (path.isAbsolute(trimmed)) {
		let current = path.resolve(trimmed);
		for (let step = 0; step < 8; step += 1) {
			if (exists(current)) return current;
			const parent = path.dirname(current);
			if (parent === current) break;
			current = parent;
		}
	}
	const start = home.trim();
	if (start && exists(start)) return path.resolve(start);
	return '';
}

export interface ElectronHost {
	electron?: unknown;
	require?: unknown;
}

export function loadElectron(host: object): ElectronBridge | null {
	const record = readHost(host);
	const existing = moduleValue(record.electron);
	if (folderDialog(existing)) return existing;
	const req = isRequire(record.require) ? record.require : null;
	const loaded = (req ? requireBridge(req, 'electron') : null) ?? existing;
	if (!loaded) return null;
	if (folderDialog(loaded) || !req) return loaded;
	const remote = requireBridge(req, '@electron/remote');
	if (remote?.dialog) loaded.remote = { dialog: remote.dialog };
	return loaded;
}

export function browserLaunch(platform: string, url: string): { program: string; args: string[] } | null {
	if (!isBrowserUrl(url)) return null;
	if (platform === 'win32') return { program: 'rundll32.exe', args: ['url.dll,FileProtocolHandler', url] };
	if (platform === 'darwin') return { program: 'open', args: [url] };
	if (platform === 'linux') return { program: 'xdg-open', args: [url] };
	return null;
}

export async function openExternal(url: string): Promise<void> {
	const launch = browserLaunch(process.platform, url);
	if (!launch) throw new Error('Could not open the browser.');
	try {
		await startProgram(launch.program, launch.args);
	} catch {
		const open = loadElectron(window)?.shell?.openExternal;
		if (!open) throw new Error('Could not open the browser.');
		await Promise.resolve(open(url));
	}
}

export async function pickFile(): Promise<{ path: string | null; unavailable: boolean }> {
	return pickDialog({
		title: 'Choose a file',
		buttonLabel: 'Select file',
		properties: ['openFile', 'dontAddToRecent'],
	}, '');
}

export async function pickDirectory(typed = ''): Promise<{ path: string | null; unavailable: boolean }> {
	return pickDialog({
		title: 'Choose a folder',
		buttonLabel: 'Select folder',
		properties: FOLDER_PROPERTIES,
	}, typed);
}

async function pickDialog(base: OpenDialogOptions, typed: string): Promise<{ path: string | null; unavailable: boolean }> {
	try {
		const bridge = loadElectron(window);
		const dialog = bridge?.remote?.dialog?.showOpenDialogSync ? bridge.remote.dialog : bridge?.dialog;
		if (!dialog?.showOpenDialogSync && !dialog?.showOpenDialog) return { path: null, unavailable: true };
		const options: OpenDialogOptions = { ...base };
		const start = directoryDialogStart(typed, homedir(), directoryExists);
		if (start) options.defaultPath = start;
		const chosen = dialog.showOpenDialogSync
			? dialog.showOpenDialogSync(options)
			: (await dialog.showOpenDialog?.(options))?.filePaths;
		const folder = chosen?.[0];
		if (!folder) return { path: null, unavailable: false };
		return { path: folder, unavailable: false };
	} catch {
		return { path: null, unavailable: true };
	}
}

function hasControlCharacter(value: string): boolean {
	for (let index = 0; index < value.length; index += 1) {
		const code = value.charCodeAt(index);
		if (code <= 31 || code === 127) return true;
	}
	return false;
}

function isBrowserUrl(value: string): boolean {
	if (!value || value.length > 8000 || hasControlCharacter(value)) return false;
	let url: URL;
	try {
		url = new URL(value);
	} catch {
		return false;
	}
	if (url.username || url.password) return false;
	return url.protocol === 'https:' || url.protocol === 'http:';
}

function startProgram(program: string, args: string[]): Promise<void> {
	return new Promise((resolve, reject) => {
		let settled = false;
		const child = spawn(program, args, { detached: true, stdio: 'ignore', windowsHide: true });
		child.once('error', () => {
			if (settled) return;
			settled = true;
			reject(new Error('Could not open the browser.'));
		});
		child.once('spawn', () => {
			if (settled) return;
			settled = true;
			child.unref();
			resolve();
		});
	});
}

function readHost(host: object): ElectronHost {
	const record: ElectronHost = {};
	if ('electron' in host) record.electron = host.electron;
	if ('require' in host) record.require = host.require;
	return record;
}

function folderDialog(bridge: ElectronBridge | null): boolean {
	const dialog = bridge?.remote?.dialog;
	return !!dialog && (!!dialog.showOpenDialogSync || !!dialog.showOpenDialog);
}

function requireBridge(req: (name: string) => unknown, name: string): ElectronBridge | null {
	try {
		return moduleValue(req(name));
	} catch {
		return null;
	}
}

function isRequire(value: unknown): value is (name: string) => unknown {
	return typeof value === 'function';
}

function moduleValue(loaded: unknown): ElectronBridge | null {
	if (!isElectronBridge(loaded)) return null;
	if (loaded.dialog || loaded.shell || loaded.remote) return loaded;
	if (isElectronBridge(loaded.default)) return loaded.default;
	return loaded;
}

function isElectronBridge(value: unknown): value is ElectronBridge & { default?: unknown } {
	return !!value && typeof value === 'object';
}

function directoryExists(candidate: string): boolean {
	try {
		return statSync(candidate).isDirectory();
	} catch {
		return false;
	}
}
