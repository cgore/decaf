export type DefaultNoteView = 'project' | 'root';

export function defaultNoteView(project: boolean, root: boolean, keptAsNote: boolean): DefaultNoteView | null {
	if (keptAsNote) return null;
	if (project) return 'project';
	if (root) return 'root';
	return null;
}
