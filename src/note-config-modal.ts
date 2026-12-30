import { Modal, TFile } from 'obsidian';
import { pickDirectory } from './desktop';
import { MACHINE_KEY, machineName } from './machine';
import type DecafPlugin from './main';
import { missingThisComputerFolder, projectConfigFromForm, rootConfigProblem, rootNoteOpen, rootPathsFromRows, thisComputerHasFolder, thisComputerRowLabel } from './note-config';
import { mountRootLinkField, rootVaultNote, type RootLinkSuggest } from './note-suggest';
import { isDecafProjectFile, isDecafRootFile } from './chat-files';
import { readProjectConfig, writeProjectConfig } from './project-note';
import { linkedRootFile, mountRootNoteLink, rootLinkTarget, rootNoteText, saveRootDocument } from './root-files';
import { readRootNote, writeRootNote, type RootNote, type RootType, type RootVersionControl, type RootWrites } from './root-note';
import { inspectRootFolder } from './root-path';
import { listRootNotes } from './root-records';
import { saveSkillDocument, skillNoteText } from './skill-files';
import { vaultBasePath } from './turn-context';

const ROOT_TYPES: { value: RootType; label: string }[] = [
	{ value: 'vault', label: 'Vault' },
	{ value: 'code', label: 'Code' },
	{ value: 'folder', label: 'Folder' },
];

const ROOT_VERSIONS: { value: RootVersionControl; label: string }[] = [
	{ value: 'none', label: 'None' },
	{ value: 'git', label: 'Git' },
];

const ROOT_WRITES: { value: RootWrites; label: string }[] = [
	{ value: 'allow', label: 'Allow' },
	{ value: 'refuse', label: 'Refuse' },
];

const EFFORTS = [
	{ value: '', label: 'Inherit' },
	{ value: 'low', label: 'Low' },
	{ value: 'medium', label: 'Medium' },
	{ value: 'high', label: 'High' },
	{ value: 'xhigh', label: 'Extra High' },
];

export async function openProjectConfig(plugin: DecafPlugin, file: TFile): Promise<void> {
	if (!isDecafProjectFile(plugin.app, file)) return;
	new ProjectConfigModal(plugin, file).open();
}

export async function openRootConfig(plugin: DecafPlugin, file: TFile): Promise<void> {
	if (!isDecafRootFile(plugin.app, file)) return;
	new RootConfigModal(plugin, file).open();
}

class ProjectConfigModal extends Modal {
	private roots: string[] = [];
	private account = '';
	private model = '';
	private context = '';
	private effort = '';
	private approval = '';
	private errorEl: HTMLElement | null = null;
	private saving = false;
	private ready = false;
	private rootSuggest: RootLinkSuggest | null = null;

	constructor(private readonly plugin: DecafPlugin, private readonly file: TFile) {
		super(plugin.app);
	}

	override onOpen(): void {
		this.setTitle('Configure project');
		this.contentEl.createDiv({ cls: 'decaf-picker-desc', text: this.file.path });
		void this.load();
	}

	override onClose(): void {
		this.rootSuggest?.close();
		this.rootSuggest = null;
		this.contentEl.empty();
	}

	private async load(): Promise<void> {
		const markdown = await skillNoteText(this.app, this.file);
		if (!this.contentEl.isConnected) return;
		const config = readProjectConfig(markdown);
		this.roots = [...config.roots];
		this.account = config.account ?? '';
		this.model = config.model ?? '';
		this.context = config.context ?? '';
		this.effort = config.effort ?? '';
		this.approval = config.approval ?? '';
		this.ready = true;
		this.draw();
	}

