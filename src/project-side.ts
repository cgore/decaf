export const PROJECT_SIDE_KEY = 'decaf-project-side';
export const CHAT_PROJECT_SIDE_KEY = 'decaf-chat-project-side';
export const ROOT_SIDE_KEY = 'decaf-root-side';
export const PROJECT_SIDE_TAB_KEY = 'decaf-project-side-tab';
export const ROOT_SIDE_TAB_KEY = 'decaf-root-side-tab';

export type ProjectSideTab = 'brief' | 'decisions' | 'todos' | 'chats' | 'config';
export type RootSideTab = 'version' | 'config' | 'projects';

export const PROJECT_SIDE_TABS: { id: ProjectSideTab; label: string }[] = [
	{ id: 'brief', label: 'Brief' },
	{ id: 'decisions', label: 'Decisions' },
	{ id: 'todos', label: 'To-dos' },
	{ id: 'chats', label: 'Chats' },
	{ id: 'config', label: 'Config' },
];

export type ProjectSideFocus = 'project' | 'chat' | 'root' | 'side' | 'other';
export type ProjectSideHost = 'project' | 'chat' | 'root';

export function sideIsOpen(saved: unknown): boolean {
	return saved !== 'closed';
}

export function sideChoiceFromCollapsed(collapsed: boolean): 'open' | 'closed' {
	return collapsed ? 'closed' : 'open';
}

export function projectSideIsShown(collapsed: boolean, inRightSplit: boolean, tabShown: boolean): boolean {
	return inRightSplit && !collapsed && tabShown;
}

export function projectSideTab(saved: unknown): ProjectSideTab {
	if (saved === 'decisions' || saved === 'todos' || saved === 'chats' || saved === 'config') return saved;
	return 'brief';
}

export const ROOT_SIDE_TABS: { id: RootSideTab; label: string }[] = [
	{ id: 'projects', label: 'Projects' },
	{ id: 'config', label: 'Config' },
];

export const ROOT_SIDE_TABS_GIT: { id: RootSideTab; label: string }[] = [
	{ id: 'version', label: 'Git' },
	{ id: 'projects', label: 'Projects' },
	{ id: 'config', label: 'Config' },
];

export function rootSideTabs(isRepo: boolean): { id: RootSideTab; label: string }[] {
	return isRepo ? ROOT_SIDE_TABS_GIT : ROOT_SIDE_TABS;
}

export function rootSideTab(saved: unknown, isRepo = false): RootSideTab {
	if (saved === 'config') return 'config';
	if (saved === 'projects') return 'projects';
	if (saved === 'version' && isRepo) return 'version';
	return isRepo ? 'version' : 'projects';
}

export function availableProjectSide(
	focus: ProjectSideFocus,
	last: ProjectSideHost | null,
	chatFiled: boolean,
): ProjectSideHost | null {
	const host = focus === 'side' ? last : focus === 'project' || focus === 'chat' || focus === 'root' ? focus : null;
	if (host === 'project') return 'project';
	if (host === 'root') return 'root';
	if (host === 'chat' && chatFiled) return 'chat';
	return null;
}

export function wantedProjectSide(
	focus: ProjectSideFocus,
	last: ProjectSideHost | null,
	projectOpen: boolean,
	chatOpen: boolean,
	chatFiled: boolean,
	rootOpen = true,
): ProjectSideHost | null {
	const host = availableProjectSide(focus, last, chatFiled);
	if (host === 'project' && projectOpen) return 'project';
	if (host === 'root' && rootOpen) return 'root';
	if (host === 'chat' && chatOpen) return 'chat';
	return null;
}
