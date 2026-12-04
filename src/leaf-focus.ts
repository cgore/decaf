import type { App, WorkspaceLeaf } from 'obsidian';

export function leafIsFocused(container: HTMLElement): boolean {
	const doc = container.ownerDocument;
	if (!doc.hasFocus()) return false;
	let node: HTMLElement | null = container;
	while (node) {
		if (node.classList.contains('workspace-leaf')) return node.classList.contains('mod-active');
		node = node.parentElement;
	}
	return false;
}

export function focusedLeaf(app: App): WorkspaceLeaf | null {
	let found: WorkspaceLeaf | null = null;
	app.workspace.iterateAllLeaves((leaf) => {
		if (found) return;
		if (leafIsFocused(leaf.view.containerEl)) found = leaf;
	});
	return found;
}
