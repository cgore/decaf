import { Component, FileView, MarkdownRenderer, TFile, WorkspaceLeaf, type ViewStateResult } from 'obsidian';
import { appendMessage, frontmatterModel, parseChat, type ParsedChat } from './chat-format';
import { completeChat, DECAF_SYSTEM_PROMPT } from './client';
import type DecafPlugin from './main';

export const VIEW_TYPE_DECAF = 'decaf-chat';

export class DecafChatView extends FileView {
	private readonly plugin: DecafPlugin;
	private draft = '';
	private error: string | null = null;
	private busy = false;
	private inReply = false;
	private stickToBottom = true;
	private input: HTMLTextAreaElement | null = null;
	private messageScroller: HTMLElement | null = null;
	private renderToken = 0;
	private renderTimer: number | null = null;
	private markdownHost: Component | null = null;
	private didFocus = false;

	constructor(leaf: WorkspaceLeaf, plugin: DecafPlugin) {
		super(leaf);
		this.plugin = plugin;
		this.allowNoFile = true;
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
		const path = filePathFromState(state);
		if (path && this.file?.path !== path) {
			const file = this.app.vault.getAbstractFileByPath(path);
			if (file instanceof TFile) this.file = file;
		}
		await this.render();
	}

	override async onLoadFile(file: TFile): Promise<void> {
		await super.onLoadFile(file);
		await this.render();
	}

	override async onRename(file: TFile): Promise<void> {
		await super.onRename(file);
		await this.render();
	}

	protected override async onOpen(): Promise<void> {
		this.addAction('file-text', 'Open as note', () => {
			void this.openAsNote();
		});
		this.registerEvent(this.app.vault.on('modify', (file) => {
			if (file.path === this.file?.path) this.scheduleRender();
		}));
		this.registerEvent(this.app.vault.on('delete', (file) => {
			if (file.path === this.file?.path) {
				this.file = null;
				void this.render();
			}
		}));
		await this.render();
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
		if (this.renderTimer !== null) window.clearTimeout(this.renderTimer);
		this.renderTimer = window.setTimeout(() => {
			this.renderTimer = null;
			void this.render();
		}, 40);
	}

	private async render(): Promise<void> {
		if (!this.contentEl) return;
		const token = ++this.renderToken;
		const file = this.file;
		let parsed: ParsedChat | null = null;
		if (file) {
			const source = await this.app.vault.cachedRead(file);
			if (token !== this.renderToken) return;
			parsed = parseChat(source);
		}
		if (token !== this.renderToken) return;

		const draft = this.draft;
		const typing = this.input !== null && this.input.isActiveElement();
		const selection = this.input?.selectionStart ?? draft.length;
		const previous = this.messageScroller;
		const nearBottom = !previous || previous.scrollHeight - previous.scrollTop - previous.clientHeight < 80;
		const stick = this.stickToBottom || nearBottom;
		const markdown = this.replaceMarkdownHost();

		this.contentEl.empty();
		const root = this.contentEl.createDiv({ cls: 'decaf-chat' });
		if (!file || !parsed) {
			root.createDiv({ cls: 'decaf-empty', text: 'This chat note is missing.' });
			this.input = null;
			this.messageScroller = null;
			return;
		}

		const messages = root.createDiv({ cls: 'decaf-messages' });
		this.messageScroller = messages;
		messages.addEventListener('scroll', () => {
			const distance = messages.scrollHeight - messages.scrollTop - messages.clientHeight;
			this.stickToBottom = distance < 80;
		});

		if (parsed.preamble) {
			const preamble = messages.createDiv({ cls: 'decaf-preamble markdown-rendered' });
			await MarkdownRenderer.render(this.app, parsed.preamble, preamble, file.path, markdown);
		}
		if (parsed.messages.length === 0 && !parsed.preamble) {
			messages.createDiv({ cls: 'decaf-empty', text: 'This chat is empty. Write a message below.' });
		}
		for (const message of parsed.messages) {
			if (token !== this.renderToken) return;
			const block = messages.createDiv({ cls: `decaf-message is-${message.role}` });
			block.createDiv({ cls: 'decaf-role', text: message.role === 'user' ? 'You' : 'Decaf' });
			const body = block.createDiv({ cls: 'decaf-body markdown-rendered' });
			await MarkdownRenderer.render(this.app, message.content, body, file.path, markdown);
		}
		if (token !== this.renderToken) return;

		if (this.busy) messages.createDiv({ cls: 'decaf-status', text: 'Decaf is writing…' });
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

		const composer = root.createDiv({ cls: 'decaf-composer' });
		const input = composer.createEl('textarea', {
			attr: { rows: '2' },
			placeholder: 'Write a message',
		});
		input.value = draft;
		input.disabled = this.busy;
		const send = composer.createEl('button', { text: 'Send', cls: 'mod-cta' });
		const syncSend = () => {
			send.disabled = this.busy || input.value.trim().length === 0;
		};
		input.addEventListener('input', () => {
			this.draft = input.value;
			fitInput(input);
			syncSend();
		});
		input.addEventListener('keydown', (event) => {
			if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
				event.preventDefault();
				void this.send();
			}
		});
		send.addEventListener('click', () => {
			void this.send();
		});
		syncSend();
		fitInput(input);
		this.input = input;

