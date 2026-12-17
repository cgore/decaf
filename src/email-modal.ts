// Accept, a file name, and a mailbox message id. The preview is the message that will be saved or sent.

import { FuzzySuggestModal, Modal, TFile, type App } from 'obsidian';
import { pathInConfigDir } from './note-text';

export function askEmailAccept(app: App, title: string, preview: string, confirmLabel: string): Promise<boolean> {
	return new Promise((resolve) => {
		new AcceptModal(app, title, preview, confirmLabel, resolve).open();
	});
}

export function askFileName(app: App, initial: string): Promise<string | null> {
	return new Promise((resolve) => {
		new TextModal(app, 'File name on the email', 'The name the recipient sees, including the extension.', initial, resolve).open();
	});
}

export function askMailboxMessage(app: App, title: string, accounts: readonly { id: string; label: string }[]): Promise<{ accountId: string; messageId: string } | null> {
	return new Promise((resolve) => {
		new MessageModal(app, title, accounts, resolve).open();
	});
}

export function pickVaultFile(app: App): Promise<TFile | null> {
	return new Promise((resolve) => {
		new VaultFileModal(app, resolve).open();
	});
}

class AcceptModal extends Modal {
	private choice = false;
	private settled = false;

	constructor(
		app: App,
		private readonly titleText: string,
		private readonly preview: string,
		private readonly confirmLabel: string,
		private readonly done: (yes: boolean) => void,
	) {
		super(app);
	}

	override onOpen(): void {
		this.setTitle(this.titleText);
		this.contentEl.createEl('pre', { cls: 'decaf-email-preview', text: this.preview });
		const row = this.contentEl.createDiv({ cls: 'modal-button-container' });
		row.createEl('button', { text: 'Cancel', attr: { type: 'button' } }).addEventListener('click', () => {
			this.close();
		});
		row.createEl('button', { text: this.confirmLabel, cls: 'mod-cta', attr: { type: 'button' } }).addEventListener('click', () => {
			this.choice = true;
			this.close();
		});
	}

	override onClose(): void {
		if (this.settled) return;
		this.settled = true;
		this.contentEl.empty();
		this.done(this.choice);
	}
}

class TextModal extends Modal {
	private value: string | null = null;
	private settled = false;

	constructor(
		app: App,
		private readonly titleText: string,
		private readonly label: string,
		private readonly initial: string,
		private readonly done: (value: string | null) => void,
	) {
		super(app);
	}

	override onOpen(): void {
		this.setTitle(this.titleText);
		this.contentEl.createEl('p', { text: this.label });
		const input = this.contentEl.createEl('input', { attr: { type: 'text' } });
		input.value = this.initial;
		input.addEventListener('keydown', (event) => {
			if (event.key !== 'Enter') return;
			event.preventDefault();
			this.value = input.value;
			this.close();
		});
		const row = this.contentEl.createDiv({ cls: 'modal-button-container' });
		row.createEl('button', { text: 'Cancel', attr: { type: 'button' } }).addEventListener('click', () => {
			this.close();
		});
		row.createEl('button', { text: 'Use this name', cls: 'mod-cta', attr: { type: 'button' } }).addEventListener('click', () => {
			this.value = input.value;
			this.close();
		});
		input.focus();
		input.select();
	}

	override onClose(): void {
		if (this.settled) return;
		this.settled = true;
		this.contentEl.empty();
		this.done(this.value);
	}
}

class MessageModal extends Modal {
	private value: { accountId: string; messageId: string } | null = null;
	private settled = false;

	constructor(
		app: App,
		private readonly titleText: string,
		private readonly accounts: readonly { id: string; label: string }[],
		private readonly done: (value: { accountId: string; messageId: string } | null) => void,
	) {
		super(app);
	}

	override onOpen(): void {
		this.setTitle(this.titleText);
		let accountId = this.accounts[0]?.id ?? '';
		if (this.accounts.length > 1) {
			const select = this.contentEl.createEl('select');
			for (const account of this.accounts) select.createEl('option', { text: account.label, attr: { value: account.id } });
			select.addEventListener('change', () => {
				accountId = select.value;
			});
		}
		const input = this.contentEl.createEl('input', { attr: { type: 'text', placeholder: 'Message id' } });
		const submit = () => {
			const messageId = input.value.trim();
			if (!messageId || !accountId) return;
			this.value = { accountId, messageId };
			this.close();
		};
		input.addEventListener('keydown', (event) => {
			if (event.key !== 'Enter') return;
			event.preventDefault();
			submit();
		});
		const row = this.contentEl.createDiv({ cls: 'modal-button-container' });
		row.createEl('button', { text: 'Cancel', attr: { type: 'button' } }).addEventListener('click', () => {
			this.close();
		});
		row.createEl('button', { text: 'Continue', cls: 'mod-cta', attr: { type: 'button' } }).addEventListener('click', () => {
			submit();
		});
		input.focus();
	}

	override onClose(): void {
		if (this.settled) return;
		this.settled = true;
		this.contentEl.empty();
		this.done(this.value);
	}
}

class VaultFileModal extends FuzzySuggestModal<TFile> {
	private settled = false;

	constructor(app: App, private readonly done: (file: TFile | null) => void) {
		super(app);
		this.setPlaceholder('File in the vault');
	}

	override getItems(): TFile[] {
		return this.app.vault.getFiles().filter((file) => !pathInConfigDir(file.path, this.app.vault.configDir));
	}

	override getItemText(file: TFile): string {
		return file.path;
	}

	override onChooseItem(file: TFile): void {
		this.finish(file);
	}

	override onClose(): void {
		this.finish(null);
		super.onClose();
	}

	private finish(file: TFile | null): void {
		if (this.settled) return;
		this.settled = true;
		this.done(file);
	}
}
