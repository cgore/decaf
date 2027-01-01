import { App, Modal } from 'obsidian';

export function askConfirm(app: App, title: string, message: string, confirmLabel: string): Promise<boolean> {
	return new Promise((resolve) => {
		new ConfirmModal(app, title, message, confirmLabel, resolve).open();
	});
}

export function askText(app: App, title: string, message: string, initial: string, confirmLabel: string, complete?: (typed: string, current: string) => string | null): Promise<string | null> {
	return new Promise((resolve) => {
		new TextModal(app, title, message, initial, confirmLabel, resolve, complete).open();
	});
}

export function askRemote(app: App, title: string, confirmLabel: string): Promise<{ name: string; url: string } | null> {
	return new Promise((resolve) => {
		new RemoteModal(app, title, confirmLabel, resolve).open();
	});
}

export function askTag(app: App, title: string, confirmLabel: string): Promise<{ name: string; commit: string; message: string } | null> {
	return new Promise((resolve) => {
		new TagModal(app, title, confirmLabel, resolve).open();
	});
}

class ConfirmModal extends Modal {
	private choice = false;
	private settled = false;

	constructor(
		app: App,
		private readonly title: string,
		private readonly message: string,
		private readonly confirmLabel: string,
		private readonly done: (yes: boolean) => void,
	) {
		super(app);
	}

	override onOpen(): void {
		this.setTitle(this.title);
		this.contentEl.createEl('p', { text: this.message });
		const row = this.contentEl.createDiv({ cls: 'modal-button-container' });
		row.createEl('button', { text: 'Cancel', attr: { type: 'button' } }).addEventListener('click', () => {
			this.close();
		});
		row.createEl('button', { text: this.confirmLabel, cls: 'mod-warning', attr: { type: 'button' } }).addEventListener('click', () => {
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
	private value: string;
	private completeAt = '';
	private accepted = false;
	private settled = false;

	constructor(
		app: App,
		private readonly title: string,
		private readonly message: string,
		initial: string,
		private readonly confirmLabel: string,
		private readonly done: (value: string | null) => void,
		private readonly complete?: (typed: string, current: string) => string | null,
	) {
		super(app);
		this.value = initial;
	}

	override onOpen(): void {
		this.setTitle(this.title);
		this.contentEl.createEl('p', { text: this.message });
		const input = this.contentEl.createEl('input', { attr: { type: 'text' } });
		input.value = this.value;
		input.addEventListener('input', () => {
			this.value = input.value;
			this.completeAt = '';
		});
		input.addEventListener('keydown', (event) => {
			if (event.key === 'Tab' && this.complete) {
				event.preventDefault();
				const next = this.complete(input.value, this.completeAt || input.value);
				if (!next) return;
				this.completeAt = next;
				input.value = next;
				this.value = next;
				return;
			}
			if (event.key === 'Enter') {
				this.accepted = true;
				this.close();
			}
		});
		const row = this.contentEl.createDiv({ cls: 'modal-button-container' });
		row.createEl('button', { text: 'Cancel', attr: { type: 'button' } }).addEventListener('click', () => {
			this.close();
		});
		row.createEl('button', { text: this.confirmLabel, attr: { type: 'button' } }).addEventListener('click', () => {
			this.accepted = true;
			this.close();
		});
		input.focus();
		input.select();
	}

	override onClose(): void {
		if (this.settled) return;
		this.settled = true;
		this.contentEl.empty();
		this.done(this.accepted ? this.value : null);
	}
}

class RemoteModal extends Modal {
	private name = '';
	private url = '';
	private accepted = false;
	private settled = false;

	constructor(
		app: App,
		private readonly title: string,
		private readonly confirmLabel: string,
		private readonly done: (value: { name: string; url: string } | null) => void,
	) {
		super(app);
	}

	override onOpen(): void {
		this.setTitle(this.title);
		this.contentEl.createEl('p', { text: 'Name' });
		const name = this.contentEl.createEl('input', { attr: { type: 'text' } });
		name.addEventListener('input', () => {
			this.name = name.value;
		});
		this.contentEl.createEl('p', { text: 'URL' });
		const url = this.contentEl.createEl('input', { attr: { type: 'text' } });
		url.addEventListener('input', () => {
			this.url = url.value;
		});
		const accept = () => {
			this.accepted = true;
			this.close();
		};
		name.addEventListener('keydown', (event) => {
			if (event.key === 'Enter') url.focus();
		});
		url.addEventListener('keydown', (event) => {
			if (event.key === 'Enter') accept();
		});
		const row = this.contentEl.createDiv({ cls: 'modal-button-container' });
		row.createEl('button', { text: 'Cancel', attr: { type: 'button' } }).addEventListener('click', () => {
			this.close();
		});
		row.createEl('button', { text: this.confirmLabel, attr: { type: 'button' } }).addEventListener('click', accept);
		name.focus();
	}

	override onClose(): void {
		if (this.settled) return;
		this.settled = true;
		this.contentEl.empty();
		this.done(this.accepted ? { name: this.name, url: this.url } : null);
	}
}

class TagModal extends Modal {
	private name = '';
	private commit = 'HEAD';
	private message = '';
	private accepted = false;
	private settled = false;

	constructor(
		app: App,
		private readonly title: string,
		private readonly confirmLabel: string,
		private readonly done: (value: { name: string; commit: string; message: string } | null) => void,
	) {
		super(app);
	}

	override onOpen(): void {
		this.setTitle(this.title);
		this.contentEl.createEl('p', { text: 'Name' });
		const name = this.contentEl.createEl('input', { attr: { type: 'text' } });
		name.addEventListener('input', () => {
			this.name = name.value;
		});
		this.contentEl.createEl('p', { text: 'Commit' });
		const commit = this.contentEl.createEl('input', { attr: { type: 'text' } });
		commit.value = this.commit;
		commit.addEventListener('input', () => {
			this.commit = commit.value;
		});
		this.contentEl.createEl('p', { text: 'Message' });
		const message = this.contentEl.createEl('input', { attr: { type: 'text' } });
		message.addEventListener('input', () => {
			this.message = message.value;
		});
		const accept = () => {
			this.accepted = true;
			this.close();
		};
		name.addEventListener('keydown', (event) => {
			if (event.key === 'Enter') commit.focus();
		});
		commit.addEventListener('keydown', (event) => {
			if (event.key === 'Enter') message.focus();
		});
		message.addEventListener('keydown', (event) => {
			if (event.key === 'Enter') accept();
		});
		const row = this.contentEl.createDiv({ cls: 'modal-button-container' });
		row.createEl('button', { text: 'Cancel', attr: { type: 'button' } }).addEventListener('click', () => {
			this.close();
		});
		row.createEl('button', { text: this.confirmLabel, attr: { type: 'button' } }).addEventListener('click', accept);
		name.focus();
	}

	override onClose(): void {
		if (this.settled) return;
		this.settled = true;
		this.contentEl.empty();
		this.done(this.accepted ? { name: this.name, commit: this.commit, message: this.message } : null);
	}
}
