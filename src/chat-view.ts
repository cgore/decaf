import { existsSync } from 'fs';
import path from 'path';
import { Component, FileView, HoverPopover, Keymap, MarkdownRenderer, Menu, Notice, Platform, Scope, setIcon, TFile, WorkspaceLeaf, type KeymapEventHandler, type ViewStateResult } from 'obsidian';
import { chatCanSend, connectionCanSend, defaultConnection, providerById, resolveChatConnection, usesServerModels, type Connection } from './connections';
import { applyBaseEdit, applyBookmark, applyImageSave, applyNoteCreate, applyNoteEdit, applyNoteMove, applyNoteTrash, applyPdfSave, applyTagPages, applyTagRename, forgetNoteEdits } from './apply-edit';
import { describeScene, type ExcalidrawAdd, type ExcalidrawCreate, type ExcalidrawExport } from './excalidraw';
import { applyExcalidrawAdd, applyExcalidrawCreate, applyExcalidrawExport, excalidrawEnabled } from './excalidraw-host';
import { applyTemplaterApply, applyTemplaterCreate, applyTemplaterInsert, applyTemplaterRun, templaterEnabled } from './templater-host';
import { describeTemplaterApply, describeTemplaterCreate, describeTemplaterInsert, describeTemplaterRun, type TemplaterApply, type TemplaterCreate, type TemplaterInsert, type TemplaterRun } from './templater';
import { applyPlugin } from './plugin-host';
import { appendMessage, chatPageKeepsFile, closeOpenFence, formatMessageTime, frontmatterAccount, isDecafChatMarkdown, parseChat, runMarks, setChatAccount, setChatApproval, setChatChoice, splitReasoning, spokenForModel, stableStreamCut, withReasoning, type ApprovalMode, type ChatRun, type ParsedChat } from './chat-format';
import { completeChat, DECAF_SYSTEM_PROMPT, listLmStudioModels, listModels, loadLmStudioModel, preferLmStudioModelDevice, unloadLmStudioModel } from './client';
import { loadContextForModel } from './lmstudio';
import { emptyListedModelFilter, emptyListedModelSort, listedModelById, type ListedModel, type ListedModelFilter, type ListedModelSort } from './model-list';
import { listedModelRowKey, modelOnSeveralMachines } from './lmstudio-link';
import { renderServerModelList } from './server-model-picker';
import { formatElapsed, ReplyControl, ReplyStoppedError, untilStopped } from './stream';
import { isSteamBox } from './tab-icon';
import { applyFileWrite } from './file-write';
import { isDecafChatFile, isDecafProjectFile, isDecafRootFile } from './chat-files';
import { adoptProjectFile, chatProjectPath, createPlannedProject, fileChatInProject, isBadProject, listProjectNotes, loadProjectChain, projectFolderForChat, resolveChatProject, type BadProject, type ResolvedProject } from './project-files';
import { NOTE_ACCOUNT_KEY, NOTE_APPROVE_KEY, NOTE_MODEL_KEY, NOTE_ROOTS_KEY, noteOnlyFlag, setNoteOnlyFlag, writeApproval } from './project-note';
import { CHAT_PROJECT_SIDE_KEY, sideIsOpen } from './project-side';
import { modelForAccount, resolveChatSettings, type ResolvedChatSettings } from './project-cascade';
import { askChatProject } from './project-modal';
import { saveSkillDocument, skillNoteText } from './skill-files';
import { probeRepo } from './git-repo';
import { configFolderName, createPreview, type BookmarkEdit, type ChatProjectChange, type FileWrite, type GitChange, type GitSetup, type HeadingMove, type HeadingRename, type ImageSave, type NoteAppend, type NoteCreate, type NoteMove, type NoteProperty, type NoteProposal, type NoteTrash, type PdfSave, type PluginChange, type ProjectChange, type PropertyReplace, type TagNoteEdit, type TagPages, type TagRename } from './note-text';
import { sideBySideDiff, type DiffCell } from './side-diff';
import { runToolLoop } from './tool-loop';
import { followUpAction, joinFollowUps, queuePreview } from './follow-up';
import { activeTools, joinStatuses, toolReminder, toolStatus, type UserQuestion } from './tools';
import { runHook } from './command-run';
import { dangerousCommandReason, permissionByMode, permissionTitle, reviewPrompt, reviewVerdict, type PermissionPrompt, type PermissionVerdict } from './permissions';
import { applyVersionControlNone } from './git-tools';
import { formatGitOutput, gitEditorEnv, gitPathEntries, runGit } from './git-run';
import { createVaultTools } from './vault-tools';
import { MACHINE_KEY, machineName } from './machine';
import { mountRootNoteField, type RootNoteSuggest } from './note-suggest';
import { commitRootChoice } from './root-choose';
import { rootLinkTarget, rootNoteText, saveRootDocument } from './root-files';
import { readRootNote, suggestRootKind, writeRootFields, type RootType, type RootVersionControl, type RootWrites } from './root-note';
import { extraRoots, extraRootsForChat, listRootNotes, rootChipText, type ExtraRoot } from './root-records';
import { clearMachine, readRoots, removeRoot, rootIdFor, setMachinePath, writeRootLinks, writeRoots, type ReadRoots } from './roots';
import { inspectRootFolder } from './root-path';
import { applyServiceChange } from './service-act';
import { serviceCardLines, type ServiceChange } from './service-account';
import { collectSystem, vaultBasePath } from './turn-context';
import type { SystemPieces } from './context';
import { foldReplyUsage, promptTitle, serverUsageNote, serverUsageView, usageReport, type ChatUsage } from './usage';
import { renderModelPicker } from './model-picker';
import { catalogEffort, contextBudget, contextBudgetTitle, contextDetail, resolveChatChoice, summarizeChoice, applyStep, previousStep, XAI_MODELS, type ModelChoice, type ModelStep } from './models';
import { resolveBearer } from './xai-auth';
import { accountUsageLines, XAI_USAGE_SIGN_IN } from './account-usage';
import { formatStamp } from './date-format';
import { gabCreditLines, GAB_USAGE_KEY, isGabConnection } from './gab-credits';
import { readGabCredits } from './gab-usage';
import { readAccountUsage } from './xai-usage';
import { mountComposerEditor, type ComposerEditor } from './composer-editor';
import { leafIsFocused } from './leaf-focus';
import { noteRenameProblem, noteTitleName, renamedNotePath } from './note-rename';
import { openDecafHotkeys, openDecafSettings } from './open-settings';
import { acceptQueued } from './proposal-gate';
import { askConfirm } from './confirm';
import { pickDirectory } from './desktop';
import type DecafPlugin from './main';

export const VIEW_TYPE_DECAF = 'decaf-chat';

interface StreamGrowth {
	stable: string;
	parts: Component[];
	tail: Component | null;
	token: number;
}

const EDIT_NOTE = 'Accept leaves a closed note closed. Undo does not cover that save. Accept and Open opens the note. An open note is changed through the editor, and the cursor stays put.';
const BASE_EDIT_NOTE = 'Accept leaves a closed base closed. Undo does not cover that save. Accept and Open opens the base.';

export class DecafChatView extends FileView {
	hoverPopover: HoverPopover | null = null;
	private readonly plugin: DecafPlugin;
	private draft = '';
	private followUps: string[] = [];
	private pendingRead: string | null = null;
	private cancelSend = false;
	private reading = false;
	private error: string | null = null;
	private busy = false;
	private inReply = false;
	private stickToBottom = true;
	private input: HTMLTextAreaElement | null = null;
	private composer: ComposerEditor | null = null;
	private composerHost: HTMLElement | null = null;
	private editorFailed = false;
	private updateSendState: (() => void) | null = null;
	private messageScroller: HTMLElement | null = null;
	private renderToken = 0;
	private renderTimer: number | null = null;
	private markdownHost: Component | null = null;
	private didFocus = false;
	private attaching = false;
	private pendingCaret: { start: number; end: number } | null = null;
	private refocusComposer = false;
	private sendChord: KeymapEventHandler | null = null;
	private readNowChord: KeymapEventHandler | null = null;
	private renameChord: KeymapEventHandler | null = null;
	private headerTitleBound = false;
	private inlineTitleEl: HTMLElement | null = null;
	private titleFile: TFile | null = null;
	private savingTitle = false;
	private renderAfterTitle = false;
	private usageLabel: HTMLElement | null = null;
	private usageWindow: number | null = null;
	private usageOpen = false;
	private usageMessages: { role: 'user' | 'assistant'; content: string }[] = [];
	private usageRuns: (ChatUsage | null)[] = [];
	private accountUsage: { connectionId: string; loading: boolean; lines: string[]; error: string } | null = null;
	private accountUsageToken = 0;
	private systemText = DECAF_SYSTEM_PROMPT;
	private systemPieces: SystemPieces = {
		text: DECAF_SYSTEM_PROMPT,
		intro: DECAF_SYSTEM_PROMPT,
		instructions: '',
		tools: '',
		skills: '',
		tabs: '',
	};
	private contextToken = 0;
	private accountPicker = false;
	private approvalPicker = false;
	private rootsPicker = false;
	private rootsError = '';
	private preferRootNotes = false;
	private rootConfig: string | null = null;
	private rootDraft: RootDraft = emptyRootDraft();
	private rootNoteSuggest: RootNoteSuggest | null = null;
	private rootConfigDraft: RootConfigDraft | null = null;
	private rootProbeToken = 0;
	private picker: { step: ModelStep; draft: ModelChoice } | null = null;
	private remotePicker: { connectionId: string; loading: boolean; models: ListedModel[]; error: string; filter: ListedModelFilter; sort: ListedModelSort; busyId: string } | null = null;
	private remoteToken = 0;
	private proposals: NoteProposal[] = [];
	private proposalTab = 0;
	private permissionCards: Array<{ prompt: PermissionPrompt; resolve: (answer: PermissionVerdict) => void; escalated: boolean }> = [];
	private questionCards: Array<UserQuestion & { draft: string; resolve: (answer: string) => void }> = [];
	private checking: string[] = [];
	private reviewPermission: ((prompt: PermissionPrompt) => Promise<'allow' | 'escalate'>) | null = null;
	private applying = false;
	private editError: string | null = null;
	private gitNotice: string | null = null;
	private gitControl: ReplyControl | null = null;
	private statusText = 'Decaf is writing…';
	private runningTools: string[] = [];
	private streamingText = '';
	private reasoningText = '';
	private keptAnswer = '';
	private keptReasoning = '';
	private replyRun: ChatRun | null = null;
	private replyControl: ReplyControl | null = null;
	private takeProposals = true;
	private answerPaint: number | null = null;
	private answerGrowth: StreamGrowth = { stable: '', parts: [], tail: null, token: 0 };
	private thinkingGrowth: StreamGrowth = { stable: '', parts: [], tail: null, token: 0 };
	private replyStartedAt: number | null = null;
	private replyTimer: number | null = null;
	private steamTimers: number[] = [];
	private renderLock = 0;
	private statusDirty = false;
	private composerObserver: ResizeObserver | null = null;
	private resizingComposer = false;
	private composerHeight: number | null = null;
	private projectState: ResolvedProject | BadProject | null = null;
	private projectChain: ResolvedProject[] = [];
	private projectSide = true;
	private projectSideAction: HTMLElement | null = null;
	private projectSideToggle: HTMLButtonElement | null = null;
	private projectSideKey = '';
	private noteOnlyPicker = false;
	private leaving = false;
	private handoffPath: string | null = null;
	private linkState: unknown = null;

	constructor(leaf: WorkspaceLeaf, plugin: DecafPlugin) {
		super(leaf);
		this.plugin = plugin;
		this.allowNoFile = true;
		this.projectSide = sideIsOpen(plugin.app.loadLocalStorage(CHAT_PROJECT_SIDE_KEY));
	}

	getViewType(): string {
		return VIEW_TYPE_DECAF;
	}

	getIcon(): string {
		return 'coffee';
	}

	getDisplayText(): string {
		return this.file?.basename ?? 'Decaf';
	}

	canAcceptExtension(extension: string): boolean {
		return extension === 'md';
	}

	override async setState(state: unknown, result: ViewStateResult): Promise<void> {
		await super.setState(state, result);
		if (this.leaving) return;
		const path = filePathFromState(state);
		if (path && this.file?.path !== path) {
			const file = this.app.vault.getAbstractFileByPath(path);
			if (file instanceof TFile) this.file = file;
		}
		await this.render();
	}

	override getEphemeralState(): Record<string, unknown> {
		const state = this.linkState;
		if (!state || typeof state !== 'object') return super.getEphemeralState();
		return state as Record<string, unknown>;
	}

	override setEphemeralState(state: unknown): void {
		this.linkState = state;
		super.setEphemeralState(state);
		if (!state || typeof state !== 'object') return;
		const rename = (state as { rename?: unknown }).rename;
		if (rename === 'start' || rename === 'all' || rename === true) this.startHeaderRename(rename === 'all' || rename === true);
	}

	override async onLoadFile(file: TFile): Promise<void> {
		this.leaving = true;
		if (!chatPageKeepsFile(file.extension, await this.isChatNote(file))) {
			this.scheduleOrdinaryOpen(file);
			return;
		}
		this.leaving = false;
		await super.onLoadFile(file);
		await this.render();
		void this.plugin.syncProjectSide(false);
	}

	override async onRename(file: TFile): Promise<void> {
		await super.onRename(file);
		await this.render();
	}

	override onPaneMenu(menu: Menu, source: string): void {
		super.onPaneMenu(menu, source);
		// FileView does not add the file menu. A Markdown note gets it from the editable file view.
		if (this.file) this.app.workspace.trigger('file-menu', menu, this.file, source, this.leaf);
	}

	protected override async onOpen(): Promise<void> {
		// Obsidian handles modifier chords before the composer sees them.
		if (!this.sendChord) {
			this.sendChord = this.ensureScope().register(['Mod'], 'Enter', (evt) => {
				if (!this.composerFocused() || evt.shiftKey || evt.altKey || evt.isComposing) return;
				evt.preventDefault();
				evt.stopPropagation();
				void this.send();
				return false;
			});
			this.readNowChord = this.ensureScope().register(['Mod', 'Shift'], 'Enter', (evt) => {
				if (!this.composerFocused() || evt.altKey || evt.isComposing) return;
				evt.preventDefault();
				evt.stopPropagation();
				this.readNowFromComposer();
				return false;
			});
			this.renameChord = this.ensureScope().register([], 'F2', (evt) => {
				if (!this.file || evt.isComposing) return;
				evt.preventDefault();
				this.startHeaderRename(true);
				return false;
			});
		}
		this.bindHeaderTitle();
		this.addAction('file-text', 'Open as note', () => {
			void this.openAsNote();
		});
		this.projectSideAction = this.addAction('panel-right', this.projectSide ? 'Hide project' : 'Show project', () => {
			this.toggleProjectSide();
		});
		this.registerEvent(this.app.vault.on('modify', (file) => {
			if (file.path === this.file?.path || this.projectChain.some((row) => row.path === file.path) || file.path === this.filedProject()?.path) this.scheduleRender();
		}));
		this.registerEvent(this.app.metadataCache.on('changed', (file) => {
			if (isDecafRootFile(this.app, file) || isDecafProjectFile(this.app, file)) this.scheduleRender();
		}));
		this.registerEvent(this.app.vault.on('delete', (file) => {
			if (file.path === this.file?.path) {
				this.file = null;
				void this.render();
			}
		}));
		if (!this.leaving) await this.render();
		void this.plugin.syncProjectSide(false);
	}

	private replaceMarkdownHost(): Component {
		if (this.markdownHost) {
			this.markdownHost.unload();
			this.removeChild(this.markdownHost);
		}
		const host = new Component();
		this.addChild(host);
		this.markdownHost = host;
		return host;
	}

	private scheduleRender(): void {
		if (this.leaving) return;
		if (this.titleIsFocused()) {
			this.renderAfterTitle = true;
			return;
		}
		if (this.renderTimer !== null) window.clearTimeout(this.renderTimer);
		this.renderTimer = window.setTimeout(() => {
			this.renderTimer = null;
			void this.render();
		}, 40);
	}

	async refreshContext(): Promise<void> {
		const file = this.file;
		if (!file) return;
		const token = ++this.contextToken;
		const markdown = await this.app.vault.cachedRead(file);
		const pieces = await collectSystem(this.app, this.plugin.neighborFile, markdown, file.path, this.plugin.manifest.version, serviceCardLines(this.plugin.settings.services)).catch(() => null);
		if (token !== this.contextToken) return;
		this.keepSystem(pieces);
		const parsed = parseChat(markdown);
		this.rememberUsage(parsed.messages);
		this.paintUsage(this.draft);
	}

	private async render(): Promise<void> {
		if (!this.contentEl) return;
		if (this.leaving) return;
		if (this.titleIsFocused()) {
			this.renderAfterTitle = true;
			return;
		}
		this.renderLock += 1;
		let releaseScroll: (() => void) | null = null;
		try {
			this.usageLabel = null;
			this.contextToken += 1;
			const token = ++this.renderToken;
			const file = this.file;
			let parsed: ParsedChat | null = null;
			let accountId: string | null = null;
			let noteModel: string | null = null;
			let noteContext: number | null = null;
			let noteEffort: string | null = null;
			let chatMarkdown = '';
			if (file) {
				const source = await this.app.vault.cachedRead(file);
				if (token !== this.renderToken) return;
				chatMarkdown = source;
				parsed = parseChat(source);
				this.projectState = await resolveChatProject(this.app, source, file.path);
				await this.loadFiledChain();
				if (token !== this.renderToken) return;
				const settings = resolveChatSettings(source, this.projectMarkdowns(), {
					accountId: defaultConnection(this.plugin.settings)?.id ?? null,
					approval: this.plugin.settings.defaultApproval,
				});
				accountId = settings.accountId;
				noteModel = settings.model;
				noteContext = settings.context;
				noteEffort = settings.effort;
				if (settings.noteAccount && settings.model && !settings.noteModel) {
					const account = resolveChatConnection(this.plugin.settings, settings.accountId);
					const allowed = account?.provider === 'xai' ? XAI_MODELS.map((model) => model.id) : null;
					if (modelForAccount(settings.model, allowed) === null) {
						noteModel = null;
						noteContext = null;
						noteEffort = null;
					}
				}
				try {
					this.keepSystem(await collectSystem(this.app, this.plugin.neighborFile, source, file.path, this.plugin.manifest.version, serviceCardLines(this.plugin.settings.services)));
				} catch {
					this.keepSystem(null);
				}
				if (token !== this.renderToken) return;
			} else {
				this.projectState = null;
				this.projectChain = [];
			}
			if (token !== this.renderToken) return;

			const draft = this.draft;
			const pending = this.pendingCaret;
			this.pendingCaret = null;
			const currentSelection = this.composer?.selection() ?? null;
			const typing = pending !== null || this.composerFocused();
			const selectionStart = pending?.start ?? currentSelection?.start ?? this.input?.selectionStart ?? draft.length;
			const selectionEnd = pending?.end ?? currentSelection?.end ?? this.input?.selectionEnd ?? selectionStart;
			const previous = this.messageScroller;
			const savedScroll = previous?.scrollTop ?? 0;
			const nearBottom = !previous || previous.scrollHeight - previous.scrollTop - previous.clientHeight < 80;
			const stick = this.stickToBottom || nearBottom;
			const markdown = this.replaceMarkdownHost();

			this.composerHost?.remove();
			this.clearComposerWatch();
			this.closeNoteSuggest();
			this.contentEl.empty();
			this.projectSideToggle = null;
			const shell = this.contentEl.createDiv({ cls: 'decaf-chat-shell' });
			const root = shell.createDiv({ cls: 'decaf-chat' });
			if (!file || !parsed) {
				root.createDiv({ cls: 'decaf-empty', text: 'This chat note is missing.' });
				this.input = null;
				this.messageScroller = null;
				this.inlineTitleEl = null;
				return;
			}

			this.renderInlineTitle(root, file);

			const account = resolveChatConnection(this.plugin.settings, accountId);
			const choice = account
				? resolveChatChoice({ model: noteModel, context: noteContext, effort: noteEffort }, account)
				: null;
			this.renderAccountBar(root, accountId, account?.id ?? null, choice, parsed.messages, chatMarkdown);
			this.renderProjectBar(root, chatMarkdown);

			const messages = root.createDiv({ cls: 'decaf-messages' });
			this.messageScroller = messages;
			let placing = false;
			let holdScroll = true;
			const rememberStick = (): void => {
				const distance = messages.scrollHeight - messages.scrollTop - messages.clientHeight;
				this.stickToBottom = distance < 80;
			};
			const placeMessages = (): void => {
				if (placing || this.messageScroller !== messages) return;
				const next = stick ? Math.max(0, messages.scrollHeight - messages.clientHeight) : savedScroll;
				if (Math.abs(messages.scrollTop - next) <= 1) return;
				placing = true;
				messages.scrollTop = next;
				placing = false;
				rememberStick();
			};
			const guardScroll = (): void => {
				if (!holdScroll || this.messageScroller !== messages) {
					messages.removeEventListener('scroll', guardScroll);
					return;
				}
				placeMessages();
			};
			messages.addEventListener('scroll', () => {
				if (placing) return;
				rememberStick();
			});
			// MarkdownRenderer scrolls this list to the top while a rebuild draws each turn.
			messages.addEventListener('scroll', guardScroll);
			releaseScroll = () => {
				holdScroll = false;
				messages.removeEventListener('scroll', guardScroll);
				placeMessages();
			};

			if (parsed.preamble) {
				const preamble = messages.createDiv({ cls: 'decaf-preamble' });
				await this.renderVaultMarkdown(preamble, parsed.preamble, file.path, markdown);
				placeMessages();
			}
			if (parsed.messages.length === 0 && !parsed.preamble) {
				messages.createDiv({ cls: 'decaf-empty', text: 'This chat is empty. Write a message below.' });
			}
			for (const message of parsed.messages) {
				if (token !== this.renderToken) return;
				const block = messages.createDiv({ cls: `decaf-message is-${message.role}` });
				const role = block.createDiv({ cls: 'decaf-role' });
				role.createSpan({ text: message.role === 'user' ? 'You' : 'Decaf' });
				const sentAt = formatMessageTime(message.sentAt, new Date());
				if (sentAt) role.createSpan({ cls: 'decaf-time', text: sentAt, attr: { title: message.sentAt ?? '' } });
				addRunMarks(role, message.run, this.plugin.settings.connections);
				const spoken = message.role === 'assistant' ? splitReasoning(message.content) : { reasoning: null, answer: message.content };
				if (spoken.reasoning) await this.addThinking(block, spoken.reasoning, spoken.answer.length === 0, markdown);
				if (spoken.answer) {
					const body = block.createDiv({ cls: 'decaf-body' });
					await this.renderVaultMarkdown(body, spoken.answer, file.path, markdown);
				}
				placeMessages();
			}
			if (token !== this.renderToken) return;

			if (this.hasStream()) this.addStreamBubble(messages);
			if (this.busy) this.addStatus(messages);
			if (this.error) {
				const error = messages.createDiv({ cls: 'decaf-error' });
				error.createDiv({ text: this.error });
				if (!this.busy) {
					const retry = error.createEl('button', { text: 'Retry' });
					retry.addEventListener('click', () => {
						void this.requestReply();
					});
				}
			}

			if (this.permissionCards.length > 0 || this.questionCards.length > 0 || this.proposals.length > 0) {
				const prompts = root.createDiv({ cls: 'decaf-prompts' });
				if (this.permissionCards.length > 0) this.renderPermissions(prompts);
				if (this.questionCards.length > 0) this.renderQuestions(prompts);
				if (this.proposals.length > 0) this.renderEdits(prompts);
			}
			if (this.gitNotice) root.createEl('pre', { cls: 'decaf-git-notice', text: this.gitNotice });

			const composer = root.createDiv({ cls: 'decaf-composer' });
			const field = this.fillComposer(composer, draft, selectionStart, selectionEnd, accountId, choice?.model ?? '');
			this.bindComposerResize(composer, field);
			this.applyComposerSize(composer, field);
			this.watchComposerRoom(root, composer, field);

			const leafIsActive = leafIsFocused(this.containerEl);
			const doc = this.containerEl.ownerDocument;
			const focusIsFree = doc.activeElement === doc.body || this.containerEl.contains(doc.activeElement);
			const refocus = this.refocusComposer;
			this.refocusComposer = false;
			if (!this.titleIsFocused() && (typing || refocus) && leafIsActive) {
				const start = refocus && !typing ? draft.length : selectionStart;
				const end = refocus && !typing ? draft.length : selectionEnd;
				this.focusField(start, end);
			} else if (!this.titleIsFocused() && !this.didFocus && !this.busy && leafIsActive && focusIsFree) {
				this.didFocus = true;
				this.focusField(draft.length, draft.length);
			}

			placeMessages();
		} finally {
			if (releaseScroll) {
				const release = releaseScroll;
				window.requestAnimationFrame(() => {
					window.requestAnimationFrame(() => {
						window.setTimeout(release, 50);
					});
				});
			}
			this.renderLock -= 1;
			if (this.renderLock === 0 && this.statusDirty) this.paintStatus();
			this.syncProjectSideIfNeeded();
		}
	}

