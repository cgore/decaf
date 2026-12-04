import { App, Modal } from 'obsidian';

export function askConfirm(app: App, title: string, message: string, confirmLabel: string): Promise<boolean> {
	return new Promise((resolve) => {
		new ConfirmModal(app, title, message, confirmLabel, resolve).open();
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