		const leafIsActive = this.app.workspace.activeLeaf === this.leaf;
		if (typing && !this.busy && leafIsActive) {
			input.focus();
			const caret = Math.min(selection, input.value.length);
			input.selectionStart = caret;
			input.selectionEnd = caret;
		} else if (!this.didFocus && !this.busy && leafIsActive) {
			this.didFocus = true;
			input.focus();
		}

		if (stick) messages.scrollTop = messages.scrollHeight;
	}

	private async send(): Promise<void> {
		const text = this.draft.trim();
		if (!text || this.busy || this.inReply) return;
		const file = this.file;
		if (!file) {
			this.error = 'This chat note is missing.';
			await this.render();
			return;
		}
		this.busy = true;
		this.error = null;
		this.draft = '';
		this.stickToBottom = true;
		try {
			await this.app.vault.process(file, (data) => appendMessage(data, 'user', text));
		} catch (error) {
			this.busy = false;
			this.draft = text;
			this.error = error instanceof Error && error.message ? error.message : 'Could not save the message.';
			await this.render();
			return;
		}
		await this.requestReply();
	}

	private async requestReply(): Promise<void> {
		if (this.inReply) return;
		const file = this.file;
		if (!file) {
			this.busy = false;
			this.error = 'This chat note is missing.';
			await this.render();
			return;
		}
		this.inReply = true;
		this.busy = true;
		this.error = null;
		this.stickToBottom = true;
		try {
			await this.render();
			const markdown = await this.app.vault.read(file);
			const parsed = parseChat(markdown);
			if (parsed.messages.length === 0) throw new Error('There is no message to send.');
			const reply = await completeChat({
				baseUrl: this.plugin.settings.baseUrl,
				apiKey: this.plugin.settings.apiKey,
				model: frontmatterModel(markdown) ?? this.plugin.settings.model,
				messages: [
					{ role: 'system', content: DECAF_SYSTEM_PROMPT },
					...parsed.messages.map((message) => ({ role: message.role, content: message.content })),
				],
			});
			await this.app.vault.process(file, (data) => appendMessage(data, 'assistant', reply));
		} catch (error) {
			this.error = error instanceof Error && error.message ? error.message : 'The request to the model failed.';
		} finally {
			this.busy = false;
			this.inReply = false;
			await this.render();
		}
	}

	focusComposer(): void {
		this.didFocus = true;
		this.input?.focus();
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
}

function filePathFromState(state: unknown): string | null {
	if (!state || typeof state !== 'object' || !('file' in state)) return null;
	const file = (state as { file?: unknown }).file;
	return typeof file === 'string' ? file : null;
}

function fitInput(input: HTMLTextAreaElement): void {
	input.style.height = 'auto';
	input.style.height = `${Math.min(input.scrollHeight, 240)}px`;
}