	override onunload(): void {
		this.takeProposals = false;
		this.stopPermissions();
		this.stopQuestions();
		this.replyControl?.stop();
		this.clearAnswerPaint();
		this.resetGrowth(this.answerGrowth);
		this.resetGrowth(this.thinkingGrowth);
		this.stopReplyTimer();
		this.composer?.destroy();
		this.composer = null;
		this.composerHost = null;
		if (this.scope && this.sendChord) this.scope.unregister(this.sendChord);
		if (this.scope && this.readNowChord) this.scope.unregister(this.readNowChord);
		if (this.scope && this.renameChord) this.scope.unregister(this.renameChord);
		this.sendChord = null;
		this.readNowChord = null;
		this.renameChord = null;
		this.clearComposerWatch();
		this.containerEl.ownerDocument.body.classList.remove('decaf-resizing-composer');
		super.onunload();
	}

	private ensureScope(): Scope {
		if (!this.scope) this.scope = new Scope(this.app.scope);
		return this.scope;
	}

	private captureDraft(): void {
		if (this.composer) this.draft = this.composer.value;
		else if (this.input) this.draft = this.input.value;
	}

	private composerFocused(): boolean {
		if (this.composer?.hasFocus()) return true;
		return this.input !== null && (this.input.isActiveElement() || this.input.ownerDocument.activeElement === this.input);
	}

	private focusField(start: number, end: number): void {
		if (this.composer) {
			this.composer.focus();
			this.composer.setSelection(start, end);
			return;
		}
		if (!this.input) return;
		this.input.focus();
		const from = Math.min(start, this.input.value.length);
		const to = Math.min(end, this.input.value.length);
		this.input.setSelectionRange(from, to);
	}

	private fillComposer(composer: HTMLElement, draft: string, selectionStart: number, selectionEnd: number, accountId: string | null, model: string): HTMLElement {
		this.renderFollowUps(composer);
		const field = this.ensureComposerField(composer, draft);
		const writing = this.busy || this.inReply;
		const actions = composer.createDiv({ cls: 'decaf-composer-actions' });
		const send = actions.createEl('button', { text: writing ? 'Queue' : 'Send', cls: 'mod-cta', attr: { type: 'button' } });
		const readNow = writing
			? actions.createEl('button', { text: 'Read now', attr: { type: 'button', title: 'Stop this reply and send' } })
			: null;
		const sendKey = Platform.isMacOS ? 'Command+Enter' : 'Ctrl+Enter';
		const readKey = Platform.isMacOS ? 'Command+Shift+Enter' : 'Ctrl+Shift+Enter';
		const hint = writing
			? `Enter for a new line. ${sendKey} queues. Read now, or ${readKey}, stops this reply and sends.`
			: `Enter for a new line. ${sendKey} to send.`;
		composer.createDiv({ cls: 'decaf-composer-hint', text: hint });
		this.updateSendState = () => {
			const text = (this.composer?.value ?? this.input?.value ?? '').trim();
			const usable = resolveChatConnection(this.plugin.settings, accountId);
			const can = !this.attaching && usable !== null && chatCanSend(usable, model);
			const waiting = this.followUps.length > 0;
			send.disabled = !can || (writing ? text.length === 0 : text.length === 0 && !waiting);
			if (readNow) readNow.disabled = !can || this.pendingRead !== null || (text.length === 0 && !waiting);
		};
		if (this.composer) {
			if (this.composer.value !== draft) this.composer.setValue(draft);
			this.composer.setSelection(selectionStart, selectionEnd);
			this.composer.setEditable(true);
		}
		composer.addEventListener('dragover', (event) => {
			if (!event.dataTransfer?.types.includes('Files')) return;
			event.preventDefault();
		});
		composer.addEventListener('drop', (event) => {
			const files = filesOf(event.dataTransfer?.files);
			if (files.length === 0) return;
			event.preventDefault();
			void this.attachFiles(files);
		});
		send.addEventListener('click', () => {
			void this.send();
		});
		readNow?.addEventListener('click', () => {
			this.readNowFromComposer();
		});
		this.updateSendState();
		return field;
	}

	private ensureComposerField(composer: HTMLElement, draft: string): HTMLElement {
		if (!this.editorFailed) {
			if (!this.composer || !this.composerHost) {
				const host = composer.createDiv({ cls: 'decaf-composer-input' });
				const mounted = mountComposerEditor(this.app, host, this.leaf, this.ensureScope(), () => this.file, draft, {
					placeholder: 'Write in Markdown',
					onChange: () => {
						if (!this.composer) return;
						this.draft = this.composer.value;
						this.paintUsage(this.draft);
						this.updateSendState?.();
					},
					onSubmit: () => {
						void this.send();
					},
					onReadNow: () => {
						this.readNowFromComposer();
					},
					onPasteFiles: (files) => {
						void this.attachFiles(files);
					},
				});
				if (mounted) {
					this.composer = mounted;
					this.composerHost = host;
					this.input = null;
					return host;
				}
				host.remove();
				this.editorFailed = true;
			} else {
				composer.appendChild(this.composerHost);
				return this.composerHost;
			}
		}
		return this.createFallbackInput(composer, draft);
	}

	private createFallbackInput(composer: HTMLElement, draft: string): HTMLTextAreaElement {
		const input = composer.createEl('textarea', {
			attr: { rows: '3', placeholder: 'Write in Markdown' },
		});
		input.value = draft;
		input.addEventListener('input', () => {
			this.draft = input.value;
			if (this.currentComposerHeight() === null) fitInput(input);
			this.updateSendState?.();
			this.paintUsage(input.value);
		});
		input.addEventListener('keydown', (event) => {
			if (isReadNowChord(event)) {
				event.preventDefault();
				event.stopPropagation();
				this.readNowFromComposer();
				return;
			}
			if (!isSendChord(event)) return;
			event.preventDefault();
			event.stopPropagation();
			void this.send();
		});
		input.addEventListener('paste', (event) => {
			const files = filesOf(event.clipboardData?.files);
			if (files.length === 0) return;
			event.preventDefault();
			void this.attachFiles(files);
		});
		this.input = input;
		return input;
	}

	private currentComposerHeight(): number | null {
		if (this.resizingComposer) return this.composerHeight;
		return readStoredComposerHeight(this.app);
	}

	private applyComposerSize(composer: HTMLElement, field: HTMLElement): void {
		const wanted = this.currentComposerHeight();
		if (wanted === null) {
			composer.removeClass('is-sized');
			composer.setCssProps({ height: '' });
			field.setCssProps({ height: '' });
			if (field.instanceOf(HTMLTextAreaElement)) fitInput(field);
			return;
		}
		const root = composer.parentElement;
		if (root && root.getBoundingClientRect().height < 1) return;
		composer.addClass('is-sized');
		field.setCssProps({ height: '' });
		const height = clampComposerHeight(wanted, composerFloor(composer, field), composerCeiling(composer));
		composer.setCssProps({ height: `${height}px` });
	}

	private watchComposerRoom(root: HTMLElement, composer: HTMLElement, field: HTMLElement): void {
		this.clearComposerWatch();
		const observer = new ResizeObserver(() => {
			if (!composer.isConnected || this.resizingComposer) return;
			if (this.currentComposerHeight() === null) return;
			this.applyComposerSize(composer, field);
		});
		observer.observe(root);
		this.composerObserver = observer;
	}

	private clearComposerWatch(): void {
		this.composerObserver?.disconnect();
		this.composerObserver = null;
	}

	private bindComposerResize(composer: HTMLElement, field: HTMLElement): void {
		const handle = composer.createDiv({
			cls: 'decaf-composer-resize',
			attr: {
				role: 'separator',
				'aria-orientation': 'horizontal',
				'aria-label': 'Resize the message box',
				title: 'Drag to resize',
			},
		});
		handle.addEventListener('pointerenter', () => composer.addClass('is-resize-hot'));
		handle.addEventListener('pointerleave', () => composer.removeClass('is-resize-hot'));
		handle.addEventListener('pointerdown', (event) => {
			if (event.button !== 0) return;
			event.preventDefault();
			const startY = event.clientY;
			const startHeight = composer.offsetHeight;
			const floor = composerFloor(composer, field);
			const ceiling = composerCeiling(composer);
			let moved = false;
			handle.setPointerCapture(event.pointerId);
			const move = (ev: PointerEvent) => {
				if (!moved) {
					moved = true;
					this.resizingComposer = true;
					composer.addClass('is-sized');
					composer.addClass('is-resizing');
					composer.ownerDocument.body.classList.add('decaf-resizing-composer');
					field.setCssProps({ height: '' });
				}
				const next = clampComposerHeight(startHeight + (startY - ev.clientY), floor, ceiling);
				composer.setCssProps({ height: `${next}px` });
				this.composerHeight = next;
			};
			const finish = (ev: PointerEvent) => {
				handle.removeEventListener('pointermove', move);
				handle.removeEventListener('pointerup', finish);
				handle.removeEventListener('pointercancel', finish);
				composer.removeClass('is-resizing');
				composer.ownerDocument.body.classList.remove('decaf-resizing-composer');
				if (handle.hasPointerCapture(ev.pointerId)) handle.releasePointerCapture(ev.pointerId);
				this.resizingComposer = false;
				if (!moved || this.composerHeight === null) return;
				this.app.saveLocalStorage(COMPOSER_HEIGHT_KEY, this.composerHeight);
			};
			handle.addEventListener('pointermove', move);
			handle.addEventListener('pointerup', finish);
			handle.addEventListener('pointercancel', finish);
		});
	}

	private async send(): Promise<void> {
		if (this.attaching) return;
		this.captureDraft();
		const writing = this.busy || this.inReply;
		const action = followUpAction(writing, this.draft, this.followUps.length);
		if (action === 'ignore') return;
		if (action === 'queue') {
			this.followUps.push(this.draft.trim());
			this.clearComposerDraft();
			await this.render();
			return;
		}
		if (action === 'read-now') {
			this.readNowFromComposer();
			return;
		}
		const text = joinFollowUps([...this.followUps, this.draft]);
		this.followUps = [];
		this.clearComposerDraft();
		await this.deliver(text);
	}

	private clearComposerDraft(): void {
		this.draft = '';
		this.refocusComposer = true;
		if (this.composer && this.composer.value !== '') this.composer.setValue('');
		if (this.input && this.input.value !== '') this.input.value = '';
		this.updateSendState?.();
	}

	private readNowFromComposer(): void {
		if (this.attaching || this.pendingRead || this.reading) return;
		this.captureDraft();
		const typed = this.draft.trim();
		if (typed) {
			this.clearComposerDraft();
			this.forceRead(typed);
			return;
		}
		const next = this.followUps.shift();
		if (next) this.forceRead(next);
	}

	private readNowAt(index: number): void {
		if (this.attaching || this.pendingRead || this.reading) return;
		const text = this.followUps[index];
		if (!text) return;
		this.followUps.splice(index, 1);
		this.forceRead(text);
	}

	private forceRead(text: string): void {
		const body = text.trim();
		if (!body || this.pendingRead || this.reading) return;
		this.reading = true;
		queueMicrotask(() => {
			this.reading = false;
		});
		if (this.inReply) {
			this.pendingRead = body;
			this.stopReply();
			void this.render();
			return;
		}
		if (this.busy) {
			this.followUps.unshift(body);
			void this.render();
			return;
		}
		void this.deliver(body);
	}

	private renderFollowUps(composer: HTMLElement): void {
		if (this.followUps.length === 0) return;
		const list = composer.createDiv({ cls: 'decaf-queue' });
		list.createDiv({ cls: 'decaf-queue-label', text: 'Queued' });
		this.followUps.forEach((text, index) => {
			const row = list.createDiv({ cls: 'decaf-queue-row' });
			row.createDiv({ cls: 'decaf-queue-text', text: queuePreview(text), attr: { title: text } });
			const now = row.createEl('button', { text: 'Read now', attr: { type: 'button', title: 'Send this note now' } });
			now.disabled = this.pendingRead !== null;
			now.addEventListener('click', () => this.readNowAt(index));
			const remove = row.createEl('button', { text: 'Remove', attr: { type: 'button' } });
			remove.addEventListener('click', () => {
				this.followUps.splice(index, 1);
				void this.render();
			});
		});
	}

	private async deliver(text: string, resume = false): Promise<void> {
		const body = text.trim();
		if (!body) {
			if (resume) this.busy = false;
			return;
		}
		if (!resume && (this.busy || this.inReply)) {
			this.followUps.push(body);
			return;
		}
		this.cancelSend = false;
		this.busy = true;
		this.inReply = true;
		const file = this.file;
		if (!file) {
			this.busy = false;
			this.inReply = false;
			this.draft = body;
			this.error = 'This chat note is missing.';
			await this.render();
			return;
		}
		this.error = null;
		this.editError = null;
		this.stickToBottom = true;
		try {
			await this.app.vault.process(file, (data) => appendMessage(data, 'user', body));
		} catch (error) {
			this.busy = false;
			this.inReply = false;
			this.draft = body;
			this.error = error instanceof Error && error.message ? error.message : 'Could not save the message.';
			await this.render();
			return;
		}
		const pending = this.pendingRead?.trim() ?? '';
		this.pendingRead = null;
		if (pending) {
			this.cancelSend = false;
			try {
				await this.app.vault.process(file, (data) => appendMessage(data, 'user', pending));
			} catch {
				this.followUps.unshift(pending);
			}
		} else if (this.cancelSend) {
			this.cancelSend = false;
			this.busy = false;
			this.inReply = false;
			await this.render();
			return;
		}
		await this.requestReply();
	}

	private async requestReply(): Promise<void> {
		if (this.replyControl) return;
		const file = this.file;
		if (!file) {
			this.busy = false;
			this.inReply = false;
			this.error = 'This chat note is missing.';
			await this.render();
			return;
		}
		this.inReply = true;
		this.gitNotice = null;
		this.busy = true;
		this.takeProposals = true;
		this.error = null;
		this.statusText = 'Decaf is writing…';
		this.streamingText = '';
		this.reasoningText = '';
		this.keptAnswer = '';
		this.keptReasoning = '';
		this.replyRun = null;
		this.replyControl = new ReplyControl();
		this.stickToBottom = true;
		this.startReplyTimer();
		let saved = false;
		let spent: ChatUsage | null = null;
		try {
			await this.render();
			const markdown = await this.app.vault.read(file);
			const parsed = parseChat(markdown);
			if (parsed.messages.length === 0) throw new Error('There is no message to send.');
			this.projectState = await resolveChatProject(this.app, markdown, file.path);
			await this.loadFiledChain();
			const settings = resolveChatSettings(markdown, this.projectMarkdowns(), {
				accountId: defaultConnection(this.plugin.settings)?.id ?? null,
				approval: this.plugin.settings.defaultApproval,
			});
			const requestedId = settings.accountId;
			const connection = resolveChatConnection(this.plugin.settings, requestedId);
			if (!connection) {
				throw new Error(requestedId ? 'This chat\'s account is no longer in Decaf settings. Choose another.' : 'Add an account in Decaf settings.');
			}
			const bearer = await resolveBearer(connection, () => this.plugin.saveSettings());
			const filed = this.projectMarkdowns() !== null;
			if ((!filed || settings.noteAccount) && frontmatterAccount(markdown) !== connection.id) {
				await this.app.vault.process(file, (data) => setChatAccount(data, connection.id));
			}
			let model = settings.model;
			let context = settings.context;
			let effort = settings.effort;
			if (settings.noteAccount && model && !settings.noteModel) {
				const allowed = connection.provider === 'xai' ? XAI_MODELS.map((item) => item.id) : null;
				if (modelForAccount(model, allowed) === null) {
					model = null;
					context = null;
					effort = null;
				}
			}
			const choice = resolveChatChoice({ model, context, effort }, connection);
			this.replyRun = {
				account: connection.id,
				model: choice.model.trim() || null,
				context: choice.context,
				effort: connection.provider === 'xai' ? choice.effort : null,
			};
			this.reviewPermission = (prompt) => this.reviewEscalation(connection, bearer.token, bearer.via, choice.model, prompt);
			try {
				this.keepSystem(await collectSystem(this.app, this.plugin.neighborFile, markdown, file.path, this.plugin.manifest.version, serviceCardLines(this.plugin.settings.services)));
			} catch {
				// The system already on screen stays.
			}
			const system = this.systemText;
			const callTool = createVaultTools({
				app: this.app,
				chatPath: file.path,
				chatMarkdown: markdown,
				pluginVersion: this.plugin.manifest.version,
				leaf: this.leaf,
				onProposal: (proposal) => {
					if (!this.takeProposals) return this.proposals.length;
					const behind = this.proposals.length;
					this.proposals.push(proposal);
					void this.render().catch(() => undefined);
					return behind;
				},
				rules: () => this.plugin.settings.permissions,
				ask: (prompt) => this.askPermission(prompt),
				imageAccount: {
					baseUrl: connection.baseUrl,
					apiKey: bearer.token,
					provider: connection.provider,
					auth: bearer.via,
				},
				askUser: (request) => this.askUser(request),
				whenStopped: () => this.replyControl?.whenStopped() ?? Promise.resolve(),
				isStopped: () => this.replyControl?.aborted === true,
				gitSettings: () => this.plugin.settings,
				saveSettings: () => this.plugin.saveSettings(),
				neighborPath: () => this.plugin.neighborFile,
			});
			const reply = await runToolLoop(
				[
					{ role: 'system', content: system },
					...parsed.messages.map((message) => ({ role: message.role, content: spokenForModel(message.role, message.content) })),
				],
				async (messages, options) => {
					this.commitPartial();
					this.statusText = 'Decaf is writing…';
					if (messages.some((message) => message.role === 'tool')) await this.render().catch(() => undefined);
					else this.paintStream();
					const tools = options?.tools === false ? undefined : activeTools(excalidrawEnabled(this.app), templaterEnabled(this.app));
					try {
						const message = await completeChat({
							baseUrl: connection.baseUrl,
							apiKey: bearer.token,
							auth: bearer.via,
							model: choice.model,
							reasoningEffort: catalogEffort(choice.model, choice.effort),
							tools,
							messages: tools ? [...messages, { role: 'system', content: toolReminder(tools) }] : messages,
							control: this.replyControl ?? undefined,
							onUpdate: (update) => {
								this.streamingText = update.content;
								this.reasoningText = update.reasoning;
								this.paintStream();
							},
						});
						spent = foldReplyUsage(spent, message.usage ?? null);
						if (!this.streamingText && message.content) this.streamingText = message.content;
						if (!this.reasoningText && message.reasoning) this.reasoningText = message.reasoning;
						this.paintStream();
						return message;
					} catch (error) {
						if (error instanceof ReplyStoppedError) spent = foldReplyUsage(spent, error.partial.usage ?? null);
						throw error;
					}
				},
				async (call) => {
					if (this.replyControl?.aborted) return 'Stopped.';
					const finish = this.noteRunning(toolStatus(call.name, call.arguments));
					try {
						if (this.replyControl?.aborted) return 'Stopped.';
						const blocked = await this.runHooks(call.name, call.arguments);
						if (blocked) return blocked;
						const work = callTool(call.name, call.arguments);
						const outcome = await untilStopped(work, this.replyControl?.whenStopped());
						if (outcome.stopped || this.replyControl?.aborted) return 'Stopped.';
						return outcome.value;
					} finally {
						finish();
					}
				},
				undefined,
				undefined,
				() => this.replyControl?.aborted === true,
			);
			const body = withReasoning(this.liveReasoning().trim() || null, reply);
			this.noteUsage(spent);
			if (body) {
				await this.app.vault.process(file, (data) => appendMessage(data, 'assistant', body, new Date(), this.replyRun));
				saved = true;
			}
		} catch (error) {
			this.keepFailedText(error);
			this.noteUsage(spent);
			this.error = error instanceof Error && error.message ? error.message : 'The request to the model failed.';
			if (!saved) await this.saveVisibleReply(file);
		} finally {
			const aborted = this.replyControl?.aborted === true || this.cancelSend;
			const pending = this.pendingRead?.trim() ?? '';
			this.pendingRead = null;
			this.cancelSend = false;
			const failed = this.error !== null;
			this.stopReplyTimer();
			this.clearAnswerPaint();
			this.resetGrowth(this.answerGrowth);
			this.resetGrowth(this.thinkingGrowth);
			this.streamingText = '';
			this.reasoningText = '';
			this.keptAnswer = '';
			this.keptReasoning = '';
			this.runningTools = [];
			this.checking = [];
			this.replyRun = null;
			this.reviewPermission = null;
			this.replyControl = null;
			this.inReply = false;
			let next = pending;
			if (!next && !aborted && !failed) {
				next = joinFollowUps(this.followUps);
				if (next) this.followUps = [];
			}
			if (next) {
				await this.deliver(next, true);
			} else {
				this.busy = false;
				await this.render();
			}
		}
	}

