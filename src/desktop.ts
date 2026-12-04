interface ElectronDialogResult {
	canceled?: boolean;
	filePaths?: string[];
}

interface ElectronDialog {
	showOpenDialog(options: { properties?: string[] }): Promise<ElectronDialogResult>;
}

interface ElectronBridge {
	dialog?: ElectronDialog;
	remote?: { dialog?: ElectronDialog };
	shell?: { openExternal?: (target: string) => Promise<void> | void };
}

export async function openExternal(url: string): Promise<void> {
	const bridge = await electronBridge();
	const open = bridge?.shell?.openExternal;
	if (!open) throw new Error('Could not open the browser.');
	await Promise.resolve(open(url)).catch(() => undefined);
}

export async function pickDirectory(): Promise<{ path: string | null; unavailable: boolean }> {
	try {
		const bridge = await electronBridge();
		const dialog = bridge?.dialog ?? bridge?.remote?.dialog;
		if (!dialog?.showOpenDialog) return { path: null, unavailable: true };
		const result = await dialog.showOpenDialog({ properties: ['openDirectory'] });
		if (result.canceled) return { path: null, unavailable: false };
		return { path: result.filePaths?.[0] ?? null, unavailable: false };
	} catch {
		return { path: null, unavailable: true };
	}
}

async function electronBridge(): Promise<ElectronBridge | null> {
	try {
		return moduleValue(await import('electron'));
	} catch {
		return null;
	}
}

function moduleValue(loaded: unknown): ElectronBridge | null {
	if (!loaded || typeof loaded !== 'object') return null;
	const record = loaded as { default?: unknown; dialog?: unknown; shell?: unknown; remote?: unknown };
	if (record.dialog || record.shell || record.remote) return record as object;
	if (record.default && typeof record.default === 'object') return record.default;
	return record as object;
}
