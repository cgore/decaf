export const PROJECT_SIDE_KEY = 'decaf-project-side';
export const CHAT_PROJECT_SIDE_KEY = 'decaf-chat-project-side';

export type ProjectSideFocus = 'project' | 'chat' | 'side' | 'other';
export type ProjectSideHost = 'project' | 'chat';

export function sideIsOpen(saved: unknown): boolean {
	return saved !== 'closed';
}

export function availableProjectSide(
	focus: ProjectSideFocus,
	last: ProjectSideHost | null,
	chatFiled: boolean,
): ProjectSideHost | null {
	const host = focus === 'side' ? last : focus === 'project' || focus === 'chat' ? focus : null;
	if (host === 'project') return 'project';
	if (host === 'chat' && chatFiled) return 'chat';
	return null;
}

export function wantedProjectSide(
	focus: ProjectSideFocus,
	last: ProjectSideHost | null,
	projectOpen: boolean,
	chatOpen: boolean,
	chatFiled: boolean,
): ProjectSideHost | null {
	const host = availableProjectSide(focus, last, chatFiled);
	if (host === 'project' && projectOpen) return 'project';
	if (host === 'chat' && chatOpen) return 'chat';
	return null;
}