	private keepFailedText(error: unknown): void {
		if (!(error instanceof ReplyStoppedError)) return;
		if (!this.streamingText && error.partial.content) this.streamingText = error.partial.content;
		if (!this.reasoningText && error.partial.reasoning) this.reasoningText = error.partial.reasoning;
	}

	private async saveVisibleReply(file: TFile): Promise<void> {
		const body = withReasoning(this.liveReasoning().trim() || null, this.liveAnswer().trim());
		if (!body) return;
		try {
			await this.app.vault.process(file, (data) => appendMessage(data, 'assistant', body, new Date(), this.replyRun));
		} catch (error) {
			const detail = error instanceof Error && error.message ? error.message : 'Could not save the reply.';
			this.error = this.error ? `${this.error} ${detail}` : detail;
		}
	}

	private startReplyTimer(): void {
		this.stopReplyTimer();
		this.replyStartedAt = Date.now();
		this.replyTimer = window.setInterval(() => this.paintTimer(), 1000);
		this.startSteam();
	}

	private stopReplyTimer(): void {
		if (this.replyTimer !== null) window.clearInterval(this.replyTimer);
		this.replyTimer = null;
		this.replyStartedAt = null;
		this.stopSteam();
	}

	private startSteam(): void {
		this.stopSteam();
		if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
		for (let index = 0; index < 3; index += 1) {
			const flip = () => {
				const mark = this.steamMarks()[index];
				if (mark) mark.style.opacity = Math.random() < 0.5 ? '0' : '1';
				this.steamTimers[index] = window.setTimeout(flip, 160 + Math.floor(Math.random() * 440));
			};
			this.steamTimers[index] = window.setTimeout(flip, Math.floor(Math.random() * 220));
		}
	}

	private stopSteam(): void {
		for (const timer of this.steamTimers) window.clearTimeout(timer);
		this.steamTimers = [];
		for (const mark of this.steamMarks()) mark.style.removeProperty('opacity');
	}

	private steamMarks(): SVGGraphicsElement[] {
		const svg = this.tabHeader()?.querySelector('.workspace-tab-header-inner-icon svg');
		if (!svg) return [];
		const marks: SVGGraphicsElement[] = [];
		for (const node of Array.from(svg.querySelectorAll('path, line'))) {
			if (!node.instanceOf(SVGGraphicsElement)) continue;
			try {
				if (isSteamBox(node.getBBox())) marks.push(node);
			} catch {
				continue;
			}
		}
		return marks;
	}

	private tabHeader(): HTMLElement | null {
		const recorded = (this.leaf as WorkspaceLeaf & { tabHeaderEl?: HTMLElement }).tabHeaderEl;
		if (recorded?.instanceOf(HTMLElement)) return recorded;
		const leafEl = this.containerEl.parentElement;
		const tabContainer = leafEl?.parentElement;
		const tabs = tabContainer?.parentElement;
		if (!leafEl || !tabContainer || !tabs) return null;
		const headers = Array.from(tabs.querySelectorAll(':scope > .workspace-tab-header-container .workspace-tab-header'));
		const leaves = Array.from(tabContainer.children).filter((child) => child.hasClass('workspace-leaf'));
		const header = headers[leaves.indexOf(leafEl)];
		return header?.instanceOf(HTMLElement) ? header : null;
	}

	private elapsedLabel(): string {
		if (this.replyStartedAt === null) return '';
		return formatElapsed(Date.now() - this.replyStartedAt);
	}

	private noteRunning(label: string): () => void {
		this.runningTools.push(label);
		this.statusText = joinStatuses(this.runningTools);
		this.paintStatus();
		let finished = false;
		return () => {
			if (finished) return;
			finished = true;
			const index = this.runningTools.indexOf(label);
			if (index >= 0) this.runningTools.splice(index, 1);
			this.statusText = this.runningTools.length > 0 ? joinStatuses(this.runningTools) : 'Decaf is writing…';
			this.paintStatus();
		};
	}

	private paintStatus(): void {
		if (this.renderLock > 0) {
			this.statusDirty = true;
			return;
		}
		this.statusDirty = false;
		const label = this.messageScroller?.querySelector('.decaf-status-label');
		if (label) {
			label.textContent = this.statusText;
			return;
		}
		void this.render().catch(() => undefined);
	}

	private addStatus(messages: HTMLElement): void {
		const status = messages.createDiv({ cls: 'decaf-status' });
		status.createSpan({ cls: 'decaf-status-label', text: this.statusText });
		const elapsed = this.elapsedLabel();
		if (elapsed) status.createSpan({ cls: 'decaf-timer', text: elapsed });
		if (this.inReply) {
			const stop = status.createEl('button', { text: 'Stop', cls: 'decaf-stop', attr: { type: 'button' } });
			stop.addEventListener('click', () => this.stopReply());
		}
	}

	private stopReply(): void {
		this.takeProposals = false;
		this.stopPermissions();
		this.stopQuestions();
		if (this.replyControl) this.replyControl.stop();
		else this.cancelSend = true;
	}

	private async runHooks(name: string, rawArgs: string): Promise<string | null> {
		const hooks = this.plugin.settings.hooks;
		if (hooks.length === 0) return null;
		const cwd = vaultBasePath(this.app);
		if (!cwd) return 'The vault has no folder on this computer.';
		const input = JSON.stringify({ tool: name, arguments: rawArgs });
		for (const hook of hooks) {
			if (this.replyControl?.aborted) return 'Stopped.';
			const danger = dangerousCommandReason(hook);
			if (danger) return danger;
			const result = await runHook(hook, input, cwd, 10_000, this.replyControl?.whenStopped());
			if (this.replyControl?.aborted || result.output === 'Stopped.') return 'Stopped.';
			if (!result.ok) {
				const detail = result.output ? ` ${result.output}` : '';
				return `A hook blocked ${name}.${detail}`;
			}
		}
		return null;
	}

	private async currentApproval(): Promise<ApprovalMode> {
		const file = this.file;
		if (!file) return 'ask';
		const markdown = await this.app.vault.read(file);
		const resolved = await resolveChatProject(this.app, markdown, file.path);
		const chain = resolved && !isBadProject(resolved) ? await loadProjectChain(this.app, resolved.path) : [];
		return resolveChatSettings(markdown, chain.length > 0 ? chain.map((row) => row.markdown) : null, {
			accountId: defaultConnection(this.plugin.settings)?.id ?? null,
			approval: this.plugin.settings.defaultApproval,
		}).approval;
	}

	private async askPermission(prompt: PermissionPrompt): Promise<PermissionVerdict> {
		if (this.replyControl?.aborted || !this.takeProposals) return 'stopped';
		let mode = await this.currentApproval();
		if (this.replyControl?.aborted || !this.takeProposals) return 'stopped';
		let review: 'allow' | 'escalate' | null = null;
		if (mode === 'smart' && this.reviewPermission) {
			const label = checkingLabel(prompt);
			this.checking.push(label);
			this.showChecking();
			review = await this.reviewPermission(prompt).catch(() => 'escalate' as const);
			const index = this.checking.indexOf(label);
			if (index >= 0) this.checking.splice(index, 1);
			this.showChecking();
			if (this.replyControl?.aborted || !this.takeProposals) return 'stopped';
			mode = await this.currentApproval();
			if (this.replyControl?.aborted || !this.takeProposals) return 'stopped';
		}
		const choice = permissionByMode(mode, review);
		if (choice === 'allow') return 'allow';
		return new Promise((resolve) => {
			this.permissionCards.push({ prompt, resolve, escalated: choice === 'smart-card' });
			void this.render().catch(() => undefined);
		});
	}

	private showChecking(): void {
		this.statusText = this.checking.length > 0
			? joinStatuses(this.checking)
			: this.runningTools.length > 0 ? joinStatuses(this.runningTools) : 'Decaf is writing…';
		this.paintStatus();
	}

	private async reviewEscalation(connection: Connection, token: string, via: 'oauth' | 'key' | 'none', model: string, prompt: PermissionPrompt): Promise<'allow' | 'escalate'> {
		const message = await completeChat({
			baseUrl: connection.baseUrl,
			apiKey: token,
			auth: via,
			model,
			messages: [
				{ role: 'system', content: 'You review one Decaf permission. Reply with one word, allow or escalate.' },
				{ role: 'user', content: reviewPrompt(prompt) },
			],
			control: this.replyControl ?? undefined,
		});
		if (message.stopped || this.replyControl?.aborted) return 'escalate';
		return reviewVerdict(message.content ?? '');
	}

	private stopPermissions(): void {
		const cards = this.permissionCards;
		this.permissionCards = [];
		for (const card of cards) card.resolve('stopped');
	}

	private askUser(request: UserQuestion): Promise<string> {
		if (this.replyControl?.aborted || !this.takeProposals) return Promise.resolve('Stopped.');
		return new Promise((resolve) => {
			this.questionCards.push({ ...request, draft: '', resolve });
			void this.render().catch(() => undefined);
		});
	}

	private stopQuestions(): void {
		const cards = this.questionCards;
		this.questionCards = [];
		for (const card of cards) card.resolve('Stopped.');
	}

	private renderQuestions(root: HTMLElement): void {
		this.questionCards.forEach((card, index) => {
			const choosing = card.choices.length > 0;
			const typed = card.allowCustom || !choosing;
			const panel = root.createDiv({ cls: 'decaf-edit' });
			const body = panel.createDiv({ cls: 'decaf-edit-body' });
			body.createDiv({ cls: 'decaf-edit-title', text: choosing ? 'Choose' : 'Question' });
			body.createDiv({ cls: 'decaf-edit-note', text: card.question });
			if (choosing) {
				const choices = body.createDiv({ cls: 'decaf-choices' });
				for (const choice of card.choices) {
					const button = choices.createEl('button', { text: choice });
					button.addEventListener('click', () => this.answerQuestion(index, choice));
				}
			}
			if (typed) {
				const field = body.createEl('textarea', { cls: 'decaf-question' });
				field.value = card.draft;
				field.rows = 3;
				field.addEventListener('input', () => {
					card.draft = field.value;
				});
			}
			const actions = panel.createDiv({ cls: 'decaf-edit-foot' }).createDiv({ cls: 'decaf-edit-actions' });
			if (typed) {
				const answer = actions.createEl('button', { text: 'Answer', cls: 'mod-cta' });
				answer.addEventListener('click', () => this.answerQuestion(index, ''));
			}
			const cancel = actions.createEl('button', { text: 'Cancel' });
			cancel.addEventListener('click', () => this.answerQuestion(index, null));
		});
	}

	private answerQuestion(index: number, picked: string | null): void {
		const card = this.questionCards[index];
		if (!card) return;
		this.questionCards.splice(index, 1);
		if (picked === null) card.resolve('The user cancelled the question.');
		else if (picked) card.resolve(picked);
		else card.resolve(card.draft.trim() || 'The user left the answer blank.');
		void this.render().catch(() => undefined);
	}

	private renderPermissions(root: HTMLElement): void {
		for (const [index, card] of this.permissionCards.entries()) {
			const panel = root.createDiv({ cls: 'decaf-edit' });
			const body = panel.createDiv({ cls: 'decaf-edit-body' });
			body.createDiv({ cls: 'decaf-edit-title', text: permissionTitle(card.prompt) });
			if (card.prompt.kind === 'command') body.createEl('pre', { text: card.prompt.subject });
			body.createDiv({ cls: 'decaf-edit-note', text: card.prompt.detail });
			if (card.escalated) body.createDiv({ cls: 'decaf-edit-note', text: 'Smart approval asked for this.' });
			const actions = panel.createDiv({ cls: 'decaf-edit-foot' }).createDiv({ cls: 'decaf-edit-actions' });
			const allow = actions.createEl('button', { text: 'Allow', cls: 'mod-cta' });
			const deny = actions.createEl('button', { text: 'Deny' });
			allow.addEventListener('click', () => this.answerPermission(index, 'allow'));
			deny.addEventListener('click', () => this.answerPermission(index, 'deny'));
		}
	}

	private answerPermission(index: number, answer: PermissionVerdict): void {
		const card = this.permissionCards[index];
		if (!card) return;
		this.permissionCards.splice(index, 1);
		card.resolve(answer);
		void this.render().catch(() => undefined);
	}

	private commitPartial(): void {
		this.keptAnswer = joinLive(this.keptAnswer, this.streamingText).trim();
		this.keptReasoning = joinLive(this.keptReasoning, this.reasoningText).trim();
		this.streamingText = '';
		this.reasoningText = '';
	}

	private liveAnswer(): string {
		return joinLive(this.keptAnswer, this.streamingText);
	}

	private liveReasoning(): string {
		return joinLive(this.keptReasoning, this.reasoningText);
	}

	private hasStream(): boolean {
		return this.liveAnswer().length > 0 || this.liveReasoning().length > 0;
	}

	private addStreamBubble(messages: HTMLElement): void {
		if (!this.hasStream()) return;
		const bubble = this.ensureStreamBubble(messages);
		this.paintThinking(bubble);
		void this.paintAnswer();
	}

	private async addThinking(parent: HTMLElement, reasoning: string, open: boolean, component: Component): Promise<void> {
		const details = parent.createEl('details', { cls: 'decaf-thinking' });
		if (open) details.open = true;
		details.createEl('summary', { text: 'Thinking' });
		const body = details.createDiv({ cls: 'decaf-thinking-body' });
		await this.renderVaultMarkdown(body, reasoning, this.file?.path ?? '', component);
	}

	private paintTimer(): void {
		if (this.renderLock > 0) return;
		const timer = this.messageScroller?.querySelector('.decaf-timer');
		if (timer) timer.textContent = this.elapsedLabel();
	}

	private paintStream(): void {
		if (this.renderLock > 0) return;
		const messages = this.messageScroller;
		if (!messages?.isConnected) return;
		if (!this.hasStream()) {
			messages.querySelector('.decaf-streaming')?.remove();
			this.resetGrowth(this.answerGrowth);
			this.resetGrowth(this.thinkingGrowth);
			return;
		}
		const bubble = this.ensureStreamBubble(messages);
		this.paintThinking(bubble);
		this.scheduleAnswerPaint();
		this.paintTimer();
		if (this.stickToBottom) messages.scrollTop = messages.scrollHeight;
	}

	private ensureStreamBubble(messages: HTMLElement): HTMLElement {
		const existing = messages.querySelector('.decaf-streaming');
		if (existing?.instanceOf(HTMLElement) && existing.querySelector('.decaf-stream-answer')) return existing;
		this.resetGrowth(this.answerGrowth);
		this.resetGrowth(this.thinkingGrowth);
		existing?.remove();
		const block = messages.createDiv({ cls: 'decaf-message is-assistant decaf-streaming' });
		const role = block.createDiv({ cls: 'decaf-role' });
		role.createSpan({ text: 'Decaf' });
		addRunMarks(role, this.replyRun, this.plugin.settings.connections);
		block.createDiv({ cls: 'decaf-stream-answer' });
		const status = messages.querySelector('.decaf-status');
		if (status) messages.insertBefore(block, status);
		return block;
	}

	private paintThinking(bubble: HTMLElement): void {
		const reasoning = this.liveReasoning();
		const current = bubble.querySelector('.decaf-thinking');
		if (!reasoning) {
			current?.remove();
			this.resetGrowth(this.thinkingGrowth);
			return;
		}
		let details = current?.instanceOf(HTMLElement) ? current : null;
		if (!details) {
			const created = bubble.createEl('details', { cls: 'decaf-thinking' });
			created.open = true;
			created.createEl('summary', { text: 'Thinking' });
			created.createDiv({ cls: 'decaf-thinking-body' });
			const answer = bubble.querySelector('.decaf-stream-answer');
			if (answer) bubble.insertBefore(created, answer);
			details = created;
		}
		if (!details.querySelector('.decaf-thinking-body')?.instanceOf(HTMLElement)) {
			details.createDiv({ cls: 'decaf-thinking-body' });
		}
	}

	private scheduleAnswerPaint(): void {
		if (this.answerPaint !== null) return;
		this.answerPaint = window.setTimeout(() => {
			this.answerPaint = null;
			void this.paintAnswer();
			void this.paintLiveThinking();
		}, 80);
	}

	private clearAnswerPaint(): void {
		if (this.answerPaint !== null) window.clearTimeout(this.answerPaint);
		this.answerPaint = null;
	}

	private async paintLiveThinking(): Promise<void> {
		if (this.renderLock > 0) {
			this.scheduleAnswerPaint();
			return;
		}
		const host = this.messageScroller?.querySelector('.decaf-streaming .decaf-thinking-body');
		if (!host?.instanceOf(HTMLElement)) {
			this.resetGrowth(this.thinkingGrowth);
			return;
		}
		await this.paintGrowing(host, this.liveReasoning(), this.thinkingGrowth);
	}

	private async paintAnswer(): Promise<void> {
		if (this.renderLock > 0) {
			this.scheduleAnswerPaint();
			return;
		}
		const host = this.messageScroller?.querySelector('.decaf-streaming .decaf-stream-answer');
		if (!host?.instanceOf(HTMLElement)) return;
		await this.paintGrowing(host, this.liveAnswer(), this.answerGrowth);
	}

	private async paintGrowing(host: HTMLElement, text: string, growth: StreamGrowth): Promise<void> {
		const token = ++growth.token;
		const cut = stableStreamCut(text);
		const stable = text.slice(0, cut);
		const tailText = text.slice(cut);
		let stableHost = host.querySelector(':scope > .decaf-stream-stable');
		let tailHost = host.querySelector(':scope > .decaf-stream-tail');
		if (!stableHost?.instanceOf(HTMLElement) || !tailHost?.instanceOf(HTMLElement) || !stable.startsWith(growth.stable)) {
			this.resetGrowth(growth, token);
			host.empty();
			stableHost = host.createDiv({ cls: 'decaf-stream-stable' });
			tailHost = host.createDiv({ cls: 'decaf-stream-tail' });
		}
		if (token !== growth.token) return;
		if (stable.length > growth.stable.length) {
			const added = stable.slice(growth.stable.length);
			tailHost.empty();
			this.dropTail(growth);
			if (added.trim()) {
				const chunk = stableHost.createDiv({ cls: 'decaf-stream-chunk' });
				const component = new Component();
				growth.parts.push(component);
				await this.renderVaultMarkdown(chunk, added, this.file?.path ?? '', component);
				if (token !== growth.token) {
					if (growth.parts.includes(component)) component.unload();
					const index = growth.parts.indexOf(component);
					if (index >= 0) growth.parts.splice(index, 1);
					chunk.remove();
					return;
				}
			}
			growth.stable = stable;
		}
		if (token !== growth.token || !tailHost?.instanceOf(HTMLElement)) return;
		tailHost.empty();
		this.dropTail(growth);
		if (!tailText.trim()) {
			this.stickStream();
			return;
		}
		const tail = new Component();
		growth.tail = tail;
		await this.renderVaultMarkdown(tailHost, closeOpenFence(tailText), this.file?.path ?? '', tail);
		if (token !== growth.token) {
			if (growth.tail === tail) this.dropTail(growth);
			return;
		}
		this.stickStream();
	}

	private resetGrowth(growth: StreamGrowth, token = growth.token + 1): void {
		for (const part of growth.parts) part.unload();
		growth.parts = [];
		this.dropTail(growth);
		growth.stable = '';
		growth.token = token;
	}

	private dropTail(growth: StreamGrowth): void {
		growth.tail?.unload();
		growth.tail = null;
	}

	private stickStream(): void {
		if (this.stickToBottom && this.messageScroller) this.messageScroller.scrollTop = this.messageScroller.scrollHeight;
	}

	refresh(): void {
		void this.render();
	}

	private renderEdits(root: HTMLElement): void {
		this.clampProposalTab();
		const proposal = this.proposals[this.proposalTab];
		if (!proposal) return;
		const ready = true;
		if (proposal.kind === 'create') this.renderCreate(root, proposal, ready);
		else if (proposal.kind === 'pdf') this.renderPdfSave(root, proposal, ready);
		else if (proposal.kind === 'append') this.renderAppend(root, proposal, ready);
		else if (proposal.kind === 'property') this.renderProperty(root, proposal, ready);
		else if (proposal.kind === 'property-rename') this.renderPropertyRename(root, proposal, ready);
		else if (proposal.kind === 'property-replace') this.renderPropertyReplace(root, proposal, ready);
		else if (proposal.kind === 'bookmark') this.renderBookmark(root, proposal, ready);
		else if (proposal.kind === 'plugin') this.renderPlugin(root, proposal, ready);
		else if (proposal.kind === 'tags') this.renderTags(root, proposal, ready);
		else if (proposal.kind === 'tag-rename') this.renderTagRename(root, proposal, ready);
		else if (proposal.kind === 'tag-pages') this.renderTagPages(root, proposal, ready);
		else if (proposal.kind === 'heading-rename') this.renderHeadingRename(root, proposal, ready);
		else if (proposal.kind === 'heading-move') this.renderHeadingMove(root, proposal, ready);
		else if (proposal.kind === 'move') this.renderMove(root, proposal, ready);
		else if (proposal.kind === 'trash') this.renderTrash(root, proposal, ready);
		else if (proposal.kind === 'image') this.renderImage(root, proposal, ready);
		else if (proposal.kind === 'excalidraw-create') this.renderExcalidrawCreate(root, proposal, ready);
		else if (proposal.kind === 'excalidraw-add') this.renderExcalidrawAdd(root, proposal, ready);
		else if (proposal.kind === 'excalidraw-export') this.renderExcalidrawExport(root, proposal, ready);
		else if (proposal.kind === 'templater-create') this.renderTemplaterCreate(root, proposal, ready);
		else if (proposal.kind === 'templater-apply') this.renderTemplaterApply(root, proposal, ready);
		else if (proposal.kind === 'templater-insert') this.renderTemplaterInsert(root, proposal, ready);
		else if (proposal.kind === 'templater-commands') this.renderTemplaterRun(root, proposal, ready);
		else if (proposal.kind === 'file') this.renderFile(root, proposal, ready);
		else if (proposal.kind === 'git') this.renderGit(root, proposal, ready);
		else if (proposal.kind === 'git-setup') this.renderGitSetup(root, proposal, ready);
		else if (proposal.kind === 'service') this.renderService(root, proposal, ready);
		else if (proposal.kind === 'project') this.renderProjectChange(root, proposal, ready);
		else if (proposal.kind === 'chat-project') this.renderChatProject(root, proposal, ready);
		else this.renderReplacement(root, proposal, ready);
	}