	private draw(): void {
		this.rootSuggest?.close();
		this.rootSuggest = null;
		const keep = this.contentEl.querySelector('.decaf-picker-desc');
		this.contentEl.empty();
		if (keep) this.contentEl.appendChild(keep);
		else this.contentEl.createDiv({ cls: 'decaf-picker-desc', text: this.file.path });
		if (!this.ready) return;
		const form = this.contentEl.createDiv({ cls: 'decaf-note-config' });
		form.createDiv({ cls: 'decaf-project-label', text: 'Roots' });
		const roots = form.createDiv({ cls: 'decaf-note-config-list' });
		if (this.roots.length === 0) roots.createDiv({ cls: 'decaf-menu-empty', text: 'This project uses the vault only.' });
		for (const link of this.roots) {
			const row = roots.createDiv({ cls: 'decaf-note-config-row' });
			const dest = linkedRootFile(this.app, link, this.file.path);
			mountRootNoteLink(this.app, row, link, this.file.path, dest?.basename ?? link);
			row.createEl('button', { text: 'Remove', attr: { type: 'button' } }).addEventListener('click', () => {
				this.roots = this.roots.filter((item) => item !== link);
				this.draw();
			});
		}
		this.rootSuggest = mountRootLinkField(this.app, form, () => {
			return listRootNotes(this.app).filter((row) => rootNoteOpen(row, this.roots)).map(rootVaultNote);
		}, (path) => {
			const file = this.app.vault.getAbstractFileByPath(path);
			if (!(file instanceof TFile)) return;
			const next = rootLinkTarget(file);
			if (!this.roots.includes(next)) this.roots = [...this.roots, next];
			this.draw();
		});

		form.createDiv({ cls: 'decaf-project-label', text: 'Defaults' });
		const account = labeledSelect(form, 'Account', [
			{ value: '', label: 'Inherit' },
			...this.plugin.settings.connections.map((connection) => ({ value: connection.id, label: connection.name })),
		], this.account, (value) => {
			this.account = value;
		});
		account.title = 'Account';
		labeledInput(form, 'Model', this.model, 'Model', (value) => {
			this.model = value;
		});
		labeledInput(form, 'Context', this.context, 'Tokens, such as 256000 or 256k', (value) => {
			this.context = value;
		});
		const efforts = EFFORTS.some((item) => item.value === this.effort) || !this.effort
			? EFFORTS
			: [...EFFORTS, { value: this.effort, label: this.effort }];
		labeledSelect(form, 'Effort', efforts, this.effort, (value) => {
			this.effort = value;
		});
		labeledSelect(form, 'Approval', [
			{ value: '', label: 'Inherit' },
			{ value: 'ask', label: 'Ask' },
			{ value: 'smart', label: 'Smart' },
			{ value: 'always', label: 'Always' },
		], this.approval, (value) => {
			this.approval = value;
		});
		this.errorEl = form.createDiv({ cls: 'decaf-project-error' });
		const buttons = this.contentEl.createDiv({ cls: 'modal-button-container' });
		buttons.createEl('button', { text: 'Cancel', attr: { type: 'button' } }).addEventListener('click', () => this.close());
		buttons.createEl('button', { text: 'Save', cls: 'mod-cta', attr: { type: 'button' } }).addEventListener('click', () => {
			void this.save();
		});
	}

	private async save(): Promise<void> {
		if (this.saving) return;
		const formed = projectConfigFromForm({
			roots: this.roots,
			account: this.account,
			model: this.model,
			context: this.context,
			effort: this.effort,
			approval: this.approval,
		});
		if ('error' in formed) {
			this.errorEl?.setText(formed.error);
			return;
		}
		this.saving = true;
		try {
			const markdown = await skillNoteText(this.app, this.file);
			await saveSkillDocument(this.app, this.file, writeProjectConfig(markdown, formed.config));
			this.plugin.refreshOpenChats();
			await this.plugin.syncProjectSide(false);
			this.close();
		} catch (error) {
			this.errorEl?.setText(error instanceof Error ? error.message : 'That project could not be saved.');
		} finally {
			this.saving = false;
		}
	}
}

class RootConfigModal extends Modal {
	private draft: RootNote | null = null;
	private rows: { machine: string; folder: string }[] = [];
	private errorEl: HTMLElement | null = null;
	private saving = false;
	private thisComputerEdit = false;

	constructor(private readonly plugin: DecafPlugin, private readonly file: TFile) {
		super(plugin.app);
	}

