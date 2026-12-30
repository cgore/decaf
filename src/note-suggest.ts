// Suggests vault notes while a root name is typed. The last row creates a note.

import { AbstractInputSuggest, prepareFuzzySearch, renderMatches, type App } from 'obsidian';
import { existingNoteChoices, noteChoices, type ExistingNoteChoice, type NoteChoice, type VaultNote } from './note-choice';
import { vaultNotes } from './root-choose';

const SUGGEST_LIMIT = 20;

export interface RootNoteDraft {
	name: string;
	notePath: string | null;
	noteLabel: string;
	creating: boolean;
}

export class RootNoteSuggest extends AbstractInputSuggest<NoteChoice> {
	constructor(app: App, input: HTMLInputElement, private readonly onChoice: (choice: NoteChoice) => void) {
		super(app, input);
		this.limit = SUGGEST_LIMIT + 1;
	}

	protected override getSuggestions(query: string): NoteChoice[] {
		const trimmed = query.trim();
		const search = prepareFuzzySearch(trimmed);
		return noteChoices(vaultNotes(this.app), trimmed, (text) => {
			const result = search(text);
			if (!result) return null;
			return { score: result.score, matches: result.matches.map((part) => [part[0], part[1]]) };
		}, SUGGEST_LIMIT);
	}

	public override renderSuggestion(choice: NoteChoice, el: HTMLElement): void {
		el.empty();
		el.classList.add('mod-complex');
		const content = el.createDiv({ cls: 'suggestion-content' });
		if (choice.kind === 'create') {
			content.createDiv({ cls: 'suggestion-title', text: choice.name });
			el.createDiv({ cls: 'suggestion-aux' }).createSpan({ cls: 'suggestion-flair', text: 'New' });
			return;
		}
		const title = content.createDiv({ cls: 'suggestion-title' });
		if (choice.titleMatches) renderMatches(title, choice.name, choice.titleMatches);
		else title.setText(choice.name);
		if (choice.parent) content.createDiv({ cls: 'suggestion-note', text: choice.parent });
	}

	public override selectSuggestion(choice: NoteChoice, evt: MouseEvent | KeyboardEvent): void {
		evt.preventDefault();
		this.onChoice(choice);
		this.setValue(choice.kind === 'create' ? choice.name : choice.label);
		this.close();
	}
}

export function mountRootNoteField(app: App, parent: HTMLElement, draft: RootNoteDraft): RootNoteSuggest {
	const name = parent.createEl('input', {
		cls: 'decaf-note-query',
		attr: { type: 'text', placeholder: 'Note', 'aria-label': 'Existing note or a new note' },
	});
	name.value = draft.name;
	const suggest = new RootNoteSuggest(app, name, (choice) => {
		if (choice.kind === 'create') {
			draft.notePath = null;
			draft.noteLabel = '';
			draft.creating = true;
			draft.name = choice.name;
			return;
		}
		draft.creating = false;
		draft.notePath = choice.path;
		draft.noteLabel = choice.label;
		draft.name = choice.label;
	});
	name.addEventListener('input', () => {
		const value = name.value;
		if (draft.creating && value === draft.name) return;
		draft.name = value;
		draft.creating = false;
		if (draft.notePath && value !== draft.noteLabel) {
			draft.notePath = null;
			draft.noteLabel = '';
		}
	});
	return suggest;
}

export class RootLinkSuggest extends AbstractInputSuggest<ExistingNoteChoice> {
	constructor(
		app: App,
		input: HTMLInputElement,
		private readonly notes: () => VaultNote[],
		private readonly onChoice: (path: string) => void,
	) {
		super(app, input);
		this.limit = SUGGEST_LIMIT;
	}

	protected override getSuggestions(query: string): ExistingNoteChoice[] {
		const trimmed = query.trim();
		const search = prepareFuzzySearch(trimmed);
		return existingNoteChoices(this.notes(), trimmed, (text) => {
			const result = search(text);
			if (!result) return null;
			return { score: result.score, matches: result.matches.map((part) => [part[0], part[1]]) };
		}, SUGGEST_LIMIT);
	}

	public override renderSuggestion(choice: ExistingNoteChoice, el: HTMLElement): void {
		el.empty();
		el.classList.add('mod-complex');
		const content = el.createDiv({ cls: 'suggestion-content' });
		const title = content.createDiv({ cls: 'suggestion-title' });
		if (choice.titleMatches) renderMatches(title, choice.name, choice.titleMatches);
		else title.setText(choice.name);
		if (choice.parent) content.createDiv({ cls: 'suggestion-note', text: choice.parent });
	}

	public override selectSuggestion(choice: ExistingNoteChoice, evt: MouseEvent | KeyboardEvent): void {
		evt.preventDefault();
		this.onChoice(choice.path);
		this.setValue('');
		this.close();
	}
}

export function mountRootLinkField(app: App, parent: HTMLElement, notes: () => VaultNote[], onPick: (path: string) => void, placeholder = 'Add a root'): RootLinkSuggest {
	const name = parent.createEl('input', {
		cls: 'decaf-note-query',
		attr: { type: 'text', placeholder, 'aria-label': placeholder },
	});
	return new RootLinkSuggest(app, name, notes, onPick);
}

export function rootVaultNote(row: { path: string; name: string; id: string }): VaultNote {
	const slash = row.path.replace(/\\/g, '/').lastIndexOf('/');
	return {
		path: row.path,
		name: row.name,
		parent: slash >= 0 ? row.path.slice(0, slash) : '',
		aliases: row.id.trim() ? [row.id.trim()] : [],
	};
}