	private beginPreview(root: HTMLElement, ready: boolean): HTMLElement {
		const panel = root.createDiv({ cls: ready ? 'decaf-edit' : 'decaf-edit is-waiting' });
		if (this.proposals.length > 1) this.renderProposalTabs(panel);
		return panel.createDiv({ cls: 'decaf-edit-body' });
	}

	private renderProposalTabs(panel: HTMLElement): void {
		const tabs = panel.createDiv({ cls: 'decaf-edit-tabs', attr: { role: 'tablist', 'aria-label': 'Waiting previews' } });
		const labels = previewTabLabels(this.proposals);
		for (let index = 0; index < this.proposals.length; index += 1) {
			const selected = index === this.proposalTab;
			const button = tabs.createEl('button', {
				cls: selected ? 'decaf-edit-tab is-selected' : 'decaf-edit-tab',
				text: labels[index] ?? `Preview ${index + 1}`,
				attr: { type: 'button', role: 'tab', 'aria-selected': selected ? 'true' : 'false' },
			});
			button.disabled = this.applying;
			button.addEventListener('click', () => {
				if (this.applying || index === this.proposalTab) return;
				this.proposalTab = index;
				this.editError = null;
				void this.render();
			});
		}
	}

	private finishPreview(body: HTMLElement, ready: boolean, note: string, withOpen = false, stop: (() => void) | null = null): void {
		const panel = body.parentElement ?? body;
		if (ready && this.editError) body.createDiv({ cls: 'decaf-error', text: this.editError });
		const foot = panel.createDiv({ cls: 'decaf-edit-foot' });
		const actions = foot.createDiv({ cls: 'decaf-edit-actions' });
		const accept = actions.createEl('button', { text: 'Accept', cls: 'mod-cta' });
		const open = withOpen ? actions.createEl('button', { text: 'Accept and Open' }) : null;
		const reject = actions.createEl('button', { text: 'Reject' });
		const stopButton = stop ? actions.createEl('button', { text: 'Stop' }) : null;
		const bulk = ready && this.proposals.length > 1;
		const acceptAll = bulk ? actions.createEl('button', { text: 'Accept all', cls: 'mod-cta' }) : null;
		const rejectAll = bulk ? actions.createEl('button', { text: 'Reject all' }) : null;
		accept.disabled = !ready || this.applying;
		if (open) open.disabled = !ready || this.applying;
		reject.disabled = !ready || this.applying;
		if (acceptAll) acceptAll.disabled = this.applying;
		if (rejectAll) rejectAll.disabled = this.applying;
		foot.createDiv({ cls: 'decaf-edit-note', text: note });
		accept.addEventListener('click', () => {
			void this.acceptEdit(false);
		});
		open?.addEventListener('click', () => {
			void this.acceptEdit(true);
		});
		reject.addEventListener('click', () => {
			this.rejectSelected();
		});
		stopButton?.addEventListener('click', () => {
			stop?.();
		});
		acceptAll?.addEventListener('click', () => {
			void this.acceptAll();
		});
		rejectAll?.addEventListener('click', () => {
			this.rejectAll();
		});
	}

	private rejectSelected(): void {
		if (this.applying || this.proposals.length === 0) return;
		this.proposals.splice(this.proposalTab, 1);
		this.clampProposalTab();
		this.editError = null;
		this.releaseEdits();
		void this.render();
	}

	private clampProposalTab(): void {
		if (this.proposalTab < 0) this.proposalTab = 0;
		if (this.proposalTab >= this.proposals.length) this.proposalTab = Math.max(0, this.proposals.length - 1);
	}

	private renderSideDiff(parent: HTMLElement, before: string, after: string): void {
		const rows = sideBySideDiff(before, after);
		if (rows.length === 0) {
			parent.createEl('pre', { text: '(empty)' });
			return;
		}
		const box = parent.createDiv({ cls: 'decaf-diff' });
		const head = box.createDiv({ cls: 'decaf-diff-head' });
		head.createSpan({ text: 'Before' });
		head.createSpan({ text: 'After' });
		for (const row of rows) {
			if (row.left.kind === 'gap') {
				box.createDiv({ cls: 'decaf-diff-gap', text: row.left.text });
				continue;
			}
			const line = box.createDiv({ cls: 'decaf-diff-row' });
			this.renderDiffCell(line, row.left);
			this.renderDiffCell(line, row.right);
		}
	}

	private renderDiffCell(row: HTMLElement, cell: DiffCell): void {
		const node = row.createDiv({ cls: `decaf-diff-cell is-${cell.kind}` });
		node.createSpan({ cls: 'decaf-diff-num', text: cell.line === null ? '' : String(cell.line) });
		const text = node.createSpan({ cls: 'decaf-diff-text' });
		if (cell.spans.length === 0) {
			text.setText(cell.text);
			return;
		}
		for (const span of cell.spans) {
			text.createSpan({ cls: span.kind === 'same' ? 'decaf-diff-same' : `decaf-diff-mark is-${span.kind}`, text: span.text });
		}
	}

	private renderFileChanges(panel: HTMLElement, files: readonly { path: string; before: string; after: string }[]): void {
		if (files.length === 1 && files[0]) {
			this.renderSideDiff(panel, files[0].before, files[0].after);
			return;
		}
		const listed = files.slice(0, 40).map((file) => file.path);
		const more = files.length > listed.length ? `\n${files.length - listed.length} more notes` : '';
		panel.createEl('pre', { text: `${listed.join('\n')}${more}` });
	}

	private rejectAll(): void {
		if (this.applying || this.proposals.length < 2) return;
		this.proposals = [];
		this.proposalTab = 0;
		this.editError = null;
		this.releaseEdits();
		void this.render();
	}

	private releaseEdits(): void {
		if (this.proposals.length === 0) forgetNoteEdits();
	}

	private renderReplacement(root: HTMLElement, proposal: NoteProposal & { kind: 'edit' }, ready: boolean): void {
		const parts = proposal.hunks && proposal.hunks.length > 1
			? proposal.hunks
			: [{ oldString: proposal.oldString, newString: proposal.newString }];
		const panel = this.beginPreview(root, ready);
		const title = parts.length > 1 ? `Edit ${proposal.path} (${parts.length} passages)` : `Edit ${proposal.path}`;
		panel.createDiv({ cls: 'decaf-edit-title', text: title });
		for (let index = 0; index < parts.length; index += 1) {
			const part = parts[index];
			if (!part) continue;
			if (parts.length > 1) panel.createDiv({ cls: 'decaf-edit-label', text: `Passage ${index + 1}` });
			this.renderSideDiff(panel, part.oldString, part.newString);
		}
		const base = proposal.path.toLowerCase().endsWith('.base');
		this.finishPreview(panel, ready, base ? BASE_EDIT_NOTE : EDIT_NOTE, true);
	}

	private renderBookmark(root: HTMLElement, edit: BookmarkEdit, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		const title = edit.action === 'remove' ? `Remove bookmark ${edit.path}` : `Bookmark ${edit.path}`;
		panel.createDiv({ cls: 'decaf-edit-title', text: title });
		panel.createEl('pre', { text: edit.path });
		this.finishPreview(panel, ready, 'Accept updates bookmarks.');
	}

	private renderPlugin(root: HTMLElement, change: PluginChange, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		panel.createDiv({ cls: 'decaf-edit-title', text: change.title });
		panel.createEl('pre', { text: change.detail });
		this.finishPreview(panel, ready, change.note);
	}

	private renderPropertyReplace(root: HTMLElement, change: PropertyReplace, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		panel.createDiv({ cls: 'decaf-edit-title', text: `Change ${change.property} from ${change.from} to ${change.to}` });
		this.renderFileChanges(panel, change.files);
		this.finishPreview(panel, ready, 'Accept updates open notes through the editor. Closed notes are saved directly, and undo does not cover those. A Bases file keeps the old value.');
	}

	private renderPropertyRename(root: HTMLElement, rename: TagRename, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		panel.createDiv({ cls: 'decaf-edit-title', text: `Rename ${rename.from} to ${rename.to}` });
		this.renderFileChanges(panel, rename.files);
		this.finishPreview(panel, ready, 'Accept updates open notes through the editor. Closed notes are saved directly, and undo does not cover those. A Bases file keeps the old name.');
	}

	private renderProperty(root: HTMLElement, edit: NoteProperty, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		panel.createDiv({ cls: 'decaf-edit-title', text: `Property on ${edit.path}` });
		panel.createDiv({ cls: 'decaf-edit-label', text: edit.summary });
		this.renderSideDiff(panel, edit.before, edit.after);
		this.finishPreview(panel, ready, EDIT_NOTE, true);
	}

	private renderAppend(root: HTMLElement, edit: NoteAppend, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		panel.createDiv({ cls: 'decaf-edit-title', text: `Append to ${edit.path}` });
		panel.createDiv({ cls: 'decaf-edit-label', text: edit.where });
		this.renderSideDiff(panel, edit.before, edit.after);
		this.finishPreview(panel, ready, EDIT_NOTE, true);
	}

	private renderCreate(root: HTMLElement, create: NoteCreate, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		const base = create.path.toLowerCase().endsWith('.base');
		panel.createDiv({ cls: 'decaf-edit-title', text: base ? `New base ${create.path}` : `New note ${create.path}` });
		this.renderSideDiff(panel, '', create.content);
		const where = create.place === 'left' ? 'to the left of this chat' : create.place === 'right' ? 'to the right of this chat' : 'in a new tab';
		const note = base
			? `Accept creates this base and leaves it closed. Accept and Open opens it ${where}. Undo does not remove the new file.`
			: `Accept creates this note and leaves it closed. Accept and Open opens it ${where}. Undo does not remove the new note.`;
		this.finishPreview(panel, ready, note, true);
	}

	private renderPdfSave(root: HTMLElement, save: PdfSave, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		panel.createDiv({ cls: 'decaf-edit-title', text: `Save PDF ${save.path}` });
		panel.createEl('pre', { text: save.url });
		this.finishPreview(panel, ready, 'Accept downloads this PDF into the vault and opens it in a tab. Undo does not remove the file.');
	}

	private renderImage(root: HTMLElement, save: ImageSave, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		panel.createDiv({ cls: 'decaf-edit-title', text: `Save image ${save.path}` });
		panel.createEl('pre', { text: createPreview(save.prompt) || '(no prompt)' });
		this.finishPreview(panel, ready, 'Accept saves this image into the vault and opens it in a tab. Undo does not remove the file.');
	}

	private renderExcalidrawCreate(root: HTMLElement, create: ExcalidrawCreate, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		panel.createDiv({ cls: 'decaf-edit-title', text: `New drawing ${create.path}` });
		panel.createEl('pre', { text: describeScene(create.elements) || '(empty drawing)' });
		this.finishPreview(panel, ready, 'Accept creates this drawing and leaves it closed. Accept and Open opens it in a new tab. Undo does not remove the new file.', true);
	}

	private renderExcalidrawAdd(root: HTMLElement, add: ExcalidrawAdd, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		panel.createDiv({ cls: 'decaf-edit-title', text: `Add to ${add.path}` });
		panel.createEl('pre', { text: describeScene(add.elements) || '(empty drawing)' });
		this.finishPreview(panel, ready, 'Accept adds these elements to the open drawing and saves it.');
	}

	private renderTemplaterCreate(root: HTMLElement, create: TemplaterCreate, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		const folder = create.folder ? `${create.folder}/` : '';
		panel.createDiv({ cls: 'decaf-edit-title', text: `New note from ${create.template}` });
		panel.createEl('pre', { text: describeTemplaterCreate(create) });
		this.finishPreview(panel, ready, `Accept creates ${folder}${create.filename}.${create.extension} and leaves it closed. Templater keeps an existing file and writes the next name. Accept and Open opens it in a new tab. Undo does not remove the new note.`, true);
	}

	private renderTemplaterApply(root: HTMLElement, edit: TemplaterApply, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		panel.createDiv({ cls: 'decaf-edit-title', text: `Apply template to ${edit.path}` });
		panel.createEl('pre', { text: describeTemplaterApply(edit) });
		this.finishPreview(panel, ready, 'Accept leaves a closed note closed. Accept and Open opens it. A closed note is saved directly, and undo does not cover that save.', true);
	}

	private renderTemplaterInsert(root: HTMLElement, edit: TemplaterInsert, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		panel.createDiv({ cls: 'decaf-edit-title', text: `Insert template into ${edit.path}` });
		panel.createEl('pre', { text: describeTemplaterInsert(edit) });
		this.finishPreview(panel, ready, 'Accept inserts the template at the cursor. A question from the template stays on screen until it is answered.');
	}

	private renderTemplaterRun(root: HTMLElement, edit: TemplaterRun, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		panel.createDiv({ cls: 'decaf-edit-title', text: `Run commands in ${edit.path}` });
		panel.createEl('pre', { text: describeTemplaterRun(edit) });
		this.finishPreview(panel, ready, 'Accept leaves a closed note closed. Accept and Open opens it. A closed note is saved directly, and undo does not cover that save.', true);
	}

	private renderExcalidrawExport(root: HTMLElement, save: ExcalidrawExport, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		panel.createDiv({ cls: 'decaf-edit-title', text: `Export ${save.source}` });
		const scale = save.format === 'png' && save.scale !== 1 ? ` at scale ${save.scale}` : '';
		const kind = save.format === 'png' ? 'PNG' : 'SVG';
		panel.createEl('pre', { text: `${kind}${scale} to ${save.path}` });
		this.finishPreview(panel, ready, 'Accept writes this file and opens it in a tab. Undo does not remove the file.');
	}

	private renderTrash(root: HTMLElement, trash: NoteTrash, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		panel.createDiv({ cls: 'decaf-edit-title', text: `Trash ${trash.path}` });
		panel.createEl('pre', { text: trash.path });
		this.finishPreview(panel, ready, 'Accept moves the file to the trash, following the Deleted files setting. Undo does not bring it back.');
	}

	private renderMove(root: HTMLElement, move: NoteMove, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		panel.createDiv({ cls: 'decaf-edit-title', text: `Move ${move.path}` });
		const linked = move.links === 1 ? '1 note links to it.' : `${move.links} notes link to it.`;
		panel.createEl('pre', { text: `${move.path}\n${move.destination}\n\n${linked}` });
		this.finishPreview(panel, ready, 'Accept moves the file and updates links. Undo does not move it back.');
	}

	private renderHeadingMove(root: HTMLElement, move: HeadingMove, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		panel.createDiv({ cls: 'decaf-edit-title', text: `Move heading from ${move.path}` });
		panel.createDiv({ cls: 'decaf-edit-label', text: `${move.heading} to ${move.destination}` });
		const source = move.files.find((file) => file.path === move.path) ?? move.files[0];
		if (source) this.renderSideDiff(panel, source.before, source.after);
		panel.createDiv({ cls: 'decaf-edit-label', text: `New note ${move.destination}` });
		this.renderSideDiff(panel, '', move.section);
		const others = move.files.filter((file) => file.path !== move.path && file.path !== move.destination);
		if (others.length > 0) {
			const count = others.length === 1 ? '1 other note changes.' : `${others.length} other notes change.`;
			panel.createDiv({ cls: 'decaf-edit-label', text: count });
			this.renderFileChanges(panel, others);
		}
		this.finishPreview(panel, ready, 'Accept updates an open note through the editor. A closed note is saved directly, and undo does not cover that save. Undo does not remove the new note.');
	}

	private renderHeadingRename(root: HTMLElement, rename: HeadingRename, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		panel.createDiv({ cls: 'decaf-edit-title', text: `Rename heading in ${rename.path}` });
		panel.createDiv({ cls: 'decaf-edit-label', text: `${rename.from} to ${rename.to}` });
		this.renderFileChanges(panel, rename.files);
		this.finishPreview(panel, ready, 'Accept updates an open note through the editor. A closed note is saved directly, and undo does not cover that save.');
	}

	private renderTagRename(root: HTMLElement, rename: TagRename, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		const pairs = rename.changes && rename.changes.length > 0 ? rename.changes : [{ from: rename.from, to: rename.to }];
		const first = pairs[0];
		const title = pairs.length === 1 && first ? `Rename #${first.from} to #${first.to}` : `Rename ${pairs.length} tags`;
		panel.createDiv({ cls: 'decaf-edit-title', text: title });
		const pairLines = pairs.map((pair) => `#${pair.from} to #${pair.to}`).join('\n');
		const merges = rename.merges && rename.merges.length > 0 ? `\nMerges into ${rename.merges.map((tag) => `#${tag}`).join(', ')}. Accept cannot be undone.` : '';
		panel.createEl('pre', { text: `${pairLines}${merges}` });
		this.renderFileChanges(panel, rename.files);
		const note = rename.merges && rename.merges.length > 0
			? 'An alias that is exactly the old tag is renamed too. Accept cannot be undone. Open notes update through the editor. Closed notes are saved directly, and undo does not cover those.'
			: 'An alias that is exactly the old tag is renamed too. Accept updates open notes through the editor. Closed notes are saved directly, and undo does not cover those.';
		this.finishPreview(panel, ready, note);
	}

	private renderTagPages(root: HTMLElement, pages: TagPages, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		const first = pages.pages[0];
		const title = pages.pages.length === 1 && first ? `New tag page ${first.path}` : 'New tag pages';
		panel.createDiv({ cls: 'decaf-edit-title', text: title });
		if (pages.pages.length === 1 && first) {
			panel.createDiv({ cls: 'decaf-edit-label', text: `#${first.tag}` });
			this.renderSideDiff(panel, '', first.content);
		} else {
			panel.createEl('pre', { text: pages.pages.map((page) => `${page.path}\n#${page.tag}`).join('\n\n') });
		}
		const note = pages.pages.length === 1
			? 'Accept creates this note and leaves it closed. Accept and Open opens it in a new tab. Undo does not remove the new note.'
			: 'Accept creates these notes and leaves them closed. Accept and Open opens them in new tabs. Undo does not remove the new notes.';
		this.finishPreview(panel, ready, note, true);
	}

	private renderTags(root: HTMLElement, edit: TagNoteEdit, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		if (edit.files && edit.files.length > 1) {
			panel.createDiv({ cls: 'decaf-edit-title', text: `Tags on ${edit.files.length} notes` });
			panel.createDiv({ cls: 'decaf-edit-label', text: edit.summary });
			this.renderFileChanges(panel, edit.files);
			this.finishPreview(panel, ready, 'Accept updates open notes through the editor. Closed notes are saved directly, and undo does not cover those.');
			return;
		}
		panel.createDiv({ cls: 'decaf-edit-title', text: `Tags on ${edit.path}` });
		panel.createDiv({ cls: 'decaf-edit-label', text: edit.summary });
		this.renderSideDiff(panel, edit.before, edit.after);
		this.finishPreview(panel, ready, EDIT_NOTE, true);
	}

	private renderFile(root: HTMLElement, change: FileWrite, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		panel.createDiv({ cls: 'decaf-edit-title', text: change.title });
		panel.createDiv({ cls: 'decaf-edit-label', text: change.body });
		this.renderSideDiff(panel, change.before ?? '', change.after);
		this.finishPreview(panel, ready, change.note);
	}

	private renderService(root: HTMLElement, change: ServiceChange, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		panel.createDiv({ cls: 'decaf-edit-title', text: change.title });
		panel.createEl('pre', { text: change.preview });
		this.finishPreview(panel, ready, change.note);
	}

	private renderGit(root: HTMLElement, change: GitChange, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		panel.createDiv({ cls: 'decaf-edit-title', text: change.title });
		panel.createDiv({ cls: 'decaf-edit-label', text: change.body });
		panel.createEl('pre', { text: ['git', ...change.args].join(' ') });
		const stop = ready && this.gitControl ? () => this.gitControl?.stop() : null;
		this.finishPreview(panel, ready, change.note, false, stop);
	}

	private renderGitSetup(root: HTMLElement, setup: GitSetup, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		panel.createDiv({ cls: 'decaf-edit-title', text: `Git is not set up for ${setup.rootId}` });
		const detail = setup.offers.includes('init')
			? `${setup.folder}\nVersion control for this root is Git.\ngit rev-parse did not find a repository here.`
			: `${setup.folder}\nVersion control for this root is Git.\nGit is not installed. Decaf does not install it.`;
		panel.createEl('pre', { text: detail });
		const card = panel.parentElement ?? panel;
		if (ready && this.editError) panel.createDiv({ cls: 'decaf-error', text: this.editError });
		const actions = card.createDiv({ cls: 'decaf-edit-foot' }).createDiv({ cls: 'decaf-edit-actions' });
		const labels: Record<GitSetup['offers'][number], string> = {
			init: 'Initialize',
			none: 'Use no version control',
			folder: 'Change folder',
		};
		for (const offer of setup.offers) {
			const button = actions.createEl('button', { text: labels[offer], cls: offer === 'init' ? 'mod-cta' : '' });
			button.disabled = !ready || this.applying;
			button.addEventListener('click', () => {
				void this.applyGitSetup(setup, offer);
			});
		}
		const reject = actions.createEl('button', { text: 'Reject' });
		reject.disabled = !ready || this.applying;
		reject.addEventListener('click', () => {
			this.rejectSelected();
		});
		const stop = ready && this.gitControl ? actions.createEl('button', { text: 'Stop' }) : null;
		stop?.addEventListener('click', () => {
			this.gitControl?.stop();
		});
		if (ready && this.proposals.length > 1) {
			const acceptAll = actions.createEl('button', { text: 'Accept all', cls: 'mod-cta' });
			const rejectAll = actions.createEl('button', { text: 'Reject all' });
			acceptAll.disabled = this.applying;
			rejectAll.disabled = this.applying;
			acceptAll.addEventListener('click', () => {
				void this.acceptAll();
			});
			rejectAll.addEventListener('click', () => {
				this.rejectAll();
			});
		}
	}