	override onOpen(): void {
		this.setTitle('Configure root');
		this.contentEl.createDiv({ cls: 'decaf-picker-desc', text: this.file.path });
		void this.load();
	}

	override onClose(): void {
		this.contentEl.empty();
	}

	private machine(): string {
		return machineName(this.app.loadLocalStorage(MACHINE_KEY));
	}

	private async load(): Promise<void> {
		const parsed = readRootNote(await rootNoteText(this.app, this.file));
		if (!this.contentEl.isConnected) return;
		if ('error' in parsed) {
			this.contentEl.createDiv({ cls: 'decaf-project-error', text: parsed.error });
			return;
		}
		this.draft = { ...parsed.note, paths: { ...parsed.note.paths } };
		const machine = this.machine();
		const others = Object.keys(parsed.note.paths).filter((name) => name !== machine);
		this.rows = [
			{ machine, folder: parsed.note.paths[machine] ?? '' },
			...others.map((name) => ({ machine: name, folder: parsed.note.paths[name] ?? '' })),
		];
		this.thisComputerEdit = false;
		this.draw();
	}

	private draw(): void {
		const draft = this.draft;
		if (!draft) return;
		const keep = this.contentEl.querySelector('.decaf-picker-desc');
		this.contentEl.empty();
		if (keep) this.contentEl.appendChild(keep);
		else this.contentEl.createDiv({ cls: 'decaf-picker-desc', text: this.file.path });
		const form = this.contentEl.createDiv({ cls: 'decaf-note-config' });
		labeledInput(form, 'Name', draft.name, 'Root name', (value) => {
			draft.name = value;
		});
		labeledSelect(form, 'Type', ROOT_TYPES, draft.type, (value) => {
			if (value === 'vault' || value === 'code' || value === 'folder') draft.type = value;
		});
		labeledSelect(form, 'Version control', ROOT_VERSIONS, draft.versionControl, (value) => {
			if (value === 'none' || value === 'git') draft.versionControl = value;
		});
		labeledSelect(form, 'Writes', ROOT_WRITES, draft.writes, (value) => {
			if (value === 'allow' || value === 'refuse') draft.writes = value;
		});
		form.createDiv({ cls: 'decaf-project-label', text: 'Folders' });
		const paths = form.createDiv({ cls: 'decaf-note-config-list' });
		const machine = this.machine();
		const here = this.rows[0];
		const hereSet = thisComputerHasFolder(this.rows, machine) || this.thisComputerEdit;
		if (here && here.machine === machine && hereSet) {
			this.drawThisComputerFolder(paths, here);
		} else {
			paths.createDiv({ cls: 'decaf-project-error', text: missingThisComputerFolder(machine) });
			paths.createEl('button', { text: 'Add for this computer', attr: { type: 'button' } }).addEventListener('click', () => {
				void this.addThisComputerFolder();
			});
		}
		this.rows.forEach((row, index) => {
			if (index === 0 && row.machine === machine) return;
			const line = paths.createDiv({ cls: 'decaf-note-config-row' });
			const name = line.createEl('input', { attr: { type: 'text', placeholder: 'Computer' } });
			name.value = row.machine;
			name.addEventListener('input', () => {
				row.machine = name.value;
			});
			const folder = line.createEl('input', { attr: { type: 'text', placeholder: 'Folder' } });
			folder.value = row.folder;
			folder.addEventListener('input', () => {
				row.folder = folder.value;
			});
			line.createEl('button', { text: 'Remove', attr: { type: 'button' } }).addEventListener('click', () => {
				this.rows = this.rows.filter((_, at) => at !== index);
				this.draw();
			});
		});
		form.createEl('button', { text: 'Add computer', attr: { type: 'button' } }).addEventListener('click', () => {
			this.rows = [...this.rows, { machine: '', folder: '' }];
			this.draw();
		});
		this.errorEl = form.createDiv({ cls: 'decaf-project-error' });
		const buttons = this.contentEl.createDiv({ cls: 'modal-button-container' });
		buttons.createEl('button', { text: 'Cancel', attr: { type: 'button' } }).addEventListener('click', () => this.close());
		buttons.createEl('button', { text: 'Save', cls: 'mod-cta', attr: { type: 'button' } }).addEventListener('click', () => {
			void this.save();
		});
	}

