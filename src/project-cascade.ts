// Settings for one chat: Decaf defaults, then each project from the outside in, then a note-only override.
// Nothing here talks to Obsidian.

import { frontmatterAccount, frontmatterModel, frontmatterValue, type ApprovalMode } from './chat-format';
import { parseContext } from './models';
import { NOTE_ACCOUNT_KEY, NOTE_APPROVE_KEY, NOTE_MODEL_KEY, noteOnlyFlag, storedApproval } from './project-note';

export interface ChatDefaults {
	accountId: string | null;
	approval: ApprovalMode;
}

export interface ResolvedChatSettings {
	accountId: string | null;
	model: string | null;
	context: number | null;
	effort: string | null;
	approval: ApprovalMode;
	accountFrom: 'chat' | 'project' | 'default';
	modelFrom: 'chat' | 'project' | 'default';
	approvalFrom: 'chat' | 'project' | 'default';
	noteAccount: boolean;
	noteModel: boolean;
	noteApprove: boolean;
}

export function projectMarkdowns(project: string | readonly string[] | null): string[] {
	if (!project) return [];
	if (typeof project === 'string') return [project];
	return [...project];
}

export function resolveChatSettings(chat: string, project: string | readonly string[] | null, defaults: ChatDefaults): ResolvedChatSettings {
	const chain = projectMarkdowns(project);
	const filed = chain.length > 0;
	const noteAccount = filed && noteOnlyFlag(chat, NOTE_ACCOUNT_KEY);
	const noteModel = filed && noteOnlyFlag(chat, NOTE_MODEL_KEY);
	const noteApprove = filed && noteOnlyFlag(chat, NOTE_APPROVE_KEY);

	const chatAccount = frontmatterAccount(chat);
	const projectAccount = nearestFrontmatter(chain, frontmatterAccount);
	let accountId = defaults.accountId;
	let accountFrom: ResolvedChatSettings['accountFrom'] = 'default';
	if (!filed && chatAccount) {
		accountId = chatAccount;
		accountFrom = 'chat';
	} else if (filed && noteAccount && chatAccount) {
		accountId = chatAccount;
		accountFrom = 'chat';
	} else if (filed && projectAccount) {
		accountId = projectAccount;
		accountFrom = 'project';
	} else if (!filed && !chatAccount) {
		accountId = defaults.accountId;
		accountFrom = 'default';
	}

	const chatModel = frontmatterModel(chat);
	const projectModel = nearestFrontmatter(chain, frontmatterModel);
	let model = chatModel;
	let context = parseContext(frontmatterValue(chat, 'context'));
	let effort = frontmatterValue(chat, 'effort');
	let modelFrom: ResolvedChatSettings['modelFrom'] = chatModel ? 'chat' : 'default';
	if (filed && !noteModel) {
		model = projectModel;
		context = nearestContext(chain);
		effort = nearestFrontmatter(chain, (markdown) => frontmatterValue(markdown, 'effort'));
		modelFrom = projectModel ? 'project' : 'default';
	} else if (filed && noteModel) {
		modelFrom = chatModel ? 'chat' : 'default';
	}

	const chatApproval = storedApproval(chat);
	const projectApproval = nearestApproval(chain);
	let approval = defaults.approval;
	let approvalFrom: ResolvedChatSettings['approvalFrom'] = 'default';
	if (!filed) {
		approval = chatApproval ?? 'ask';
		approvalFrom = chatApproval ? 'chat' : 'default';
	} else if (noteApprove) {
		approval = chatApproval ?? 'ask';
		approvalFrom = 'chat';
	} else if (projectApproval) {
		approval = projectApproval;
		approvalFrom = 'project';
	}

	return {
		accountId,
		model,
		context,
		effort,
		approval,
		accountFrom,
		modelFrom,
		approvalFrom,
		noteAccount,
		noteModel,
		noteApprove,
	};
}

function nearestFrontmatter(chain: readonly string[], read: (markdown: string) => string | null): string | null {
	for (let i = chain.length - 1; i >= 0; i -= 1) {
		const value = read(chain[i] ?? '');
		if (value) return value;
	}
	return null;
}

function nearestContext(chain: readonly string[]): number | null {
	for (let i = chain.length - 1; i >= 0; i -= 1) {
		const value = parseContext(frontmatterValue(chain[i] ?? '', 'context'));
		if (value !== null) return value;
	}
	return null;
}

function nearestApproval(chain: readonly string[]): ReturnType<typeof storedApproval> {
	for (let i = chain.length - 1; i >= 0; i -= 1) {
		const value = storedApproval(chain[i] ?? '');
		if (value) return value;
	}
	return null;
}

export function modelForAccount(projectModel: string | null, accountModels: readonly string[] | null): string | null {
	if (!projectModel) return null;
	if (!accountModels || accountModels.length === 0) return projectModel;
	return accountModels.includes(projectModel) ? projectModel : null;
}