	private async applyGitChange(proposal: GitChange): Promise<void> {
		const control = new ReplyControl();
		this.gitControl = control;
		try {
			await this.render().catch(() => undefined);
			let extra: Record<string, string> | undefined;
			if (proposal.editor) {
				const exec = await runGit(['--exec-path'], proposal.cwd, control.whenStopped());
				if (exec.stopped) throw new Error('The command was stopped.');
				if (exec.enoent) throw new Error('Git is not installed. Decaf does not install it.');
				const execPath = exec.code === 0 ? exec.stdout.trim().split(/\r?\n/)[0] ?? '' : '';
				extra = gitEditorEnv(execPath, gitPathEntries());
			}
			if (proposal.env) extra = { ...extra, ...proposal.env };
			const result = await runGit(proposal.args, proposal.cwd, control.whenStopped(), extra);
			if (result.stopped) throw new Error('The command was stopped.');
			if (result.enoent) throw new Error('Git is not installed. Decaf does not install it.');
			if (result.timedOut) throw new Error(formatGitOutput(result));
			if (result.cut && result.code === null) {
				this.gitNotice = formatGitOutput({ ...result, code: 0 });
				return;
			}
			if (result.code !== 0) {
				let text = formatGitOutput(result);
				if (proposal.conflicts) {
					const unmerged = await runGit(['diff', '--name-only', '--diff-filter=U'], proposal.cwd, control.whenStopped());
					const names = unmerged.code === 0 ? unmerged.stdout.split(/\r?\n/).map((line) => line.trim()).filter((line) => line.length > 0) : [];
					if (names.length > 0) text = `${text}\nUnmerged paths:\n${names.join('\n')}`;
				}
				throw new Error(text);
			}
			this.gitNotice = formatGitOutput(result);
		} finally {
			this.gitControl = null;
		}
	}

	private async applyGitSetup(proposal: GitSetup, choice: GitSetup['offers'][number]): Promise<void> {
		if (this.applying || this.proposals[this.proposalTab] !== proposal) return;
		this.applying = true;
		this.editError = null;
		try {
			if (choice === 'folder') {
				this.rootsPicker = true;
				this.dropProposal(proposal);
				return;
			}
			if (choice === 'none') {
				await applyVersionControlNone(this.app, proposal, () => this.plugin.saveSettings(), this.plugin.settings);
				this.dropProposal(proposal);
				return;
			}
			const control = new ReplyControl();
			this.gitControl = control;
			await this.render().catch(() => undefined);
			const result = await runGit(['init'], proposal.folder, control.whenStopped());
			if (result.stopped) throw new Error('The command was stopped.');
			if (result.enoent) throw new Error('Git is not installed. Decaf does not install it.');
			if (result.timedOut || result.code !== 0) throw new Error(formatGitOutput(result));
			this.gitNotice = formatGitOutput(result);
			this.dropProposal(proposal);
		} catch (error) {
			if (this.proposals.includes(proposal)) {
				this.editError = error instanceof Error && error.message ? error.message : 'Could not set up Git.';
			}
		} finally {
			this.gitControl = null;
			this.applying = false;
			await this.render();
		}
	}

	private async acceptEdit(openNote: boolean): Promise<void> {
		const proposal = this.proposals[this.proposalTab];
		if (!proposal || this.applying) return;
		this.applying = true;
		this.editError = null;
		try {
			await this.render().catch(() => undefined);
			const applied = await this.applyProposal(proposal, openNote);
			if (applied) this.dropProposal(proposal);
		} finally {
			this.applying = false;
			this.releaseEdits();
			await this.render();
		}
	}

	private dropProposal(proposal: NoteProposal): void {
		const index = this.proposals.indexOf(proposal);
		if (index < 0) return;
		this.proposals.splice(index, 1);
		this.clampProposalTab();
	}

	private async acceptAll(): Promise<void> {
		if (this.applying || this.proposals.length < 2) return;
		const pending = this.proposals.slice();
		this.applying = true;
		this.editError = null;
		try {
			await this.render().catch(() => undefined);
			await acceptQueued(pending, () => this.proposals[0], (proposal) => {
				if (proposal.kind === 'git-setup') {
					this.editError = 'Choose initialize, no version control, or change folder.';
					return Promise.resolve(false);
				}
				if (proposal.kind === 'git' && proposal.danger !== null) {
					this.editError = 'This one publishes or discards. Accept it on its own.';
					return Promise.resolve(false);
				}
				return this.applyProposal(proposal, false);
			}, async () => {
				this.proposals.shift();
				this.clampProposalTab();
				await this.render().catch(() => undefined);
			});
		} finally {
			this.applying = false;
			this.releaseEdits();
			await this.render();
		}
	}

	private async applyProposal(proposal: NoteProposal, openNote: boolean): Promise<boolean> {
		try {
			if (proposal.kind === 'create') await applyNoteCreate(this.app, proposal, this.leaf, openNote);
			else if (proposal.kind === 'pdf') await applyPdfSave(this.app, proposal, this.leaf);
			else if (proposal.kind === 'append') await applyNoteEdit(this.app, { path: proposal.path, oldString: proposal.before, newString: proposal.after }, openNote);
			else if (proposal.kind === 'property') await applyNoteEdit(this.app, { path: proposal.path, oldString: proposal.before, newString: proposal.after }, openNote);
			else if (proposal.kind === 'property-rename') await applyTagRename(this.app, proposal.files);
			else if (proposal.kind === 'property-replace') await applyTagRename(this.app, proposal.files);
			else if (proposal.kind === 'bookmark') await applyBookmark(this.app, proposal);
			else if (proposal.kind === 'plugin') await applyPlugin(this.app, proposal);
			else if (proposal.kind === 'tags' && proposal.files && proposal.files.length > 1) await applyTagRename(this.app, proposal.files);
			else if (proposal.kind === 'tags') await applyNoteEdit(this.app, { path: proposal.path, oldString: proposal.before, newString: proposal.after }, openNote);
			else if (proposal.kind === 'tag-rename') await applyTagRename(this.app, proposal.files);
			else if (proposal.kind === 'tag-pages') await applyTagPages(this.app, proposal.pages, this.leaf, openNote);
			else if (proposal.kind === 'heading-rename') await applyTagRename(this.app, proposal.files);
			else if (proposal.kind === 'move') await applyNoteMove(this.app, proposal);
			else if (proposal.kind === 'trash') await applyNoteTrash(this.app, proposal);
			else if (proposal.kind === 'image') await applyImageSave(this.app, proposal, this.leaf);
			else if (proposal.kind === 'excalidraw-create') await applyExcalidrawCreate(this.app, proposal, this.leaf, openNote);
			else if (proposal.kind === 'excalidraw-add') await applyExcalidrawAdd(this.app, proposal);
			else if (proposal.kind === 'excalidraw-export') await applyExcalidrawExport(this.app, proposal, this.leaf);
			else if (proposal.kind === 'templater-create') await applyTemplaterCreate(this.app, proposal, this.leaf, openNote);
			else if (proposal.kind === 'templater-apply') await applyTemplaterApply(this.app, proposal, this.leaf, openNote);
			else if (proposal.kind === 'templater-insert') await applyTemplaterInsert(this.app, proposal);
			else if (proposal.kind === 'templater-commands') await applyTemplaterRun(this.app, proposal, this.leaf, openNote);
			else if (proposal.kind === 'file') await applyFileWrite(proposal);
			else if (proposal.kind === 'git') {
				await this.applyGitChange(proposal);
				return true;
			} else if (proposal.kind === 'service') {
				await applyServiceChange(this.plugin.settings, proposal, () => this.plugin.saveSettings());
				return true;
			} else if (proposal.kind === 'project') {
				await this.applyProjectChange(proposal, openNote);
				return true;
			} else if (proposal.kind === 'chat-project') {
				await this.applyChatProject(proposal);
				return true;
			} else if (proposal.kind === 'git-setup') {
				throw new Error('Choose initialize, no version control, or change folder.');
			} else if (proposal.kind === 'heading-move') {
				const content = proposal.section.endsWith('\n') ? proposal.section : `${proposal.section}\n`;
				await applyNoteCreate(this.app, { path: proposal.destination, content, place: 'tab' }, this.leaf);
				await applyTagRename(this.app, proposal.files);
			}
			else if (proposal.path.toLowerCase().endsWith('.base')) await applyBaseEdit(this.app, proposal, openNote, this.leaf);
			else await applyNoteEdit(this.app, proposal, openNote);
			return true;
		} catch (error) {
			if (this.proposals.includes(proposal)) {
				this.editError = error instanceof Error && error.message ? error.message : 'Could not apply that edit.';
			}
			return false;
		}
	}

	private projectMarkdown(): string | null {
		return this.projectState && !isBadProject(this.projectState) ? this.projectState.markdown : null;
	}

	private projectMarkdowns(): string[] | null {
		if (!this.filedProject()) return null;
		if (this.projectChain.length > 0) return this.projectChain.map((row) => row.markdown);
		const markdown = this.projectMarkdown();
		return markdown ? [markdown] : null;
	}

	private async loadFiledChain(): Promise<void> {
		const filed = this.filedProject();
		this.projectChain = filed ? await loadProjectChain(this.app, filed.path) : [];
	}

	private filedProject(): ResolvedProject | null {
		return this.projectState && !isBadProject(this.projectState) ? this.projectState : null;
	}

	private chatSettings(markdown: string): ResolvedChatSettings {
		return resolveChatSettings(markdown, this.projectMarkdowns(), {
			accountId: defaultConnection(this.plugin.settings)?.id ?? null,
			approval: this.plugin.settings.defaultApproval,
		});
	}

	private chatApproval(markdown: string): ApprovalMode {
		return this.chatSettings(markdown).approval;
	}

	private noteOnlyRoots(markdown: string): boolean {
		if (!this.projectMarkdowns()) return false;
		return noteOnlyFlag(markdown, NOTE_ROOTS_KEY) || readRoots(markdown).links === null;
	}

	private editsProjectRoots(markdown: string): boolean {
		return this.projectMarkdowns() !== null && !this.noteOnlyRoots(markdown);
	}

	private rootsEditMarkdown(chatMarkdown: string): string {
		if (this.editsProjectRoots(chatMarkdown)) return this.projectMarkdown() ?? chatMarkdown;
		return chatMarkdown;
	}

	filedProjectPath(): string | null {
		return this.filedProject()?.path ?? chatProjectPath(this.app, this.file);
	}

	paintProjectSide(): void {
		this.projectSide = this.plugin.projectSideShown();
		const label = this.projectSide ? 'Hide project' : 'Show project';
		this.projectSideAction?.setAttribute('aria-label', label);
		this.projectSideToggle?.setText(label);
	}

	private toggleProjectSide(): void {
		if (!this.filedProjectPath()) return;
		if (this.plugin.projectSideShown()) void this.plugin.hideChatProjectSide();
		else void this.plugin.showChatProjectSide();
	}

	private syncProjectSideIfNeeded(): void {
		const key = `${this.file?.path ?? ''}|${this.filedProjectPath() ?? ''}|${this.projectSide ? '1' : '0'}`;
		if (key === this.projectSideKey) return;
		this.projectSideKey = key;
		void this.plugin.syncProjectSide(false);
	}

	private renderProjectBar(root: HTMLElement, markdown: string): void {
		const bar = root.createDiv({ cls: 'decaf-project-bar' });
		const bad = this.projectState && isBadProject(this.projectState) ? this.projectState : null;
		const filed = this.filedProject();
		if (bad) {
			bar.createSpan({ cls: 'decaf-project-error', text: bad.error });
			const fix = bar.createEl('button', { text: 'Fix', attr: { type: 'button' } });
			fix.addEventListener('click', () => {
				void this.chooseChatProject();
			});
		} else if (filed) {
			bar.createSpan({ cls: 'decaf-project-name', text: filed.name, attr: { title: filed.path } });
			const open = bar.createEl('button', { text: 'Open project', attr: { type: 'button' } });
			open.addEventListener('click', () => {
				const file = this.app.vault.getAbstractFileByPath(filed.path);
				if (file instanceof TFile) void this.plugin.openProject(file);
			});
			const side = bar.createEl('button', { text: this.projectSide ? 'Hide project' : 'Show project', attr: { type: 'button' } });
			side.addEventListener('click', () => this.toggleProjectSide());
			this.projectSideToggle = side;
			this.paintProjectSide();
		} else {
			bar.createSpan({ cls: 'decaf-project-name', text: 'No project' });
		}
		const change = bar.createEl('button', { text: 'Project', attr: { type: 'button' } });
		change.addEventListener('click', () => {
			void this.chooseChatProject();
		});
		if (filed || bad) {
			const noteOnly = bar.createEl('button', { text: 'Note only', attr: { type: 'button' } });
			noteOnly.addEventListener('click', () => {
				this.noteOnlyPicker = !this.noteOnlyPicker;
				void this.render();
			});
		}
		if (this.noteOnlyPicker && (filed || bad)) this.renderNoteOnlyPicker(root, markdown);
	}

	private renderNoteOnlyPicker(root: HTMLElement, markdown: string): void {
		const panel = root.createDiv({ cls: 'decaf-picker' });
		panel.createDiv({ cls: 'decaf-picker-title', text: 'Note only' });
		panel.createDiv({ cls: 'decaf-picker-desc', text: 'A checked setting stays on this chat. The others follow the project.' });
		const settings = this.chatSettings(markdown);
		this.noteOnlyChoice(panel, 'Account', settings.noteAccount, (on) => {
			void this.setNoteOnly('account', on);
		});
		this.noteOnlyChoice(panel, 'Model', settings.noteModel, (on) => {
			void this.setNoteOnly('model', on);
		});
		this.noteOnlyChoice(panel, 'Approval', settings.noteApprove, (on) => {
			void this.setNoteOnly('approve', on);
		});
		this.noteOnlyChoice(panel, 'Roots', this.noteOnlyRoots(markdown), (on) => {
			void this.setNoteOnly('roots', on);
		});
		const cancel = panel.createDiv({ cls: 'decaf-picker-actions' }).createEl('button', { text: 'Cancel', attr: { type: 'button' } });
		cancel.addEventListener('click', () => {
			this.noteOnlyPicker = false;
			void this.render();
		});
	}

	private noteOnlyChoice(panel: HTMLElement, label: string, on: boolean, change: (on: boolean) => void): void {
		const row = panel.createEl('label', { cls: 'decaf-project-todo' });
		const box = row.createEl('input', { attr: { type: 'checkbox' } });
		box.checked = on;
		row.createSpan({ text: label });
		box.addEventListener('change', () => change(box.checked));
	}

	private async chooseChatProject(): Promise<void> {
		const chat = this.file;
		if (!chat) return;
		const projects = listProjectNotes(this.app);
		const current = this.filedProject()?.path ?? null;
		const chosen = await askChatProject(this.app, projects, current);
		if (chosen === undefined) return;
		if (!chosen) {
			await fileChatInProject(this.app, chat, null, false);
			await this.render();
			void this.plugin.syncProjectSide(false);
			return;
		}
		const project = this.app.vault.getAbstractFileByPath(chosen);
		if (!(project instanceof TFile)) return;
		let move = false;
		if (projectFolderForChat(this.app, project)) {
			move = await askConfirm(this.app, 'Move chat', 'Move this chat into the project folder?', 'Move');
		}
		await fileChatInProject(this.app, chat, project, move);
		await this.render();
		void this.plugin.syncProjectSide(true);
	}

	private async setNoteOnly(kind: 'account' | 'model' | 'approve' | 'roots', on: boolean): Promise<void> {
		const file = this.file;
		if (!file || !this.projectMarkdowns()) return;
		const markdown = await this.app.vault.cachedRead(file);
		const settings = this.chatSettings(markdown);
		await this.app.vault.process(file, (data) => {
			let next = data;
			if (kind === 'account') {
				next = setNoteOnlyFlag(next, NOTE_ACCOUNT_KEY, on);
				if (on && settings.accountId) next = setChatAccount(next, settings.accountId);
			} else if (kind === 'model') {
				next = setNoteOnlyFlag(next, NOTE_MODEL_KEY, on);
				if (on && settings.model) next = setChatChoice(next, { model: settings.model, context: settings.context, effort: settings.effort });
			} else if (kind === 'approve') {
				next = setNoteOnlyFlag(next, NOTE_APPROVE_KEY, on);
				if (on) next = writeApproval(next, settings.approval);
			} else {
				next = setNoteOnlyFlag(next, NOTE_ROOTS_KEY, on);
			}
			return next;
		});
		await this.render();
	}

	private renderProjectChange(root: HTMLElement, change: ProjectChange, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		panel.createDiv({ cls: 'decaf-edit-title', text: change.action === 'adopt' ? `Make ${change.path} a project` : `New project ${change.path}` });
		panel.createEl('pre', { text: change.preview || change.path });
		if (change.content) this.renderSideDiff(panel, '', change.content);
		this.finishPreview(panel, ready, 'Accept creates or marks the project and leaves it closed. Accept and Open opens the project page. Undo does not remove a new project.', true);
	}

	private renderChatProject(root: HTMLElement, change: ChatProjectChange, ready: boolean): void {
		const panel = this.beginPreview(root, ready);
		const title = change.projectPath ? `File ${change.path} in ${change.projectPath}` : `Leave ${change.path} with no project`;
		panel.createDiv({ cls: 'decaf-edit-title', text: title });
		this.renderSideDiff(panel, change.before, change.after);
		const note = change.move ? 'Accept files the chat and moves it into the project folder. Undo does not move it back.' : 'Accept writes the project link on the chat.';
		this.finishPreview(panel, ready, note);
	}

	private async applyProjectChange(change: ProjectChange, openNote: boolean): Promise<void> {
		const file = change.action === 'adopt'
			? await adoptProjectFile(this.app, change.path)
			: await createPlannedProject(this.app, change.path, change.folder, change.content);
		if (openNote) await this.plugin.openProject(file, true);
	}

	private async applyChatProject(change: ChatProjectChange): Promise<void> {
		const chat = this.app.vault.getAbstractFileByPath(change.path);
		if (!(chat instanceof TFile)) throw new Error('That chat is missing.');
		const project = change.projectPath ? this.app.vault.getAbstractFileByPath(change.projectPath) : null;
		if (change.projectPath && !(project instanceof TFile)) throw new Error('That project is missing.');
		await fileChatInProject(this.app, chat, project instanceof TFile ? project : null, change.move);
	}

	private renderAccountBar(root: HTMLElement, accountId: string | null, resolvedId: string | null, choice: ModelChoice | null, messages: ParsedChat['messages'], markdown: string): void {
		const bar = root.createDiv({ cls: 'decaf-account' });
		const connections = this.plugin.settings.connections;
		if (connections.length === 0) {
			bar.createSpan({ cls: 'decaf-account-note', text: 'Add an account in Decaf settings.' });
			this.renderApprovalButton(bar, markdown);
			this.renderSettingsButton(bar);
			this.renderHotkeysButton(bar);
			this.renderRootsBar(root, markdown);
			if (this.approvalPicker) this.renderApprovalPicker(root, this.chatApproval(markdown));
			return;
		}
		const selected = connections.find((connection) => connection.id === (resolvedId ?? ''));
		this.renderAccountSummary(bar, connections, accountId, selected, choice?.model ?? '');
		if (choice && selected) this.renderModelSummary(bar, selected, choice);
		this.renderUsage(bar, choice?.context ?? null, messages);
		this.renderApprovalButton(bar, markdown);
		this.renderSettingsButton(bar);
		this.renderHotkeysButton(bar);
		this.renderRootsBar(root, markdown);
		if (this.usageOpen) this.renderUsagePanel(root, messages, selected ?? null);
		if (this.approvalPicker) this.renderApprovalPicker(root, this.chatApproval(markdown));
		if (this.accountPicker) this.renderAccountPicker(root, connections, resolvedId);
		if (this.picker && choice && selected?.provider === 'xai') {
			renderModelPicker(root, this.picker.draft, this.picker.step, (value) => {
				if (!this.picker) return;
				const next = applyStep(this.picker.draft, this.picker.step, value);
				if (next.step === 'done') {
					this.picker = null;
					void this.setChoice(next.choice);
					return;
				}
				this.picker = { step: next.step, draft: next.choice };
				void this.render();
			}, () => {
				if (!this.picker) return;
				const step = previousStep(this.picker.draft, this.picker.step);
				if (!step) return;
				this.picker = { ...this.picker, step };
				void this.render();
			}, () => {
				this.picker = null;
				void this.render();
			});
		}
		if (this.remotePicker && selected && this.remotePicker.connectionId === selected.id && choice) {
			this.renderServerPicker(root, choice);
		}
	}

	private renderAccountSummary(bar: HTMLElement, connections: readonly Connection[], accountId: string | null, selected: Connection | undefined, model: string): void {
		if (selected) {
			const name = accountDisplayName(selected, connections);
			bar.createSpan({ cls: 'decaf-account-name', text: name, attr: { title: name } });
			const email = selected.oauth?.email?.trim();
			if (email) bar.createSpan({ cls: 'decaf-account-email', text: email, attr: { title: email } });
			const warning = accountWarning(selected, model);
			if (warning) bar.createSpan({ cls: 'decaf-account-note', text: warning, attr: { title: warning } });
		} else if (accountId) {
			bar.createSpan({ cls: 'decaf-account-name', text: accountId, attr: { title: 'This account is no longer in Decaf settings.' } });
		}
		const change = bar.createEl('button', { text: 'Change Account', attr: { type: 'button' } });
		change.disabled = this.busy;
		change.addEventListener('click', () => {
			if (this.busy) return;
			if (this.accountPicker) {
				this.accountPicker = false;
			} else {
				this.picker = null;
				this.remotePicker = null;
				this.remoteToken += 1;
				this.rootsPicker = false;
				this.closeRootsPanel();
				this.approvalPicker = false;
				this.usageOpen = false;
				this.accountPicker = true;
			}
			void this.render();
		});
	}

	private renderAccountPicker(root: HTMLElement, connections: readonly Connection[], resolvedId: string | null): void {
		const panel = root.createDiv({ cls: 'decaf-picker' });
		panel.createDiv({ cls: 'decaf-picker-title', text: 'Account' });
		for (const connection of connections) {
			const button = panel.createEl('button', {
				cls: connection.id === resolvedId ? 'decaf-picker-option is-selected' : 'decaf-picker-option',
				attr: { type: 'button' },
			});
			button.createSpan({ text: accountDisplayName(connection, connections) });
			const detail = accountPickerDetail(connection);
			if (detail) {
				const description = button.createSpan({ cls: 'decaf-picker-desc', text: detail });
				description.addEventListener('click', (event) => event.preventDefault());
			}
			button.addEventListener('click', () => {
				void this.pickAccount(connection.id);
			});
		}
		const actions = panel.createDiv({ cls: 'decaf-picker-actions' });
		const cancel = actions.createEl('button', { text: 'Cancel', attr: { type: 'button' } });
		cancel.addEventListener('click', () => {
			this.accountPicker = false;
			void this.render();
		});
	}

	private async pickAccount(accountId: string): Promise<void> {
		this.accountPicker = false;
		await this.setAccount(accountId);
		await this.render();
	}

