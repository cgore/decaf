declare module 'electron' {
	interface ElectronDialogResult {
		canceled?: boolean;
		filePaths?: string[];
	}

	interface ElectronDialog {
		showOpenDialogSync?(options: { title?: string; defaultPath?: string; buttonLabel?: string; properties?: string[] }): string[] | undefined;
		showOpenDialog(options: { title?: string; defaultPath?: string; buttonLabel?: string; properties?: string[] }): Promise<ElectronDialogResult>;
	}

	interface ElectronBridge {
		dialog?: ElectronDialog;
		remote?: { dialog?: ElectronDialog };
		shell?: { openExternal?: (target: string) => Promise<void> | void };
	}

	const electron: ElectronBridge;
	export default electron;
}
