import { App, FuzzySuggestModal, Modal, TFile, prepareFuzzySearch, renderMatches, type FuzzyMatch } from 'obsidian';
import { chosenNote } from './note-choice';
import { mountRootNoteField, type RootNoteDraft, type RootNoteSuggest } from './note-suggest';
import { vaultNotes } from './root-choose';
import { alreadyMarkedReason } from './project-note';
import { parentFolder } from './project-tree';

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

interface ChatProjectItem {
	path: string | null;
	name: string;
}

class ChatProjectModal extends FuzzySuggestModal<ChatProjectItem> {
	private settled = false;

	constructor(
		app: App,
		private readonly projects: readonly { path: string; name: string }[],
		private readonly current: string | null,
		private readonly done: (path: string | null | undefined) => void,
	) {
		super(app);
		this.setPlaceholder('Project');
		this.emptyStateText = 'No matching project.';
	}

	override getItems(): ChatProjectItem[] {
		return [{ path: null, name: 'No project' }, ...this.projects.map((project) => ({ path: project.path, name: project.name }))];
	}

	override getItemText(item: ChatProjectItem): string {
		if (!item.path) return item.name;
		return item.path.replace(/\.md$/i, '');
	}

	override renderSuggestion(match: FuzzyMatch<ChatProjectItem>, el: HTMLElement): void {
		const item = match.item;
		el.empty();
		el.classList.add('mod-complex');
		const content = el.createDiv({ cls: 'suggestion-content' });
		const title = content.createDiv({ cls: 'suggestion-title' });
		const query = this.inputEl.value.trim();
		const hit = query ? prepareFuzzySearch(query)(item.name) : null;
		if (hit) renderMatches(title, item.name, hit.matches);
		else title.setText(item.name);
		if (item.path) {
			const parent = parentFolder(item.path);
			if (parent) content.createDiv({ cls: 'suggestion-note', text: parent });
		}
		if (item.path === this.current || (!item.path && !this.current)) {
			el.createDiv({ cls: 'suggestion-aux' }).createSpan({ cls: 'suggestion-flair', text: 'Current' });
		}
	}

	override onChooseItem(item: ChatProjectItem): void {
		this.finish(item.path);
	}

	override onClose(): void {
		super.onClose();
		window.setTimeout(() => this.finish(undefined), 0);
	}

	private finish(path: string | null | undefined): void {
		if (this.settled) return;
		this.settled = true;
		this.done(path);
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