	private renderModelSummary(bar: HTMLElement, connection: Connection, choice: ModelChoice): void {
		const summary = summarizeChoice(choice);
		const cluster = bar.createDiv({ cls: 'decaf-model' });
		cluster.createSpan({ cls: 'decaf-model-name', text: summary.name.trim() || 'No model' });
		if (summary.context) cluster.createSpan({ cls: 'decaf-model-context', text: summary.context, attr: { title: summary.contextTitle ?? '' } });
		if (summary.effort && connection.provider === 'xai') cluster.createSpan({ cls: 'decaf-model-effort', text: summary.effort });
		const change = cluster.createEl('button', { text: 'Change Model', attr: { type: 'button' } });
		change.disabled = this.busy;
		change.addEventListener('click', () => {
			if (this.busy) return;
			this.accountPicker = false;
			this.rootsPicker = false;
			this.closeRootsPanel();
			this.approvalPicker = false;
			this.usageOpen = false;
			if (usesServerModels(connection.provider)) {
				this.picker = null;
				void this.openServerModels(connection);
				return;
			}
			this.remotePicker = null;
			this.remoteToken += 1;
			this.picker = { step: 'model', draft: choice };
			void this.render();
		});
	}

	private renderServerPicker(root: HTMLElement, choice: ModelChoice): void {
		const picker = this.remotePicker;
		if (!picker) return;
		const panel = root.createDiv({ cls: 'decaf-picker' });
		panel.createDiv({ cls: 'decaf-picker-title', text: 'Models' });
		if (picker.loading) panel.createDiv({ cls: 'decaf-picker-desc', text: 'Asking the server…' });
		if (picker.error) panel.createDiv({ cls: 'decaf-picker-desc', text: picker.error });
		if (picker.models.length > 0) {
			panel.addClass('decaf-model-list');
			renderServerModelList(panel, picker.models, choice.model, picker.filter, (filter) => {
				picker.filter = filter;
			}, picker.sort, (sort) => {
				picker.sort = sort;
			}, (model) => {
				void this.pickListedServerModel(choice, model);
			}, this.lmStudioPickerActions(picker.connectionId));
		}
		const actions = panel.createDiv({ cls: 'decaf-picker-actions' });
		const typed = actions.createEl('input', { attr: { type: 'text', placeholder: 'model id' } });
		typed.value = choice.model;
		const use = actions.createEl('button', { text: 'Use', attr: { type: 'button' } });
		const applyTyped = () => {
			void this.pickServerModel(choice, typed.value);
		};
		use.addEventListener('click', applyTyped);
		typed.addEventListener('keydown', (event) => {
			if (event.key !== 'Enter' || event.isComposing) return;
			event.preventDefault();
			event.stopPropagation();
			applyTyped();
		});
		const cancel = actions.createEl('button', { text: 'Cancel', attr: { type: 'button' } });
		cancel.addEventListener('click', () => {
			this.remotePicker = null;
			this.remoteToken += 1;
			void this.render();
		});
	}

	private async openServerModels(connection: Connection): Promise<void> {
		const token = ++this.remoteToken;
		this.remotePicker = { connectionId: connection.id, loading: true, models: [], error: '', filter: emptyListedModelFilter(), sort: emptyListedModelSort(), busyId: '' };
		await this.render();
		if (token !== this.remoteToken) return;
		try {
			const models = connection.provider === 'lmstudio'
				? await listLmStudioModels(connection.baseUrl, connection.apiKey)
				: await listModels(connection.baseUrl, connection.apiKey);
			if (token !== this.remoteToken) return;
			this.remotePicker = { connectionId: connection.id, loading: false, models, error: '', filter: emptyListedModelFilter(), sort: emptyListedModelSort(), busyId: '' };
		} catch (error) {
			if (token !== this.remoteToken) return;
			const message = error instanceof Error && error.message ? error.message : 'Could not load models.';
			this.remotePicker = { connectionId: connection.id, loading: false, models: [], error: message, filter: emptyListedModelFilter(), sort: emptyListedModelSort(), busyId: '' };
		}
		await this.render();
		if (token !== this.remoteToken) return;
		const search = this.contentEl.querySelector('input.decaf-model-filter');
		if (search?.instanceOf(HTMLInputElement)) search.focus();
	}

	private async pickServerModel(choice: ModelChoice, model: string): Promise<void> {
		const trimmed = model.trim();
		if (!trimmed || this.busy) return;
		const listed = listedModelById(this.remotePicker?.models ?? [], trimmed);
		await this.pickListedServerModel(choice, listed ?? { id: trimmed, context: null });
	}

	private async pickListedServerModel(choice: ModelChoice, model: { id: string; context: number | null; deviceId?: string | null }): Promise<void> {
		const trimmed = model.id.trim();
		if (!trimmed || this.busy) return;
		const connection = this.plugin.settings.connections.find((item) => item.id === this.remotePicker?.connectionId);
		const models = this.remotePicker?.models ?? [];
		try {
			if (connection?.provider === 'lmstudio' && model.deviceId && modelOnSeveralMachines(models, trimmed)) {
				await preferLmStudioModelDevice(connection.baseUrl, model.deviceId);
			}
		} catch (error) {
			if (this.remotePicker) {
				this.remotePicker = { ...this.remotePicker, error: error instanceof Error && error.message ? error.message : 'Could not choose that machine.' };
				await this.render();
			}
			return;
		}
		this.remotePicker = null;
		this.remoteToken += 1;
		await this.setChoice({ model: trimmed, context: model.context ?? choice.context, effort: null });
		await this.render();
	}

	private lmStudioPickerActions(connectionId: string): { busyId: string; onLoad: (model: ListedModel) => void; onUnload: (model: ListedModel) => void } | undefined {
		const connection = this.plugin.settings.connections.find((item) => item.id === connectionId);
		if (!connection || connection.provider !== 'lmstudio' || !this.remotePicker) return undefined;
		return {
			busyId: this.remotePicker.busyId,
			onLoad: (model) => {
				void this.loadLmStudioPickerModel(connection, model);
			},
			onUnload: (model) => {
				void this.unloadLmStudioPickerModel(connection, model);
			},
		};
	}

	private async loadLmStudioPickerModel(connection: Connection, model: ListedModel): Promise<void> {
		const picker = this.remotePicker;
		if (!picker || picker.busyId) return;
		picker.busyId = listedModelRowKey(model);
		picker.error = '';
		await this.render();
		try {
			if (model.deviceId && modelOnSeveralMachines(picker.models, model.id)) {
				await preferLmStudioModelDevice(connection.baseUrl, model.deviceId);
			}
			await loadLmStudioModel(connection.baseUrl, connection.apiKey, model.loadId ?? model.id, loadContextForModel(model, null));
			const models = await listLmStudioModels(connection.baseUrl, connection.apiKey);
			if (this.remotePicker?.connectionId !== connection.id) return;
			this.remotePicker = { ...this.remotePicker, loading: false, models, error: '', busyId: '' };
		} catch (error) {
			if (this.remotePicker?.connectionId !== connection.id) return;
			const message = error instanceof Error && error.message ? error.message : 'Could not load that model.';
			this.remotePicker = { ...this.remotePicker, busyId: '', error: message };
		}
		await this.render();
	}

	private async unloadLmStudioPickerModel(connection: Connection, model: ListedModel): Promise<void> {
		const picker = this.remotePicker;
		if (!picker || picker.busyId) return;
		picker.busyId = listedModelRowKey(model);
		picker.error = '';
		await this.render();
		try {
			await unloadLmStudioModel(connection.baseUrl, connection.apiKey, model.instanceId ?? model.id);
			const models = await listLmStudioModels(connection.baseUrl, connection.apiKey);
			if (this.remotePicker?.connectionId !== connection.id) return;
			this.remotePicker = { ...this.remotePicker, loading: false, models, error: '', busyId: '' };
		} catch (error) {
			if (this.remotePicker?.connectionId !== connection.id) return;
			const message = error instanceof Error && error.message ? error.message : 'Could not unload that model.';
			this.remotePicker = { ...this.remotePicker, busyId: '', error: message };
		}
		await this.render();
	}

	private renderRootsBar(root: HTMLElement, markdown: string): void {
		const bar = root.createDiv({ cls: 'decaf-roots-bar' });
		const list = bar.createDiv({ cls: 'decaf-roots-list' });
		const vaultPath = vaultBasePath(this.app) || this.app.vault.getName();
		const vault = list.createSpan({ cls: 'decaf-root-chip' });
		vault.createSpan({ cls: 'decaf-root-id', text: 'vault' });
		vault.createSpan({ cls: 'decaf-root-path', text: vaultPath, attr: { title: vaultPath } });
		const filed = this.projectMarkdowns() !== null;
		const read = readRoots(this.rootsEditMarkdown(markdown));
		const machine = this.machineLabel();
		if (read.error) {
			list.createSpan({ cls: 'decaf-account-note', text: read.error });
		} else if (filed || this.showRootNotes(readRoots(markdown))) {
			for (const chip of this.linkedRootChips(markdown, machine)) {
				const item = list.createSpan({ cls: 'decaf-root-chip' });
				item.createSpan({ cls: 'decaf-root-id', text: chip.id });
				item.createSpan({ cls: 'decaf-root-path', text: chip.detail, attr: { title: chip.title } });
			}
		} else {
			for (const id of read.map.ids) {
				const entry = read.map.byId[id];
				if (!entry) continue;
				const chip = list.createSpan({ cls: 'decaf-root-chip' });
				chip.createSpan({ cls: 'decaf-root-id', text: id });
				const folder = entry.paths[machine];
				chip.createSpan({
					cls: 'decaf-root-path',
					text: folder ?? `Missing on ${machine}`,
					attr: { title: folder ?? '' },
				});
			}
		}
		const button = bar.createEl('button', { text: 'Change Roots', attr: { type: 'button' } });
		button.disabled = this.busy;
		button.addEventListener('click', () => {
			if (this.busy) return;
			this.accountPicker = false;
			this.picker = null;
			this.remotePicker = null;
			this.remoteToken += 1;
			this.approvalPicker = false;
			this.noteOnlyPicker = false;
			this.usageOpen = false;
			this.rootsError = '';
			this.rootsPicker = !this.rootsPicker;
			if (!this.rootsPicker) this.closeRootsPanel();
			void this.render();
		});
		if (this.rootsPicker) this.renderRootsPanel(root, markdown);
	}

	private renderRootsPanel(root: HTMLElement, markdown: string): void {
		const panel = root.createDiv({ cls: 'decaf-picker' });
		panel.createDiv({ cls: 'decaf-picker-title', text: 'Roots' });
		const filed = this.projectMarkdowns() !== null;
		if (filed) {
			const noteOnly = panel.createEl('label', { cls: 'decaf-project-todo' });
			const box = noteOnly.createEl('input', { attr: { type: 'checkbox' } });
			box.checked = this.noteOnlyRoots(markdown);
			noteOnly.createSpan({ text: 'Note only' });
			box.addEventListener('change', () => {
				void this.setNoteOnly('roots', box.checked);
			});
			if (!this.editsProjectRoots(markdown)) this.renderLockedProjectRoots(panel);
		}
		const editMarkdown = this.rootsEditMarkdown(markdown);
		const read = readRoots(editMarkdown);
		if (read.error) {
			panel.createDiv({ cls: 'decaf-picker-desc', text: read.error });
			this.renderRootsCancel(panel);
			return;
		}
		if (this.showRootNotes(read) || (filed && this.editsProjectRoots(markdown))) {
			this.renderLinkedRoots(panel, editMarkdown, read.links === null ? { ...read, links: [] } : read);
			return;
		}
		const machine = this.machineLabel();
		if (read.map.ids.length === 0) panel.createDiv({ cls: 'decaf-picker-desc', text: 'This chat uses the vault only.' });
		for (const id of read.map.ids) {
			const entry = read.map.byId[id];
			if (!entry) continue;
			const row = panel.createDiv({ cls: 'decaf-root' });
			row.createSpan({ cls: 'decaf-root-id', text: id });
			const folder = entry.paths[machine];
			row.createSpan({ cls: 'decaf-root-path', text: folder ?? `Missing on ${machine}`, attr: { title: folder ?? '' } });
			if (folder) {
				const clear = row.createEl('button', { text: 'Clear path', attr: { type: 'button' } });
				clear.addEventListener('click', () => {
					void this.clearRootPath(id, machine);
				});
			}
			const remove = row.createEl('button', { text: 'Remove', attr: { type: 'button' } });
			remove.addEventListener('click', () => {
				void this.removeChatRoot(id);
			});
			for (const name of entry.machines) {
				if (name === machine || !entry.paths[name]) continue;
				panel.createDiv({ cls: 'decaf-picker-desc', text: `${name}: ${entry.paths[name]}` });
			}
		}
		if (this.rootsError) panel.createDiv({ cls: 'decaf-picker-desc', text: this.rootsError });
		const actions = panel.createDiv({ cls: 'decaf-picker-actions' });
		const name = actions.createEl('input', { attr: { type: 'text', placeholder: 'Name' } });
		const folder = actions.createEl('input', { attr: { type: 'text', placeholder: 'Folder path' } });
		const browse = actions.createEl('button', { text: 'Browse', attr: { type: 'button' } });
		browse.addEventListener('click', () => {
			void pickDirectory(folder.value).then((chosen) => {
				if (chosen.path) {
					folder.value = chosen.path;
					return;
				}
				if (chosen.unavailable) {
					this.rootsError = 'The folder dialog is not available. Type the folder path.';
					void this.render();
				}
			});
		});
		const add = actions.createEl('button', { text: 'Add', attr: { type: 'button' } });
		add.addEventListener('click', () => {
			void this.addChatRoot(name.value, folder.value, machine);
		});
		folder.addEventListener('keydown', (event) => {
			if (event.key !== 'Enter' || event.isComposing) return;
			event.preventDefault();
			void this.addChatRoot(name.value, folder.value, machine);
		});
		const linkNotes = panel.createDiv({ cls: 'decaf-picker-actions' }).createEl('button', { text: 'Link a root note', attr: { type: 'button' } });
		linkNotes.addEventListener('click', () => {
			this.preferRootNotes = true;
			this.rootsError = '';
			void this.render();
		});
		this.renderRootsCancel(panel);
	}

	private renderRootsCancel(panel: HTMLElement): void {
		const cancel = panel.createDiv({ cls: 'decaf-picker-actions' }).createEl('button', { text: 'Cancel', attr: { type: 'button' } });
		cancel.addEventListener('click', () => {
			this.rootsPicker = false;
			this.closeRootsPanel();
			void this.render();
		});
	}

	private async addChatRoot(name: string, folder: string, machine: string): Promise<void> {
		const file = this.file;
		if (!file || this.busy) return;
		if (!name.trim()) {
			this.rootsError = 'Enter a name.';
			await this.render();
			return;
		}
		const checked = inspectRootFolder(folder, vaultBasePath(this.app));
		if ('error' in checked) {
			this.rootsError = checked.error;
			await this.render();
			return;
		}
		await this.app.vault.process(file, (data) => {
			const current = readRoots(data);
			if (current.error) return data;
			const id = rootIdFor(name, current.map.ids);
			return writeRoots(data, setMachinePath(current.map, id, machine, checked.path));
		});
		this.rootsError = '';
		await this.render();
	}

	private async clearRootPath(id: string, machine: string): Promise<void> {
		const file = this.file;
		if (!file || this.busy) return;
		await this.app.vault.process(file, (data) => {
			const current = readRoots(data);
			if (current.error) return data;
			return writeRoots(data, clearMachine(current.map, id, machine));
		});
		await this.render();
	}

	private async removeChatRoot(id: string): Promise<void> {
		const file = this.file;
		if (!file || this.busy) return;
		if (!await askConfirm(this.app, 'Remove root', `Remove the root "${id}" from this chat? Other computers lose it too.`, 'Remove')) return;
		await this.app.vault.process(file, (data) => {
			const current = readRoots(data);
			if (current.error) return data;
			return writeRoots(data, removeRoot(current.map, id));
		});
		await this.render();
	}

	private showRootNotes(read: ReadRoots): boolean {
		if (read.error) return false;
		if (read.links !== null) return true;
		if (read.map.ids.length === 0) return true;
		return this.preferRootNotes;
	}

	private closeRootsPanel(): void {
		this.preferRootNotes = false;
		this.rootConfig = null;
		this.rootsError = '';
	}

	private closeNoteSuggest(): void {
		this.rootNoteSuggest?.close();
		this.rootNoteSuggest = null;
	}

	private machineLabel(): string {
		return machineName(this.app.loadLocalStorage(MACHINE_KEY));
	}

	private linkedRootChips(markdown: string, machine: string): Array<{ id: string; detail: string; title: string }> {
		const extra = extraRootsForChat(this.app, markdown, this.projectMarkdowns(), this.file?.path ?? '', machine, vaultBasePath(this.app));
		if ('error' in extra) return [{ id: 'roots', detail: extra.error, title: extra.error }];
		return extra.roots.map((root) => ({
			id: root.id || root.link || 'root',
			detail: rootChipText(root, machine),
			title: root.folder ?? root.notePath ?? root.link,
		}));
	}

	private renderLockedProjectRoots(panel: HTMLElement): void {
		const chain = this.projectMarkdowns();
		if (!chain) return;
		const machine = this.machineLabel();
		panel.createDiv({ cls: 'decaf-picker-desc', text: 'Project roots stay on this chat.' });
		const seen = new Set<string>();
		for (const markdown of chain) {
			const extra = extraRoots(this.app, markdown, this.filedProject()?.path ?? '', machine, vaultBasePath(this.app));
			if ('error' in extra) {
				panel.createDiv({ cls: 'decaf-picker-desc', text: extra.error });
				return;
			}
			for (const root of extra.roots) {
				const key = (root.link || root.id).toLowerCase();
				if (key && seen.has(key)) continue;
				if (key) seen.add(key);
				const row = panel.createDiv({ cls: 'decaf-root' });
				row.createSpan({ cls: 'decaf-root-id', text: root.id || root.link || 'root' });
				row.createSpan({ cls: 'decaf-root-path', text: rootChipText(root, machine), attr: { title: root.folder ?? '' } });
			}
		}
	}

	private renderLinkedRoots(panel: HTMLElement, markdown: string, read: ReadRoots): void {
		if (this.rootConfig && this.rootConfigDraft?.path === this.rootConfig) {
			this.renderRootConfig(panel);
			return;
		}
		const machine = this.machineLabel();
		const extra = extraRoots(this.app, markdown, this.file?.path ?? this.filedProject()?.path ?? '', machine, vaultBasePath(this.app));
		const links = read.links ?? [];
		if (links.length === 0 && read.map.ids.length > 0) {
			panel.createDiv({ cls: 'decaf-picker-desc', text: 'Linking a root note replaces the folder list on this chat.' });
		} else if ('error' in extra) {
			panel.createDiv({ cls: 'decaf-picker-desc', text: extra.error });
		} else if (extra.roots.length === 0) {
			panel.createDiv({ cls: 'decaf-picker-desc', text: 'This chat uses the vault only.' });
		}
		if (!('error' in extra)) {
			for (const root of extra.roots) this.renderLinkedRoot(panel, root, machine);
		}
		const linked = this.linkedNotePaths(links);
		const others = listRootNotes(this.app).filter((row) => !linked.has(row.path));
		if (others.length > 0) {
			panel.createDiv({ cls: 'decaf-picker-desc', text: 'Other root notes' });
			for (const row of others.slice(0, 40)) {
				const line = panel.createDiv({ cls: 'decaf-root' });
				line.createSpan({ cls: 'decaf-root-id', text: row.name });
				const add = line.createEl('button', { text: 'Add', attr: { type: 'button' } });
				add.addEventListener('click', () => {
					void this.linkExistingRoot(row.path);
				});
			}
		}
		if (this.rootsError) panel.createDiv({ cls: 'decaf-picker-desc', text: this.rootsError });
		this.renderRootCreate(panel);
		this.renderRootsCancel(panel);
	}

	private renderLinkedRoot(panel: HTMLElement, root: ExtraRoot, machine: string): void {
		const row = panel.createDiv({ cls: 'decaf-root' });
		row.createSpan({ cls: 'decaf-root-id', text: root.id || root.link || 'root' });
		row.createSpan({ cls: 'decaf-root-path', text: rootChipText(root, machine), attr: { title: root.folder ?? '' } });
		if (!root.problem) row.createSpan({ cls: 'decaf-picker-desc', text: rootKindLabel(root) });
		if (root.notePath) {
			const configure = row.createEl('button', { text: 'Configure', attr: { type: 'button' } });
			configure.addEventListener('click', () => {
				void this.openRootConfig(root.notePath ?? '');
			});
		}
		const remove = row.createEl('button', { text: 'Remove', attr: { type: 'button' } });
		remove.addEventListener('click', () => {
			void this.unlinkRoot(root.link);
		});
	}

	private renderRootCreate(panel: HTMLElement): void {
		const actions = panel.createDiv({ cls: 'decaf-picker-actions' });
		this.rootNoteSuggest = mountRootNoteField(this.app, actions, this.rootDraft);
		const folder = actions.createEl('input', { attr: { type: 'text', placeholder: 'Folder path' } });
		folder.value = this.rootDraft.folder;
		folder.addEventListener('input', () => {
			this.rootDraft.folder = folder.value;
		});
		folder.addEventListener('blur', () => {
			void this.suggestRootDraft(folder.value);
		});
		const type = this.choiceSelect(actions, ROOT_TYPES, this.rootDraft.type, (value) => {
			this.rootDraft.type = value as RootType;
			this.rootDraft.touchedKind = true;
		});
		const version = this.choiceSelect(actions, ROOT_VERSIONS, this.rootDraft.versionControl, (value) => {
			this.rootDraft.versionControl = value as RootVersionControl;
			this.rootDraft.touchedKind = true;
		});
		const writes = this.choiceSelect(actions, ROOT_WRITES, this.rootDraft.writes, (value) => {
			this.rootDraft.writes = value as RootWrites;
		});
		type.title = 'Root type';
		version.title = 'Version control';
		writes.title = 'Writes';
		const browse = actions.createEl('button', { text: 'Browse', attr: { type: 'button' } });
		browse.addEventListener('click', () => {
			void this.browseRootFolder('create');
		});
		const add = actions.createEl('button', { text: 'Add', attr: { type: 'button' } });
		add.addEventListener('click', () => {
			void this.addRootNote();
		});
	}