	private drawThisComputerFolder(paths: HTMLElement, row: { machine: string; folder: string }): void {
		const line = paths.createDiv({ cls: 'decaf-note-config-row' });
		line.createSpan({ cls: 'decaf-root-id', text: thisComputerRowLabel(row.machine) });
		const folder = line.createEl('input', { attr: { type: 'text', placeholder: 'Folder' } });
		folder.value = row.folder;
		folder.addEventListener('input', () => {
			row.folder = folder.value;
		});
		line.createEl('button', { text: 'Browse', attr: { type: 'button' } }).addEventListener('click', () => {
			void this.browse(row);
		});
	}

	private async addThisComputerFolder(): Promise<void> {
		const machine = this.machine();
		let row = this.rows[0];
		if (!row || row.machine !== machine) {
			row = { machine, folder: '' };
			this.rows = [row, ...this.rows];
		}
		await this.browse(row);
	}

	private async browse(row: { machine: string; folder: string }): Promise<void> {
		const chosen = await pickDirectory(row.folder);
		if (!chosen.path) {
			if (chosen.unavailable) {
				this.thisComputerEdit = true;
				this.draw();
				this.errorEl?.setText('The folder dialog is not available. Type the folder path.');
			}
			return;
		}
		row.folder = chosen.path;
		this.thisComputerEdit = false;
		this.draw();
	}

	private async save(): Promise<void> {
		const draft = this.draft;
		if (!draft || this.saving) return;
		const machine = this.machine();
		const packed = rootPathsFromRows(this.rows.filter((row) => row.machine.trim() !== machine || row.folder.trim()));
		if ('error' in packed) {
			this.errorEl?.setText(packed.error);
			return;
		}
		const here = packed.paths[machine];
		if (here) {
			const checked = inspectRootFolder(here, vaultBasePath(this.app));
			if ('error' in checked) {
				this.errorEl?.setText(checked.error);
				return;
			}
			packed.paths[machine] = checked.path;
		}
		const note: RootNote = {
			name: draft.name.trim(),
			type: draft.type,
			versionControl: draft.versionControl,
			writes: draft.writes,
			paths: packed.paths,
		};
		const taken = listRootNotes(this.app).filter((row) => row.path !== this.file.path).map((row) => row.id);
		const problem = rootConfigProblem(note, taken);
		if (problem) {
			this.errorEl?.setText(problem);
			return;
		}
		this.saving = true;
		try {
			const text = await rootNoteText(this.app, this.file);
			const parsed = readRootNote(text);
			if ('error' in parsed) {
				this.errorEl?.setText(parsed.error);
				return;
			}
			await saveRootDocument(this.app, this.file, writeRootNote(text, note));
			this.plugin.refreshOpenChats();
			this.close();
		} catch (error) {
			this.errorEl?.setText(error instanceof Error ? error.message : 'That root could not be saved.');
		} finally {
			this.saving = false;
		}
	}
}

function labeledInput(parent: HTMLElement, label: string, value: string, placeholder: string, onInput: (value: string) => void): HTMLInputElement {
	const field = parent.createDiv({ cls: 'decaf-menu-field' });
	field.createSpan({ text: label });
	const input = field.createEl('input', { attr: { type: 'text', placeholder } });
	input.value = value;
	input.addEventListener('input', () => onInput(input.value));
	return input;
}

function labeledSelect(parent: HTMLElement, label: string, choices: readonly { value: string; label: string }[], current: string, onChange: (value: string) => void): HTMLSelectElement {
	const field = parent.createDiv({ cls: 'decaf-menu-field' });
	field.createSpan({ text: label });
	const select = field.createEl('select');
	for (const choice of choices) {
		const option = select.createEl('option', { text: choice.label });
		option.value = choice.value;
	}
	select.value = current;
	select.addEventListener('change', () => onChange(select.value));
	return select;
}
