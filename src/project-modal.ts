import { App, Modal, TFile } from 'obsidian';
import { chosenNote } from './note-choice';
import { mountRootNoteField, type RootNoteDraft, type RootNoteSuggest } from './note-suggest';
import { vaultNotes } from './root-choose';
import { alreadyMarkedReason } from './project-note';

export interface ProjectChoice {
	name: string;
	path: string | null;
}

export function askProjectNote(app: App, title: string): Promise<ProjectChoice | null> {
	return new Promise((resolve) => {
		new ProjectModal(app, title, resolve).open();
	});
}

export function askChatProject(app: App, projects: readonly { path: string; name: string }[], current: string | null): Promise<string | null | undefined> {
	return new Promise((resolve) => {
		new ChatProjectModal(app, projects, current, resolve).open();
	});
}

class ChatProjectModal extends Modal {
	private settled = false;

	constructor(
		app: App,
		private readonly projects: readonly { path: string; name: string }[],
		private readonly current: string | null,
		private readonly done: (path: string | null | undefined) => void,
	) {
		super(app);
	}

	override onOpen(): void {
		this.setTitle('Project');
		const none = this.contentEl.createEl('button', { text: 'No project', cls: this.current ? '' : 'mod-cta', attr: { type: 'button' } });
		none.addEventListener('click', () => this.finish(null));
		for (const project of this.projects) {
			const button = this.contentEl.createEl('button', {
				text: project.name,
				cls: project.path === this.current ? 'mod-cta' : '',
				attr: { type: 'button', title: project.path },
			});
			button.addEventListener('click', () => this.finish(project.path));
		}
		this.contentEl.createEl('button', { text: 'Cancel', attr: { type: 'button' } }).addEventListener('click', () => this.close());
	}

	override onClose(): void {
		this.contentEl.empty();
		if (this.settled) return;
		this.settled = true;
		this.done(undefined);
	}

	private finish(path: string | null): void {
		if (this.settled) return;
		this.settled = true;
		this.done(path);
		this.close();
	}
}

class ProjectModal extends Modal {
	private settled = false;
	private draft: RootNoteDraft = { name: '', notePath: null, noteLabel: '', creating: false };
	private suggest: RootNoteSuggest | null = null;
	private errorEl: HTMLElement | null = null;

	constructor(app: App, private readonly heading: string, private readonly done: (choice: ProjectChoice | null) => void) {
		super(app);
	}

	override onOpen(): void {
		this.setTitle(this.heading);
		const field = this.contentEl.createDiv({ cls: 'decaf-menu-field' });
		field.createSpan({ text: 'Note' });
		this.suggest = mountRootNoteField(this.app, field, this.draft);
		this.errorEl = this.contentEl.createDiv({ cls: 'decaf-project-error' });
		const row = this.contentEl.createDiv({ cls: 'modal-button-container' });
		row.createEl('button', { text: 'Cancel', attr: { type: 'button' } }).addEventListener('click', () => this.close());
		row.createEl('button', { text: 'Save', cls: 'mod-cta', attr: { type: 'button' } }).addEventListener('click', () => {
			void this.save();
		});
	}

	override onClose(): void {
		this.suggest?.close();
		this.suggest = null;
		this.contentEl.empty();
		if (this.settled) return;
		this.settled = true;
		this.done(null);
	}

	private async save(): Promise<void> {
		const chosen = chosenNote(vaultNotes(this.app), this.draft.name, this.draft.notePath);
		if ('error' in chosen) {
			this.errorEl?.setText(chosen.error);
			return;
		}
		if (chosen.kind === 'note') {
			const file = this.app.vault.getAbstractFileByPath(chosen.path);
			if (file instanceof TFile) {
				const markdown = await this.app.vault.read(file);
				const marked = alreadyMarkedReason(markdown);
				if (marked) {
					this.errorEl?.setText(marked);
					return;
				}
			}
			this.finish({ name: chosen.name, path: chosen.path });
			return;
		}
		this.finish({ name: chosen.name, path: null });
	}

	private finish(choice: ProjectChoice): void {
		if (this.settled) return;
		this.settled = true;
		this.done(choice);
		this.close();
	}
}