	private renderRootConfig(panel: HTMLElement): void {
		const draft = this.rootConfigDraft;
		if (!draft) return;
		panel.createDiv({ cls: 'decaf-picker-desc', text: draft.path });
		const actions = panel.createDiv({ cls: 'decaf-picker-actions' });
		this.choiceSelect(actions, ROOT_TYPES, draft.type, (value) => {
			draft.type = value as RootType;
		}).title = 'Root type';
		this.choiceSelect(actions, ROOT_VERSIONS, draft.versionControl, (value) => {
			draft.versionControl = value as RootVersionControl;
		}).title = 'Version control';
		this.choiceSelect(actions, ROOT_WRITES, draft.writes, (value) => {
			draft.writes = value as RootWrites;
		}).title = 'Writes';
		const folder = actions.createEl('input', { attr: { type: 'text', placeholder: 'Folder on this computer' } });
		folder.value = draft.folder;
		folder.addEventListener('input', () => {
			draft.folder = folder.value;
		});
		const browse = actions.createEl('button', { text: 'Browse', attr: { type: 'button' } });
		browse.addEventListener('click', () => {
			void this.browseRootFolder('config');
		});
		const save = actions.createEl('button', { text: 'Save', cls: 'mod-cta', attr: { type: 'button' } });
		save.addEventListener('click', () => {
			void this.saveRootConfig();
		});
		const open = actions.createEl('button', { text: 'Open note', attr: { type: 'button' } });
		open.addEventListener('click', () => {
			void this.openRootNote(draft.path);
		});
		const back = actions.createEl('button', { text: 'Back', attr: { type: 'button' } });
		back.addEventListener('click', () => {
			this.rootConfig = null;
			this.rootsError = '';
			void this.render();
		});
		if (this.rootsError) panel.createDiv({ cls: 'decaf-picker-desc', text: this.rootsError });
	}

	private choiceSelect(parent: HTMLElement, choices: readonly { value: string; label: string }[], current: string, onChange: (value: string) => void): HTMLSelectElement {
		const select = parent.createEl('select');
		for (const choice of choices) {
			const option = select.createEl('option', { text: choice.label });
			option.value = choice.value;
		}
		select.value = current;
		select.addEventListener('change', () => onChange(select.value));
		return select;
	}

	private linkedNotePaths(links: readonly string[]): Set<string> {
		const paths = new Set<string>();
		const source = this.file?.path ?? '';
		for (const link of links) {
			const dest = this.app.metadataCache.getFirstLinkpathDest(link, source);
			if (dest instanceof TFile) paths.add(dest.path);
		}
		return paths;
	}

	private async browseRootFolder(target: 'create' | 'config'): Promise<void> {
		const typed = target === 'config' ? this.rootConfigDraft?.folder ?? '' : this.rootDraft.folder;
		const chosen = await pickDirectory(typed);
		if (!chosen.path) {
			if (chosen.unavailable) {
				this.rootsError = 'The folder dialog is not available. Type the folder path.';
				await this.render();
			}
			return;
		}
		if (target === 'config' && this.rootConfigDraft) {
			this.rootConfigDraft.folder = chosen.path;
			await this.render();
			return;
		}
		this.rootDraft.folder = chosen.path;
		await this.suggestRootDraft(chosen.path);
	}

	private async suggestRootDraft(folder: string): Promise<void> {
		const trimmed = folder.trim();
		if (!trimmed || this.rootDraft.touchedKind) return;
		const token = ++this.rootProbeToken;
		const marker = configFolderName(this.app.vault.configDir);
		const hasVaultConfig = marker !== '' && existsSync(path.join(trimmed, marker));
		const probe = await probeRepo(trimmed);
		if (token !== this.rootProbeToken || this.rootDraft.touchedKind) return;
		const suggestion = suggestRootKind(hasVaultConfig, probe.kind === 'repo');
		this.rootDraft.folder = trimmed;
		this.rootDraft.type = suggestion.type;
		this.rootDraft.versionControl = suggestion.versionControl;
		await this.render();
	}

	private async addRootNote(): Promise<void> {
		this.rootProbeToken += 1;
		const chat = this.file;
		if (!chat || this.busy) return;
		const name = this.rootDraft.name.trim();
		if (!name) {
			this.rootsError = 'Enter a note.';
			await this.render();
			return;
		}
		const target = await this.rootsTargetFile();
		if (!target) return;
		const current = readRoots(await skillNoteText(this.app, target.file));
		if (current.error) {
			this.rootsError = current.error;
			await this.render();
			return;
		}
		if (current.links === null && current.map.ids.length > 0) {
			const confirmed = await askConfirm(this.app, 'Replace roots', target.project ? 'Linking a root note replaces the folder list on this project.' : 'Linking a root note replaces the folder list on this chat.', 'Replace');
			if (!confirmed) return;
		}
		let created: TFile;
		try {
			created = await commitRootChoice(this.app, {
				typed: name,
				selectedPath: this.rootDraft.notePath,
				creating: this.rootDraft.creating,
				type: this.rootDraft.type,
				versionControl: this.rootDraft.versionControl,
				writes: this.rootDraft.writes,
				folder: this.rootDraft.folder,
				machine: this.machineLabel(),
				vaultPath: vaultBasePath(this.app),
			});
		} catch (error) {
			this.rootsError = error instanceof Error ? error.message : 'That root could not be created.';
			await this.render();
			return;
		}
		await this.linkRootFile(target.file, created);
		this.rootDraft = emptyRootDraft();
		this.rootsError = '';
		await this.render();
	}

	private async linkExistingRoot(notePath: string): Promise<void> {
		const chat = this.file;
		const root = this.app.vault.getAbstractFileByPath(notePath);
		if (!chat || this.busy || !(root instanceof TFile)) return;
		const target = await this.rootsTargetFile();
		if (!target) return;
		const current = readRoots(await skillNoteText(this.app, target.file));
		if (current.error) {
			this.rootsError = current.error;
			await this.render();
			return;
		}
		if (current.links === null && current.map.ids.length > 0) {
			const confirmed = await askConfirm(this.app, 'Replace roots', target.project ? 'Linking a root note replaces the folder list on this project.' : 'Linking a root note replaces the folder list on this chat.', 'Replace');
			if (!confirmed) return;
		}
		await this.linkRootFile(target.file, root);
		this.rootsError = '';
		await this.render();
	}

	private async rootsTargetFile(): Promise<{ file: TFile; project: boolean } | null> {
		const chat = this.file;
		if (!chat) return null;
		const markdown = await this.app.vault.cachedRead(chat);
		if (!this.editsProjectRoots(markdown)) return { file: chat, project: false };
		const project = this.filedProject();
		const file = project ? this.app.vault.getAbstractFileByPath(project.path) : null;
		if (!(file instanceof TFile)) return null;
		return { file, project: true };
	}

	private async linkRootFile(host: TFile, root: TFile): Promise<void> {
		const target = rootLinkTarget(root);
		const markdown = await skillNoteText(this.app, host);
		const current = readRoots(markdown);
		if (current.error) return;
		const links = current.links ?? [];
		const next = links.includes(target) ? writeRootLinks(markdown, links) : writeRootLinks(markdown, [...links, target]);
		await saveSkillDocument(this.app, host, next);
		const chat = this.file;
		if (chat && host.path === chat.path && this.projectMarkdowns()) {
			await this.app.vault.process(chat, (data) => setNoteOnlyFlag(data, NOTE_ROOTS_KEY, true));
		}
	}

	private async unlinkRoot(link: string): Promise<void> {
		const chat = this.file;
		if (!chat || this.busy) return;
		const markdown = await this.app.vault.cachedRead(chat);
		if (this.noteOnlyRoots(markdown) && this.projectRootLinks().has(link.toLowerCase())) {
			this.rootsError = 'A chat cannot drop a project root.';
			await this.render();
			return;
		}
		const target = await this.rootsTargetFile();
		if (!target) return;
		const where = target.project ? 'this project' : 'this chat';
		if (!await askConfirm(this.app, 'Remove root', `Remove this root from ${where}? The root note stays.`, 'Remove')) return;
		const currentMarkdown = await skillNoteText(this.app, target.file);
		const current = readRoots(currentMarkdown);
		if (current.error || current.links === null) return;
		await saveSkillDocument(this.app, target.file, writeRootLinks(currentMarkdown, current.links.filter((item) => item !== link)));
		await this.render();
	}

	private projectRootLinks(): Set<string> {
		const chain = this.projectMarkdowns();
		if (!chain) return new Set();
		const links = new Set<string>();
		for (const markdown of chain) {
			for (const item of readRoots(markdown).links ?? []) links.add(item.toLowerCase());
		}
		return links;
	}

	private async openRootConfig(notePath: string): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(notePath);
		if (!(file instanceof TFile)) {
			this.rootsError = 'That root note is missing.';
			await this.render();
			return;
		}
		const parsed = readRootNote(await rootNoteText(this.app, file));
		if ('error' in parsed) {
			this.rootsError = parsed.error;
			await this.render();
			return;
		}
		this.rootConfig = file.path;
		this.rootConfigDraft = {
			path: file.path,
			type: parsed.note.type,
			versionControl: parsed.note.versionControl,
			writes: parsed.note.writes,
			folder: parsed.note.paths[this.machineLabel()] ?? '',
		};
		this.rootsError = '';
		await this.render();
	}

	private async saveRootConfig(): Promise<void> {
		const draft = this.rootConfigDraft;
		const file = draft ? this.app.vault.getAbstractFileByPath(draft.path) : null;
		if (!draft || !(file instanceof TFile) || this.busy) return;
		const text = await rootNoteText(this.app, file);
		const parsed = readRootNote(text);
		if ('error' in parsed) {
			this.rootsError = parsed.error;
			await this.render();
			return;
		}
		const paths = { ...parsed.note.paths };
		const machine = this.machineLabel();
		const folder = draft.folder.trim();
		if (!folder) delete paths[machine];
		else {
			const checked = inspectRootFolder(folder, vaultBasePath(this.app));
			if ('error' in checked) {
				this.rootsError = checked.error;
				await this.render();
				return;
			}
			paths[machine] = checked.path;
		}
		await saveRootDocument(this.app, file, writeRootFields(text, {
			type: draft.type,
			versionControl: draft.versionControl,
			writes: draft.writes,
			paths,
		}));
		this.rootsError = '';
		await this.render();
	}

	private async openRootNote(notePath: string): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(notePath);
		if (!(file instanceof TFile)) return;
		await this.app.workspace.getLeaf('tab').openFile(file);
	}

	private renderApprovalButton(bar: HTMLElement, markdown: string): void {
		const mode = this.chatApproval(markdown);
		const label = mode === 'smart' ? 'Smart' : mode === 'always' ? 'Always' : 'Ask';
		const button = bar.createEl('button', { text: label, cls: 'decaf-approve', attr: { type: 'button', title: 'Approval' } });
		button.addEventListener('click', () => {
			if (this.approvalPicker) {
				this.approvalPicker = false;
			} else {
				this.accountPicker = false;
				this.picker = null;
				this.remotePicker = null;
				this.remoteToken += 1;
				this.rootsPicker = false;
				this.closeRootsPanel();
				this.usageOpen = false;
				this.approvalPicker = true;
			}
			void this.render();
		});
	}

	private renderApprovalPicker(root: HTMLElement, mode: ApprovalMode): void {
		const panel = root.createDiv({ cls: 'decaf-picker' });
		panel.createDiv({ cls: 'decaf-picker-title', text: 'Approval' });
		const choices: Array<{ mode: ApprovalMode; label: string; detail: string }> = [
			{ mode: 'ask', label: 'Ask', detail: 'A new site, an outside path, or a command asks in the chat.' },
			{ mode: 'smart', label: 'Smart', detail: 'Ordinary work runs. A delete, an install, a publish, or credentials ask.' },
			{ mode: 'always', label: 'Always', detail: 'Those prompts are skipped. A deny rule, the denylist, and a hook still stop the call.' },
		];
		for (const choice of choices) {
			const button = panel.createEl('button', {
				cls: choice.mode === mode ? 'decaf-picker-option is-selected' : 'decaf-picker-option',
				attr: { type: 'button' },
			});
			button.createSpan({ text: choice.label });
			const description = button.createSpan({ cls: 'decaf-picker-desc', text: choice.detail });
			description.addEventListener('click', (event) => event.preventDefault());
			button.addEventListener('click', () => {
				void this.setApproval(choice.mode);
			});
		}
		const actions = panel.createDiv({ cls: 'decaf-picker-actions' });
		const cancel = actions.createEl('button', { text: 'Cancel', attr: { type: 'button' } });
		cancel.addEventListener('click', () => {
			this.approvalPicker = false;
			void this.render();
		});
	}

	private async setApproval(mode: ApprovalMode): Promise<void> {
		const file = this.file;
		if (!file) return;
		this.approvalPicker = false;
		const markdown = await this.app.vault.cachedRead(file);
		const settings = this.chatSettings(markdown);
		const project = this.filedProject();
		if (project && !settings.noteApprove) {
			const projectFile = this.app.vault.getAbstractFileByPath(project.path);
			if (projectFile instanceof TFile) {
				const current = await skillNoteText(this.app, projectFile);
				await saveSkillDocument(this.app, projectFile, writeApproval(current, mode));
			}
		} else if (project && settings.noteApprove) {
			await this.app.vault.process(file, (data) => writeApproval(data, mode));
		} else {
			await this.app.vault.process(file, (data) => setChatApproval(data, mode));
		}
		await this.render();
	}

	private renderSettingsButton(bar: HTMLElement): void {
		const button = bar.createEl('button', {
			cls: 'decaf-settings-button',
			attr: { type: 'button', 'aria-label': 'Decaf settings', title: 'Decaf settings' },
		});
		setIcon(button, 'settings');
		button.addEventListener('click', () => {
			openDecafSettings(this.app, this.plugin.manifest.id);
		});
	}

	private renderHotkeysButton(bar: HTMLElement): void {
		const button = bar.createEl('button', {
			cls: 'decaf-settings-button',
			attr: { type: 'button', 'aria-label': 'Decaf hotkeys', title: 'Decaf hotkeys' },
		});
		setIcon(button, 'lucide-keyboard');
		button.addEventListener('click', () => {
			openDecafHotkeys(this.app, this.plugin.manifest.id);
		});
	}

	private renderUsage(bar: HTMLElement, limit: number | null, messages: ParsedChat['messages']): void {
		const button = bar.createEl('button', {
			cls: 'decaf-usage',
			attr: { type: 'button', 'aria-label': 'Usage', 'aria-expanded': this.usageOpen ? 'true' : 'false' },
		});
		this.usageLabel = button;
		this.usageWindow = limit;
		this.rememberUsage(messages);
		button.addEventListener('click', () => {
			this.usageOpen = !this.usageOpen;
			if (this.usageOpen) {
				this.accountPicker = false;
				this.picker = null;
				this.remotePicker = null;
				this.remoteToken += 1;
				this.rootsPicker = false;
				this.closeRootsPanel();
				this.approvalPicker = false;
				this.accountUsage = null;
			}
			void this.render();
		});
		this.paintUsage(this.draft);
	}

	private renderUsagePanel(root: HTMLElement, messages: ParsedChat['messages'], account: Connection | null): void {
		const report = this.usageFor(this.draft, messages);
		const panel = root.createDiv({ cls: 'decaf-picker decaf-usage-panel' });
		panel.createDiv({ cls: 'decaf-picker-title', text: 'Usage' });
		panel.createDiv({ cls: 'decaf-picker-desc', text: 'Estimated from the text. Four characters are about one token. A line marked included is already inside the system prompt.' });
		for (const row of report.rows) {
			const line = panel.createDiv({ cls: row.included ? 'decaf-usage-row is-included' : 'decaf-usage-row' });
			line.createSpan({ text: row.label });
			line.createSpan({ text: row.value, attr: { 'data-usage': row.key, title: row.title } });
		}
		this.renderServerUsage(panel);
		this.renderAccountUsage(panel, account);
		const actions = panel.createDiv({ cls: 'decaf-picker-actions' });
		const close = actions.createEl('button', { text: 'Close', attr: { type: 'button' } });
		close.addEventListener('click', () => {
			this.usageOpen = false;
			this.accountUsage = null;
			void this.render();
		});
	}

	private renderAccountUsage(panel: HTMLElement, account: Connection | null): void {
		if (!account) return;
		const gab = isGabConnection(account);
		if (account.provider !== 'xai' && !gab) return;
		panel.createDiv({ cls: 'decaf-picker-title', text: 'Account' });
		if (gab && !account.apiKey.trim()) {
			panel.createDiv({ cls: 'decaf-picker-desc', text: GAB_USAGE_KEY });
			return;
		}
		if (!gab && !account.oauth?.accessToken) {
			panel.createDiv({ cls: 'decaf-picker-desc', text: XAI_USAGE_SIGN_IN });
			return;
		}
		const state = this.accountUsage?.connectionId === account.id ? this.accountUsage : null;
		if (!state) {
			void this.loadAccountUsage(account);
			panel.createDiv({ cls: 'decaf-picker-desc', text: 'Checking usage…' });
			return;
		}
		if (state.loading) panel.createDiv({ cls: 'decaf-picker-desc', text: 'Checking usage…' });
		if (state.error) panel.createDiv({ cls: 'decaf-picker-desc', text: state.error });
		for (const line of state.lines) panel.createDiv({ cls: 'decaf-usage-row', text: line });
		if (!state.loading) {
			const again = panel.createEl('button', { text: 'Check usage', attr: { type: 'button' } });
			again.addEventListener('click', () => {
				this.accountUsage = null;
				void this.render();
			});
		}
	}

	private async loadAccountUsage(account: Connection): Promise<void> {
		const token = this.accountUsageToken + 1;
		this.accountUsageToken = token;
		this.accountUsage = { connectionId: account.id, loading: true, lines: [], error: '' };
		try {
			const format = (when: number) => formatStamp('MMMM D, YYYY, h:mm A', when);
			const lines = isGabConnection(account)
				? gabCreditLines(await readGabCredits(account), format)
				: accountUsageLines(await readAccountUsage(account, () => this.plugin.saveSettings()), format);
			if (this.accountUsageToken !== token) return;
			this.accountUsage = {
				connectionId: account.id,
				loading: false,
				lines,
				error: '',
			};
		} catch (error) {
			if (this.accountUsageToken !== token) return;
			const message = error instanceof Error && error.message ? error.message : 'Could not read usage.';
			this.accountUsage = { connectionId: account.id, loading: false, lines: [], error: message };
		}
		if (this.usageOpen) void this.render();
	}

	private renderServerUsage(panel: HTMLElement): void {
		const view = serverUsageView(this.usageRuns);
		panel.createDiv({ cls: 'decaf-picker-title', text: 'Counted by the server' });
		if (!view) {
			panel.createDiv({ cls: 'decaf-picker-desc', text: 'No reply in this chat has a count from the server yet.' });
			return;
		}
		panel.createDiv({ cls: 'decaf-picker-desc', text: serverUsageNote(view) });
		this.usageCountRow(panel, 'Prompt', view.latest.prompt, promptTitle(view.latest.calls));
		if (view.latest.cached !== null) this.usageCountRow(panel, 'Cached', view.latest.cached, 'Already inside the prompt count.');
		this.usageCountRow(panel, 'Completion', view.latest.completion, 'Tokens written in this reply.');
		if (view.latest.reasoning !== null) this.usageCountRow(panel, 'Reasoning', view.latest.reasoning, 'Already inside the completion count.');
		if (view.replies > 1) this.usageCountRow(panel, 'Written', view.completion, 'Tokens written in every reply that has a count.');
	}

	private usageCountRow(panel: HTMLElement, label: string, tokens: number, title: string): void {
		const line = panel.createDiv({ cls: title ? 'decaf-usage-row is-included' : 'decaf-usage-row' });
		line.createSpan({ text: label });
		line.createSpan({ text: contextDetail(tokens), attr: { title } });
	}

	private paintUsage(draft: string): void {
		const label = this.usageLabel;
		if (!label) return;
		const report = this.usageFor(draft, null);
		const used = report.used;
		const limit = report.limit;
		label.setText(contextBudget(used, limit));
		label.setAttr('title', contextBudgetTitle(used, limit));
		label.toggleClass('is-tight', limit !== null && used * 5 >= limit * 4 && used < limit);
		label.toggleClass('is-full', limit !== null && used >= limit);
		const panel = this.contentEl.querySelector('.decaf-usage-panel');
		if (!panel) return;
		for (const row of report.rows) {
			const node = panel.querySelector(`[data-usage="${row.key}"]`);
			if (node) node.textContent = row.value;
		}
	}

	private keepSystem(pieces: SystemPieces | null): void {
		this.systemPieces = pieces ?? {
			text: DECAF_SYSTEM_PROMPT,
			intro: DECAF_SYSTEM_PROMPT,
			instructions: '',
			tools: '',
			skills: '',
			tabs: '',
		};
		this.systemText = this.systemPieces.text;
	}

	private rememberUsage(messages: ParsedChat['messages']): void {
		this.usageMessages = messages.map((message) => ({
			role: message.role,
			content: spokenForModel(message.role, message.content),
		}));
		this.usageRuns = messages.map((message) => message.run?.usage ?? null);
	}

	private noteUsage(spent: ChatUsage | null): void {
		if (!this.replyRun || !spent) return;
		this.replyRun = { ...this.replyRun, usage: spent };
	}

	private usageFor(draft: string, messages: ParsedChat['messages'] | null): ReturnType<typeof usageReport> {
		if (messages) this.rememberUsage(messages);
		const tools = activeTools(excalidrawEnabled(this.app), templaterEnabled(this.app));
		const viewed = serverUsageView(this.usageRuns);
		return usageReport({
			pieces: this.systemPieces,
			messages: this.usageMessages,
			draft,
			toolPayload: JSON.stringify(tools),
			toolReminder: toolReminder(tools),
			limit: this.usageWindow,
			server: viewed?.latest ?? null,
			serverTurns: viewed?.replies ?? 0,
		});
	}

	private async setChoice(choice: ModelChoice): Promise<void> {
		const file = this.file;
		if (!file || this.busy) return;
		const markdown = await this.app.vault.cachedRead(file);
		const settings = this.chatSettings(markdown);
		const project = this.filedProject();
		if (project && !settings.noteModel) {
			const projectFile = this.app.vault.getAbstractFileByPath(project.path);
			if (projectFile instanceof TFile) {
				const current = await skillNoteText(this.app, projectFile);
				await saveSkillDocument(this.app, projectFile, setChatChoice(current, choice));
			}
			return;
		}
		await this.app.vault.process(file, (data) => setChatChoice(data, choice));
	}

	private async setAccount(accountId: string): Promise<void> {
		const file = this.file;
		if (!file || this.busy || !accountId) return;
		this.accountPicker = false;
		this.picker = null;
		this.remotePicker = null;
		this.remoteToken += 1;
		const current = await this.app.vault.cachedRead(file);
		const settings = this.chatSettings(current);
		if (settings.accountId === accountId) return;
		const project = this.filedProject();
		if (project && !settings.noteAccount) {
			const projectFile = this.app.vault.getAbstractFileByPath(project.path);
			if (projectFile instanceof TFile) {
				const markdown = await skillNoteText(this.app, projectFile);
				await saveSkillDocument(this.app, projectFile, setChatAccount(markdown, accountId));
			}
			return;
		}
		await this.app.vault.process(file, (data) => setChatAccount(data, accountId));
	}

	private async renderVaultMarkdown(parent: HTMLElement, markdown: string, sourcePath: string, component: Component): Promise<void> {
		const reading = parent.createDiv({ cls: 'markdown-reading-view decaf-md' });
		const preview = reading.createDiv({ cls: 'markdown-preview-view markdown-rendered' });
		const sizer = preview.createDiv({ cls: 'markdown-preview-sizer markdown-preview-section' });
		try {
			await MarkdownRenderer.render(this.app, markdown, sizer, sourcePath, component);
			this.bindReadingClicks(preview, sourcePath);
		} catch {
			sizer.empty();
			sizer.createEl('pre', { text: markdown });
		}
	}

	// MarkdownRenderer draws the links. A reading view is what opens them.
	private bindReadingClicks(root: HTMLElement, sourcePath: string): void {
		const activate = (event: MouseEvent) => {
			if (event.button !== 0 && event.button !== 1) return;
			const link = linkInPreview(event.target, root);
			if (!link) return;
			event.preventDefault();
			if (link.kind === 'external') {
				if (openableExternal(link.href)) window.open(link.href);
				return;
			}
			void this.app.workspace.openLinkText(link.href, sourcePath, Keymap.isModEvent(event));
		};
		root.addEventListener('click', activate);
		root.addEventListener('auxclick', activate);
		root.addEventListener('mouseover', (event) => {
			const link = linkInPreview(event.target, root);
			if (!link || link.kind !== 'internal') return;
			this.app.workspace.trigger('hover-link', {
				event,
				source: 'preview',
				hoverParent: this,
				targetEl: link.el,
				linktext: link.href,
				sourcePath,
			});
		});
		root.addEventListener('contextmenu', (event) => {
			const link = linkInPreview(event.target, root);
			if (!link || link.kind !== 'internal') return;
			event.preventDefault();
			const menu = new Menu();
			menu.setParentElement(link.el);
			this.app.workspace.handleLinkContextMenu(menu, link.href, sourcePath);
			menu.showAtMouseEvent(event);
		});
	}

	private async attachFiles(files: File[]): Promise<void> {
		const chat = this.file;
		if (!chat || this.busy || this.attaching || files.length === 0) return;
		this.attaching = true;
		try {
			const pieces: string[] = [];
			for (const file of files) {
				const path = await this.app.fileManager.getAvailablePathForAttachment(attachmentName(file), chat.path);
				const created = await this.app.vault.createBinary(path, await file.arrayBuffer());
				let link = this.app.fileManager.generateMarkdownLink(created, chat.path);
				if (file.type.startsWith('image/') && !link.startsWith('!')) link = `!${link}`;
				pieces.push(link);
			}
			const selection = this.composer?.selection();
			const start = selection?.start ?? this.input?.selectionStart ?? this.draft.length;
			const end = selection?.end ?? this.input?.selectionEnd ?? start;
			const next = insertDraft(this.draft, start, end, pieces.join('\n\n'));
			this.draft = next.value;
			this.pendingCaret = { start: next.caret, end: next.caret };
		} catch (error) {
			this.error = error instanceof Error && error.message ? error.message : 'Could not save that attachment.';
		} finally {
			this.attaching = false;
			await this.render();
		}
	}

	focusComposer(): void {
		this.didFocus = true;
		this.focusField(this.draft.length, this.draft.length);
	}

	private async openAsNote(): Promise<void> {
		const file = this.file;
		if (!file) return;
		await this.leaf.setViewState({
			type: 'markdown',
			state: { file: file.path },
			active: true,
		});
	}

	private async isChatNote(file: TFile): Promise<boolean> {
		if (file.extension !== 'md') return false;
		if (isDecafChatFile(this.app, file)) return true;
		if (this.app.metadataCache.getFileCache(file)?.frontmatter) return false;
		return isDecafChatMarkdown(await this.app.vault.cachedRead(file));
	}

	private scheduleOrdinaryOpen(file: TFile): void {
		if (this.handoffPath === file.path) return;
		this.handoffPath = file.path;
		window.setTimeout(() => {
			void this.openOrdinaryFile(file);
		}, 0);
	}

	private async openOrdinaryFile(file: TFile, tries = 0): Promise<void> {
		if (this.leaf.view !== this || this.file?.path !== file.path) {
			this.handoffPath = null;
			return;
		}
		await this.leaf.setViewState({
			type: ordinaryViewType(this.app, file),
			active: true,
			state: { file: file.path },
		}, this.leaf.getEphemeralState());
		if (this.leaf.view === this && tries < 20) {
			window.setTimeout(() => {
				void this.openOrdinaryFile(file, tries + 1);
			}, 0);
			return;
		}
		this.handoffPath = null;
		void this.plugin.syncProjectSide(false);
	}

	private renderInlineTitle(root: HTMLElement, file: TFile): void {
		const shown = vaultConfig(this.app, 'showInlineTitle') !== false;
		root.toggleClass('show-inline-title', shown);
		const title = root.createDiv({ cls: 'inline-title', text: file.basename });
		title.contentEditable = shown ? 'true' : 'false';
		title.spellcheck = vaultConfig(this.app, 'spellcheck') !== false;
		title.tabIndex = -1;
		this.inlineTitleEl = title;
		this.bindTitleEditor(title);
	}

	private bindHeaderTitle(): void {
		const title = this.headerTitleEl();
		if (!title || this.headerTitleBound) return;
		this.headerTitleBound = true;
		title.tabIndex = -1;
		title.contentEditable = 'true';
		this.bindTitleEditor(title);
	}

	private bindTitleEditor(title: HTMLElement): void {
		title.addEventListener('focus', () => {
			this.titleFile = this.file;
			title.spellcheck = vaultConfig(this.app, 'spellcheck') !== false;
		});
		title.addEventListener('blur', () => {
			void this.finishTitleEdit(title);
		});
		title.addEventListener('input', () => {
			this.flattenTitle(title);
		});
		title.addEventListener('paste', (event) => {
			this.pasteTitle(title, event);
		});
		title.addEventListener('keydown', (event) => {
			this.titleKeydown(title, event);
		});
	}

	private startHeaderRename(selectAll: boolean): void {
		const title = this.headerTitleEl();
		if (!title || !this.file) return;
		title.contentEditable = 'true';
		title.setText(this.file.basename);
		title.focus();
		if (!selectAll) return;
		const selection = title.ownerDocument.getSelection();
		if (!selection) return;
		const range = title.ownerDocument.createRange();
		range.selectNodeContents(title);
		selection.removeAllRanges();
		selection.addRange(range);
	}

	private titleKeydown(title: HTMLElement, event: KeyboardEvent): void {
		if (event.isComposing) return;
		if (event.key === 'Escape') {
			event.preventDefault();
			if (this.file) title.setText(this.file.basename);
			this.titleFile = null;
			title.blur();
			return;
		}
		if (event.key === 'Enter') {
			event.preventDefault();
			title.blur();
			return;
		}
		if (event.key === 'Tab') {
			event.preventDefault();
			title.blur();
		}
	}

	private pasteTitle(title: HTMLElement, event: ClipboardEvent): void {
		event.preventDefault();
		const text = event.clipboardData?.getData('text/plain')?.replace(/\s+/g, ' ') ?? '';
		if (!text) return;
		const doc = title.ownerDocument;
		const selection = doc.getSelection();
		if (selection && selection.rangeCount > 0) {
			const range = selection.getRangeAt(0);
			if (title.contains(range.commonAncestorContainer)) {
				range.deleteContents();
				range.insertNode(doc.createTextNode(text));
				range.collapse(false);
				selection.removeAllRanges();
				selection.addRange(range);
				return;
			}
		}
		title.setText(`${title.getText()}${text}`);
	}

	private flattenTitle(title: HTMLElement): void {
		if (title.childNodes.length === 1 && title.firstChild?.nodeType === 3) return;
		const text = title.getText();
		title.setText(text);
	}

	private async finishTitleEdit(title: HTMLElement): Promise<void> {
		if (this.savingTitle) return;
		const file = this.titleFile ?? this.file;
		this.titleFile = null;
		if (!file || file !== this.file) {
			this.flushTitleRender();
			return;
		}
		const name = noteTitleName(title.getText());
		if (name === file.basename) {
			title.setText(file.basename);
			this.syncTitleText(file.basename);
			this.flushTitleRender();
			return;
		}
		this.savingTitle = true;
		try {
			const folder = file.parent && !file.parent.isRoot() ? file.parent.path : '';
			const destination = renamedNotePath(folder, name, file.extension || 'md');
			const taken = destination !== file.path && this.app.vault.getAbstractFileByPath(destination) !== null;
			const problem = noteRenameProblem(name, { windows: Platform.isWin, taken });
			if (problem) {
				new Notice(problem);
				title.setText(file.basename);
				this.syncTitleText(file.basename);
				return;
			}
			await this.app.fileManager.renameFile(file, destination);
			this.syncTitleText(file.basename);
		} catch (error) {
			new Notice(error instanceof Error && error.message ? error.message : 'Could not rename that chat.');
			title.setText(file.basename);
			this.syncTitleText(file.basename);
		} finally {
			this.savingTitle = false;
			this.flushTitleRender();
		}
	}

	private syncTitleText(basename: string): void {
		const header = this.headerTitleEl();
		if (header && header.getText() !== basename) header.setText(basename);
		if (this.inlineTitleEl && this.inlineTitleEl.getText() !== basename) this.inlineTitleEl.setText(basename);
	}

	private flushTitleRender(): void {
		if (!this.renderAfterTitle) return;
		this.renderAfterTitle = false;
		void this.render();
	}

	private titleIsFocused(): boolean {
		const active = this.containerEl.ownerDocument.activeElement;
		if (!active) return false;
		if (this.inlineTitleEl && (active === this.inlineTitleEl || this.inlineTitleEl.contains(active))) return true;
		const header = this.headerTitleEl();
		return !!header && (active === header || header.contains(active));
	}

	private headerTitleEl(): HTMLElement | null {
		const title = this.containerEl.querySelector('.view-header-title');
		return title?.instanceOf(HTMLElement) ? title : null;
	}
}

