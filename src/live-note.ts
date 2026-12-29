import type { App, TFile, View } from 'obsidian';

export interface LiveNoteView {
	file: TFile | null;
	liveNoteText(): string | null;
	setLiveNoteText(text: string): void;
}

export function isLiveNoteView(view: View): view is View & LiveNoteView {
	return 'liveNoteText' in view && typeof view.liveNoteText === 'function'
		&& 'setLiveNoteText' in view && typeof view.setLiveNoteText === 'function';
}

export function liveNoteView(app: App, file: TFile): (View & LiveNoteView) | null {
	let found: (View & LiveNoteView) | null = null;
	app.workspace.iterateAllLeaves((leaf) => {
		if (found || leaf.isDeferred) return;
		const view = leaf.view;
		if (!isLiveNoteView(view) || view.file?.path !== file.path) return;
		found = view;
	});
	return found;
}

export function liveNoteText(app: App, file: TFile): string | null {
	return liveNoteView(app, file)?.liveNoteText() ?? null;
}