function vaultConfig(app: DecafChatView['app'], key: string): unknown {
	const vault = app.vault as { getConfig?: (key: string) => unknown };
	return vault.getConfig?.(key);
}

function previewTabLabels(proposals: readonly NoteProposal[]): string[] {
	const seen = new Map<string, number>();
	return proposals.map((proposal) => {
		const base = previewTabLabel(proposal);
		const count = (seen.get(base) ?? 0) + 1;
		seen.set(base, count);
		return count === 1 ? base : `${base} (${count})`;
	});
}

function previewTabLabel(proposal: NoteProposal): string {
	if (proposal.kind === 'edit') return `Edit ${proposal.path}`;
	if (proposal.kind === 'create') return proposal.path.toLowerCase().endsWith('.base') ? `New base ${proposal.path}` : `New note ${proposal.path}`;
	if (proposal.kind === 'append') return `Append ${proposal.path}`;
	if (proposal.kind === 'property') return `Property ${proposal.path}`;
	if (proposal.kind === 'property-rename') return `Rename ${proposal.from}`;
	if (proposal.kind === 'property-replace') return `Replace ${proposal.property}`;
	if (proposal.kind === 'bookmark') return proposal.action === 'remove' ? `Unbookmark ${proposal.path}` : `Bookmark ${proposal.path}`;
	if (proposal.kind === 'plugin') return proposal.title;
	if (proposal.kind === 'tags') return `Tags ${proposal.path}`;
	if (proposal.kind === 'tag-rename') return `Rename #${proposal.from}`;
	if (proposal.kind === 'tag-pages') return 'Tag pages';
	if (proposal.kind === 'heading-rename') return `Heading ${proposal.path}`;
	if (proposal.kind === 'heading-move') return `Move heading ${proposal.path}`;
	if (proposal.kind === 'move') return `Move ${proposal.path}`;
	if (proposal.kind === 'trash') return `Trash ${proposal.path}`;
	if (proposal.kind === 'pdf') return `Save PDF ${proposal.path}`;
	if (proposal.kind === 'image') return `Save image ${proposal.path}`;
	if (proposal.kind === 'excalidraw-create') return `New drawing ${proposal.path}`;
	if (proposal.kind === 'excalidraw-add') return `Add to ${proposal.path}`;
	if (proposal.kind === 'excalidraw-export') return `Export ${proposal.path}`;
	if (proposal.kind === 'templater-create') return `Template ${proposal.template}`;
	if (proposal.kind === 'templater-apply') return `Apply template ${proposal.path}`;
	if (proposal.kind === 'templater-insert') return `Insert template ${proposal.path}`;
	if (proposal.kind === 'templater-commands') return `Run template ${proposal.path}`;
	if (proposal.kind === 'file') return proposal.title;
	if (proposal.kind === 'git') return proposal.title;
	if (proposal.kind === 'git-setup') return `Git setup ${proposal.rootId}`;
	if (proposal.kind === 'service') return proposal.title;
	if (proposal.kind === 'project') return proposal.action === 'adopt' ? `Project ${proposal.path}` : `New project ${proposal.path}`;
	if (proposal.kind === 'chat-project') return proposal.projectPath ? `File ${proposal.path}` : `Unfile ${proposal.path}`;
	return 'Preview';
}

function checkingLabel(prompt: PermissionPrompt): string {
	if (prompt.kind === 'domain') return 'Checking a fetch…';
	if (prompt.kind === 'path') return 'Checking a path…';
	return 'Checking a command…';
}

function joinLive(kept: string, live: string): string {
	const head = kept.trim();
	if (!head) return live;
	if (!live) return head;
	return `${head}\n\n${live}`;
}

function addRunMarks(role: HTMLElement, run: ChatRun | null, connections: readonly Connection[]): void {
	if (!run) return;
	const selected = run.account ? connections.find((connection) => connection.id === run.account) : undefined;
	const accountLabel = run.account ? (selected ? accountDisplayName(selected, connections) : run.account) : '';
	for (const mark of runMarks(run, accountLabel)) {
		role.createSpan({ cls: 'decaf-time', text: mark.text, attr: { title: mark.title } });
	}
}

function accountDisplayName(connection: Connection, all: readonly Connection[]): string {
	const name = connection.name.trim() || 'Untitled account';
	const duplicates = all.filter((item) => item.name.trim() === connection.name.trim());
	return duplicates.length > 1 ? `${name} (${connection.id})` : name;
}

function accountPickerDetail(connection: Connection): string | null {
	const provider = providerById(connection.provider)?.label ?? connection.provider;
	const email = connection.oauth?.email?.trim() ?? '';
	const name = connection.name.trim();
	if (email) return name.toLowerCase() === provider.toLowerCase() ? email : `${email} · ${provider}`;
	if (name.toLowerCase() === provider.toLowerCase()) return null;
	return provider;
}

function accountWarning(connection: Connection, model: string): string | null {
	if (usesServerModels(connection.provider)) {
		if (!connection.baseUrl.trim()) return connection.provider === 'lmstudio' ? 'Set a base URL for LM Studio.' : 'Set a base URL for this server.';
		if (!model.trim()) return connection.provider === 'lmstudio' ? 'Set a model for LM Studio.' : 'Set a model for this server.';
		return null;
	}
	if (!connectionCanSend(connection)) return 'Sign in or add an API key in Decaf settings.';
	return null;
}

function ordinaryViewType(app: DecafChatView['app'], file: TFile): string {
	if (file.extension === 'md') return 'markdown';
	const registry = (app as DecafChatView['app'] & { viewRegistry?: { getTypeByExtension(extension: string): string | null } }).viewRegistry;
	return registry?.getTypeByExtension(file.extension) || 'markdown';
}

function filePathFromState(state: unknown): string | null {
	if (!state || typeof state !== 'object' || !('file' in state)) return null;
	const file = (state as { file?: unknown }).file;
	return typeof file === 'string' ? file : null;
}

function isSendChord(event: KeyboardEvent): boolean {
	if (event.isComposing || event.shiftKey || event.altKey) return false;
	if (!(event.ctrlKey || event.metaKey)) return false;
	return event.key === 'Enter' || event.code === 'Enter' || event.code === 'NumpadEnter';
}

function isReadNowChord(event: KeyboardEvent): boolean {
	if (event.isComposing || !event.shiftKey || event.altKey) return false;
	if (!(event.ctrlKey || event.metaKey)) return false;
	return event.key === 'Enter' || event.code === 'Enter' || event.code === 'NumpadEnter';
}

const COMPOSER_HEIGHT_KEY = 'decaf-composer-height';
const MESSAGE_STRIP = 80;

function readStoredComposerHeight(app: { loadLocalStorage(key: string): unknown }): number | null {
	const stored = app.loadLocalStorage(COMPOSER_HEIGHT_KEY);
	const value = typeof stored === 'number' ? stored : typeof stored === 'string' ? Number(stored) : NaN;
	if (!Number.isFinite(value) || value < 1) return null;
	return Math.round(value);
}

function clampComposerHeight(wanted: number, min: number, max: number): number {
	const floor = Math.max(1, Math.ceil(min));
	const ceiling = Math.max(floor, Math.floor(max));
	return Math.round(Math.min(ceiling, Math.max(floor, wanted)));
}

function composerFloor(composer: HTMLElement, field: HTMLElement): number {
	const minText = Number.parseFloat(getComputedStyle(field).minHeight);
	const textFloor = Number.isFinite(minText) && minText > 0 ? minText : field.offsetHeight;
	const chrome = Math.max(0, composer.offsetHeight - field.offsetHeight);
	return textFloor + chrome;
}

function composerCeiling(composer: HTMLElement): number {
	const root = composer.parentElement;
	if (!root) return composer.offsetHeight;
	const messages = root.querySelector('.decaf-messages');
	const prompts = root.querySelector('.decaf-prompts');
	const rootRect = root.getBoundingClientRect();
	const composerRect = composer.getBoundingClientRect();
	const messagesHeight = messages?.instanceOf(HTMLElement) ? messages.getBoundingClientRect().height : 0;
	let above = composerRect.top - rootRect.top - messagesHeight;
	if (prompts?.instanceOf(HTMLElement)) {
		const cap = Math.round(rootRect.height * 0.4);
		const needed = Math.min(prompts.scrollHeight, cap);
		above += Math.max(0, needed - prompts.getBoundingClientRect().height);
	}
	return rootRect.height - above - MESSAGE_STRIP;
}

function fitInput(input: HTMLTextAreaElement): void {
	const max = Math.max(160, Math.round(window.innerHeight * 0.45));
	// A fixed height reports the box, so the measure uses auto first.
	const measure = 'auto';
	input.setCssProps({ height: measure });
	const next = Math.min(input.scrollHeight, max);
	input.setCssProps({ height: `${next}px` });
}

interface PreviewLink {
	kind: 'internal' | 'external';
	el: HTMLElement;
	href: string;
}

function linkInPreview(target: EventTarget | null, root: HTMLElement): PreviewLink | null {
	if (!(target instanceof Element)) return null;
	if (target.closest('.markdown-preview-view') !== root) return null;
	const internal = target.closest('a.internal-link');
	if (internal?.instanceOf(HTMLElement)) {
		const href = internal.getAttribute('data-href') || internal.getAttribute('href');
		if (!href) return null;
		return { kind: 'internal', el: internal, href };
	}
	const external = target.closest('a.external-link');
	if (external?.instanceOf(HTMLAnchorElement) && external.href) {
		return { kind: 'external', el: external, href: external.href };
	}
	return null;
}

function openableExternal(href: string): boolean {
	try {
		const url = new URL(href);
		return url.protocol === 'http:' || url.protocol === 'https:' || url.protocol === 'mailto:' || url.protocol === 'obsidian:';
	} catch {
		return false;
	}
}

function filesOf(list: FileList | null | undefined): File[] {
	return list ? Array.from(list) : [];
}

function attachmentName(file: File): string {
	const name = file.name.trim();
	if (name) return name;
	const now = new Date();
	const stamp = [now.getFullYear(), now.getMonth() + 1, now.getDate(), now.getHours(), now.getMinutes(), now.getSeconds()]
		.map((part, index) => index === 0 ? String(part) : String(part).padStart(2, '0'))
		.join('');
	return `Pasted image ${stamp}.${extensionFor(file.type)}`;
}

function extensionFor(type: string): string {
	switch (type.toLowerCase()) {
		case 'image/jpeg': return 'jpg';
		case 'image/png': return 'png';
		case 'image/gif': return 'gif';
		case 'image/webp': return 'webp';
		case 'image/svg+xml': return 'svg';
		default: return 'bin';
	}
}

interface RootDraft {
	name: string;
	notePath: string | null;
	noteLabel: string;
	creating: boolean;
	folder: string;
	type: RootType;
	versionControl: RootVersionControl;
	writes: RootWrites;
	touchedKind: boolean;
}

interface RootConfigDraft {
	path: string;
	type: RootType;
	versionControl: RootVersionControl;
	writes: RootWrites;
	folder: string;
}

const ROOT_TYPES = [
	{ value: 'vault', label: 'Vault' },
	{ value: 'code', label: 'Code' },
	{ value: 'folder', label: 'Folder' },
];

const ROOT_VERSIONS = [
	{ value: 'none', label: 'None' },
	{ value: 'git', label: 'Git' },
];

const ROOT_WRITES = [
	{ value: 'allow', label: 'Allow' },
	{ value: 'refuse', label: 'Refuse' },
];

function emptyRootDraft(): RootDraft {
	return { name: '', notePath: null, noteLabel: '', creating: false, folder: '', type: 'folder', versionControl: 'none', writes: 'allow', touchedKind: false };
}

function rootKindLabel(root: ExtraRoot): string {
	const type = root.type === 'vault' ? 'Vault' : root.type === 'code' ? 'Code' : 'Folder';
	const version = root.versionControl === 'git' ? 'Git' : 'None';
	const writes = root.writes === 'refuse' ? 'Refuse' : 'Allow';
	return `${type} · ${version} · ${writes}`;
}

function insertDraft(value: string, start: number, end: number, insertion: string): { value: string; caret: number } {
	const from = Math.max(0, Math.min(start, end, value.length));
	const to = Math.max(from, Math.min(Math.max(start, end), value.length));
	const before = value.slice(0, from);
	const after = value.slice(to);
	const lead = before.length === 0 || before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n';
	const trail = after.length === 0 || after.startsWith('\n') ? '' : '\n\n';
	const next = `${before}${lead}${insertion}${trail}${after}`;
	return { value: next, caret: before.length + lead.length + insertion.length };
}
