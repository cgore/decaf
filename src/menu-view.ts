import { existsSync } from 'fs';
import path from 'path';
import { FileView, ItemView, setIcon, TFile, WorkspaceLeaf, type ViewStateResult } from 'obsidian';
import { isDecafChatFile, isDecafRootFile } from './chat-files';
import { VIEW_TYPE_DECAF } from './chat-view';
import { createEmailNote } from './email-act';
import { emailFileSent, emailFileStatus, isDecafEmailFile } from './email-files';
import { emailListTo, emailStatusLabel, type EmailStatus } from './email-note';
import { pickDirectory } from './desktop';
import { probeRepo } from './git-repo';
import type DecafPlugin from './main';
import { MACHINE_KEY, machineName } from './machine';
import { RECENT_CHAT_LIMIT, emailsListOpen, projectsListOpen, recentChats, recentListOpen, rootsListOpen, skillsListOpen, type RecentChat } from './menu';
import { openProjectConfig } from './note-config-modal';
import { listProjectNotes } from './project-files';
import { configFolderName, pathInConfigDir } from './note-text';
import { openDecafHotkeys, openDecafSettings } from './open-settings';
import { mountRootNoteField, type RootNoteSuggest } from './note-suggest';
import { commitRootChoice } from './root-choose';
import { rootNoteText, saveRootDocument } from './root-files';
import { readRootNote, suggestRootKind, writeRootFields, type RootType, type RootVersionControl, type RootWrites } from './root-note';
import { inspectRootFolder } from './root-path';
import { listRootNotes } from './root-records';
import { createSkillFile, isDecafSkillFile, saveSkillDocument, skillNoteText } from './skill-files';
import { parseSkillMarkdown, writeSkillFields } from './skill-format';
import { bundledSkillMarkdown, skillCatalog, vaultSkillPaths } from './skill-vault';
import type { SkillCatalogEntry } from './skill-catalog';
import { vaultBasePath } from './turn-context';

export const VIEW_TYPE_DECAF_MENU = 'decaf-menu';

export class DecafMenuView extends ItemView {
	private readonly plugin: DecafPlugin;
	private recentOpen = true;
	private projectsOpen = true;
	private emailsOpen = true;
	private rootsOpen = true;
	private skillsOpen = true;
	private refreshTimer: number | null = null;
	private drawn = '';
	private known = new Set<string>();
	private rootPanel: 'add' | null = null;
	private rootConfigPath: string | null = null;
	private rootError = '';
	private rootSaving = false;
	private rootProbeToken = 0;
	private rootFormGeneration = 0;
	private rootDraft: RootDraft = emptyRootDraft();
	private rootNoteSuggest: RootNoteSuggest | null = null;
	private rootConfigDraft: RootConfigDraft | null = null;
	private skillConfig: SkillConfigDraft | null = null;
	private skillError = '';
	private skillSaving = false;
	private skillToken = 0;

	constructor(leaf: WorkspaceLeaf, plugin: DecafPlugin) {
		super(leaf);
		this.plugin = plugin;
	}

	getViewType(): string {
		return VIEW_TYPE_DECAF_MENU;
	}

	getIcon(): string {
		return 'coffee';
	}

	getDisplayText(): string {
		return 'Decaf';
	}

	override getState(): Record<string, unknown> {
		return { ...super.getState(), recentOpen: this.recentOpen, projectsOpen: this.projectsOpen, emailsOpen: this.emailsOpen, rootsOpen: this.rootsOpen, skillsOpen: this.skillsOpen };
	}

	override async setState(state: unknown, result: ViewStateResult): Promise<void> {
		this.recentOpen = recentListOpen(state, this.recentOpen);
		this.projectsOpen = projectsListOpen(state, this.projectsOpen);
		this.emailsOpen = emailsListOpen(state, this.emailsOpen);
		this.rootsOpen = rootsListOpen(state, this.rootsOpen);
		this.skillsOpen = skillsListOpen(state, this.skillsOpen);
		await super.setState(state, result);
		this.render();
	}

	protected override async onOpen(): Promise<void> {
		this.render();
		this.registerEvent(this.app.vault.on('create', (file) => {
			if (file instanceof TFile && file.extension === 'md') this.schedule();
		}));
		this.registerEvent(this.app.vault.on('delete', (file) => {
			if (file instanceof TFile && (file.extension === 'md' || this.known.has(file.path))) this.schedule();
		}));
		this.registerEvent(this.app.vault.on('rename', (file) => {
			if (file instanceof TFile && (file.extension === 'md' || this.known.has(file.path))) this.schedule();
		}));
		this.registerEvent(this.app.vault.on('modify', (file) => {
			if (file instanceof TFile) this.noteChanged(file);
		}));
		this.registerEvent(this.app.metadataCache.on('changed', (file) => {
			this.noteChanged(file);
		}));
		this.registerEvent(this.app.metadataCache.on('resolved', () => {
			this.schedule();
		}));
		this.registerEvent(this.app.workspace.on('active-leaf-change', () => {
			if (this.recentOpen || this.projectsOpen || this.emailsOpen || this.rootsOpen || this.skillsOpen) this.schedule();
		}));
	}

	protected override async onClose(): Promise<void> {
		if (this.refreshTimer !== null) {
			window.clearTimeout(this.refreshTimer);
			this.refreshTimer = null;
		}
		this.closeNoteSuggest();
		await super.onClose();
	}

	private noteChanged(file: TFile): void {
		if (this.known.has(file.path) || isDecafChatFile(this.app, file) || isDecafEmailFile(this.app, file) || isDecafRootFile(this.app, file) || isDecafSkillFile(this.app, file) || file.extension === 'md') this.schedule();
	}

	private schedule(): void {
		if (this.refreshTimer !== null) window.clearTimeout(this.refreshTimer);
		this.refreshTimer = window.setTimeout(() => {
			this.refreshTimer = null;
			this.render();
		}, 200);
	}

	private render(): void {
		const found = collectChats(this.app);
		const projects = listProjectNotes(this.app);
		const emails = collectEmails(this.app);
		const roots = collectRoots(this.app);
		const skills = skillCatalog(this.app, this.plugin.manifest.version);
		const listed = this.recentOpen ? recentChats(found) : [];
		const projectListed = this.projectsOpen ? projects.slice(0, RECENT_CHAT_LIMIT) : [];
		const emailListed = this.emailsOpen ? recentChats(emails) : [];
		const rootListed = this.rootsOpen ? recentChats(roots) : [];
		const skillListed = this.skillsOpen ? skills.slice(0, RECENT_CHAT_LIMIT) : [];
		const open = this.recentOpen ? openChatPaths(this.app) : [];
		const active = this.app.workspace.getActiveFile()?.path ?? '';
		if (this.rootConfigPath && !roots.some((root) => root.path === this.rootConfigPath)) {
			this.rootConfigPath = null;
			this.rootConfigDraft = null;
		}
		if (this.skillConfig && !skills.some((skill) => skillKey(skill) === this.skillConfig?.key)) {
			this.skillConfig = null;
			this.skillError = '';
		}
		const signature = [
			this.recentOpen ? 'open' : 'closed',
			this.projectsOpen ? 'projects-open' : 'projects-closed',
			this.emailsOpen ? 'emails-open' : 'emails-closed',
			this.rootsOpen ? 'roots-open' : 'roots-closed',
			this.skillsOpen ? 'skills-open' : 'skills-closed',
			this.rootPanel ?? '',
			this.rootConfigPath ?? '',
			this.rootError,
			String(this.rootFormGeneration),
			this.skillConfig?.key ?? '',
			this.skillError,
			String(found.length),
			String(projects.length),
			String(emails.length),
			String(roots.length),
			String(skills.length),
			...listed.map((chat) => `${chat.mtime}\t${chat.path}\t${chat.name}`),
			...projectListed.map((project) => `${project.mtime}\t${project.path}\t${project.name}`),
			...emailListed.map((email) => `${email.mtime}\t${email.path}\t${email.name}\t${email.status}\t${email.to}`),
			...rootListed.map((root) => `${root.mtime}\t${root.path}\t${root.name}`),
			...skillListed.map((skill) => `${skillKey(skill)}\t${skill.name}\t${skill.description}\t${skill.replacesBundled ? 'replaces' : ''}`),
			...open,
			active,
		].join('\n');
		this.known = new Set([
			...found.map((item) => item.path),
			...projects.map((item) => item.path),
			...emails.map((item) => item.path),
			...roots.map((item) => item.path),
			...skills.flatMap((skill) => skill.path ? [skill.path] : []),
		]);
		if (signature === this.drawn && this.contentEl.querySelector('.decaf-menu')) return;
		this.closeNoteSuggest();
		this.drawn = signature;
		const list = this.contentEl.querySelector('.decaf-menu-chats');
		const scroll = list?.instanceOf(HTMLElement) ? list.scrollTop : 0;
		this.contentEl.empty();
		const root = this.contentEl.createDiv({ cls: 'decaf-menu' });
		const bar = root.createDiv({ cls: 'decaf-menu-bar' });
		this.action(bar, 'settings', 'Config', 'Decaf settings', () => {
			openDecafSettings(this.app, this.plugin.manifest.id);
		});
		this.action(bar, 'lucide-keyboard', 'Hotkeys', 'Decaf hotkeys', () => {
			openDecafHotkeys(this.app, this.plugin.manifest.id);
		});
		this.action(bar, 'coffee', 'New chat', 'New chat', () => {
			void this.plugin.newChat();
		});
		this.action(bar, 'folder', 'New project', 'New project', () => {
			void this.plugin.newProject();
		});

		this.fold(root, 'Recent chats', found.length, this.recentOpen, () => {
			this.recentOpen = !this.recentOpen;
		});
		if (this.recentOpen) {
			const chats = root.createDiv({ cls: 'decaf-menu-list decaf-menu-chats' });
			if (listed.length === 0) chats.createDiv({ cls: 'decaf-menu-empty', text: 'No chats yet.' });
			const openSet = new Set(open);
			for (const chat of listed) {
				const button = chats.createEl('button', {
					cls: openSet.has(chat.path) ? 'decaf-menu-chat is-open' : 'decaf-menu-chat',
					attr: { type: 'button', title: chat.path },
				});
				button.createSpan({ cls: 'decaf-menu-chat-name', text: chat.name });
				button.addEventListener('click', () => {
					const file = this.app.vault.getAbstractFileByPath(chat.path);
					if (file instanceof TFile) void this.plugin.openChat(file);
				});
			}
			if (found.length > listed.length) {
				chats.createDiv({ cls: 'decaf-menu-more', text: `${listed.length} most recent of ${found.length}` });
			}
			chats.scrollTop = scroll;
		}

		this.fold(root, 'Projects', projects.length, this.projectsOpen, () => {
			this.projectsOpen = !this.projectsOpen;
		});
		if (this.projectsOpen) {
			const notes = root.createDiv({ cls: 'decaf-menu-list decaf-menu-projects' });
			if (projectListed.length === 0) notes.createDiv({ cls: 'decaf-menu-empty', text: 'No projects yet.' });
			for (const item of projectListed) {
				const row = notes.createDiv({ cls: 'decaf-menu-project' });
				const button = row.createEl('button', {
					cls: item.path === active ? 'decaf-menu-chat is-open' : 'decaf-menu-chat',
					attr: { type: 'button', title: item.path },
				});
				button.createSpan({ cls: 'decaf-menu-chat-name', text: item.name });
				button.addEventListener('click', () => {
					const file = this.app.vault.getAbstractFileByPath(item.path);
					if (file instanceof TFile) void this.plugin.openProject(file);
				});
				const configure = row.createEl('button', {
					cls: 'decaf-menu-root-config',
					attr: { type: 'button', 'aria-label': `Configure ${item.name}`, title: 'Configure' },
				});
				configure.createSpan({ text: 'Configure' });
				configure.addEventListener('click', () => {
					const file = this.app.vault.getAbstractFileByPath(item.path);
					if (file instanceof TFile) void openProjectConfig(this.plugin, file);
				});
			}
			if (projects.length > projectListed.length) {
				notes.createDiv({ cls: 'decaf-menu-more', text: `${projectListed.length} most recent of ${projects.length}` });
			}
		}

		const emailsBar = root.createDiv({ cls: 'decaf-menu-emails-bar' });
		this.action(emailsBar, 'mail', 'New email', 'New email', () => {
			void createEmailNote(this.plugin);
		});
		this.fold(root, 'Recent emails', emails.length, this.emailsOpen, () => {
			this.emailsOpen = !this.emailsOpen;
		});
		if (this.emailsOpen) {
			const notes = root.createDiv({ cls: 'decaf-menu-list decaf-menu-emails' });
			if (emailListed.length === 0) notes.createDiv({ cls: 'decaf-menu-empty', text: 'No emails yet.' });
			for (const item of emailListed) {
				const to = item.to || 'No recipient';
				const status = emailStatusLabel(item.status);
				const button = notes.createEl('button', {
					cls: item.path === active ? 'decaf-menu-chat is-open' : 'decaf-menu-chat',
					attr: { type: 'button', title: `${item.path}\nTo ${to}\n${status}` },
				});
				const line = button.createSpan({ cls: 'decaf-menu-email-line' });
				line.createSpan({ cls: 'decaf-menu-chat-name', text: item.name });
				line.createSpan({ cls: 'decaf-menu-email-status', text: status });
				button.createSpan({ cls: 'decaf-menu-email-to', text: to });
				button.addEventListener('click', () => {
					void this.openNote(item.path);
				});
			}
			if (emails.length > emailListed.length) {
				notes.createDiv({ cls: 'decaf-menu-more', text: `${emailListed.length} most recent of ${emails.length}` });
			}
		}

		const rootsBar = root.createDiv({ cls: 'decaf-menu-roots-bar' });
		const addFolder = this.action(rootsBar, 'folder-plus', 'Add folder', 'Add a folder as a root on an existing note or a new one', () => {
			this.toggleAddRoot();
		});
		if (this.rootPanel === 'add') addFolder.classList.add('is-open');
		if (this.rootPanel === 'add') this.renderAddRoot(root);
		else if (this.rootError && !this.rootConfigPath) root.createDiv({ cls: 'decaf-menu-empty', text: this.rootError });

		this.fold(root, 'Roots', roots.length, this.rootsOpen, () => {
			this.rootsOpen = !this.rootsOpen;
		});
		if (this.rootsOpen) {
			const notes = root.createDiv({ cls: 'decaf-menu-list decaf-menu-roots' });
			if (rootListed.length === 0) notes.createDiv({ cls: 'decaf-menu-empty', text: 'No roots yet.' });
			for (const item of rootListed) {
				const row = notes.createDiv({ cls: 'decaf-menu-root' });
				const button = row.createEl('button', {
					cls: item.path === active ? 'decaf-menu-chat is-open' : 'decaf-menu-chat',
					attr: { type: 'button', title: item.path },
				});
				button.createSpan({ cls: 'decaf-menu-chat-name', text: item.name });
				button.addEventListener('click', () => {
					void this.openRootNote(item.path);
				});
				const configuring = item.path === this.rootConfigPath;
				const configure = row.createEl('button', {
					cls: configuring ? 'decaf-menu-root-config is-open' : 'decaf-menu-root-config',
					attr: { type: 'button', 'aria-label': `Configure ${item.name}`, 'aria-expanded': configuring ? 'true' : 'false', title: 'Configure' },
				});
				configure.createSpan({ text: 'Configure' });
				configure.addEventListener('click', () => {
					void this.toggleRootConfig(item.path);
				});
				if (configuring) this.renderRootConfig(notes, item.name);
			}
			if (roots.length > rootListed.length) {
				notes.createDiv({ cls: 'decaf-menu-more', text: `${rootListed.length} most recent of ${roots.length}` });
			}
		}

		const skillsBar = root.createDiv({ cls: 'decaf-menu-skills-bar' });
		this.action(skillsBar, 'plus', 'New skill', 'New skill', () => {
			void this.newSkill();
		});
		if (this.skillError && !this.skillConfig) root.createDiv({ cls: 'decaf-menu-empty', text: this.skillError });

		this.fold(root, 'Skills', skills.length, this.skillsOpen, () => {
			this.skillsOpen = !this.skillsOpen;
		});
		if (this.skillsOpen) {
			const notes = root.createDiv({ cls: 'decaf-menu-list decaf-menu-skills' });
			if (skillListed.length === 0) notes.createDiv({ cls: 'decaf-menu-empty', text: 'No skills yet.' });
			for (const skill of skillListed) {
				const key = skillKey(skill);
				const row = notes.createDiv({ cls: 'decaf-menu-skill' });
				const origin = skill.source === 'bundled' ? `Decaf ${skill.version ?? ''}`.trim() : skill.path ?? 'vault';
				const button = row.createEl('button', {
					cls: skill.path === active ? 'decaf-menu-chat is-open' : 'decaf-menu-chat',
					attr: { type: 'button', title: `${origin}. ${skill.description}` },
				});
				button.createSpan({ cls: 'decaf-menu-chat-name', text: skill.name });
				button.addEventListener('click', () => {
					if (skill.path) void this.openSkillNote(skill.path);
					else this.toggleSkillConfig(skill);
				});
				const configuring = this.skillConfig?.key === key;
				const configure = row.createEl('button', {
					cls: configuring ? 'decaf-menu-root-config is-open' : 'decaf-menu-root-config',
					attr: { type: 'button', 'aria-label': `Configure ${skill.name}`, 'aria-expanded': configuring ? 'true' : 'false', title: 'Configure' },
				});
				configure.createSpan({ text: 'Configure' });
				configure.addEventListener('click', () => {
					this.toggleSkillConfig(skill);
				});
				if (configuring) this.renderSkillConfig(notes, skill);
			}
			if (skills.length > skillListed.length) {
				notes.createDiv({ cls: 'decaf-menu-more', text: `${skillListed.length} of ${skills.length}` });
			}
		}
	}

	private toggleSkillConfig(skill: SkillCatalogEntry): void {
		const key = skillKey(skill);
		this.skillToken += 1;
		if (this.skillConfig?.key === key) {
			this.skillConfig = null;
			this.skillError = '';
			this.render();
			return;
		}
		this.skillError = '';
		if (!skill.path) {
			this.skillsOpen = true;
			this.skillConfig = skillDraft(key, skill);
			this.render();
			return;
		}
		this.skillConfig = null;
		this.skillsOpen = true;
		this.render();
		void this.loadSkillConfig(skill);
	}

	private async loadSkillConfig(skill: SkillCatalogEntry): Promise<void> {
		const path = skill.path;
		if (!path) return;
		const token = ++this.skillToken;
		const file = this.app.vault.getAbstractFileByPath(path);
		if (!(file instanceof TFile)) {
			if (token !== this.skillToken) return;
			this.skillConfig = null;
			this.skillError = 'That skill note is missing.';
			this.render();
			return;
		}
		let text: string;
		try {
			text = await skillNoteText(this.app, file);
		} catch (error) {
			if (token !== this.skillToken || !this.contentEl.isConnected) return;
			this.skillConfig = null;
			this.skillError = error instanceof Error ? error.message : 'That note could not be read as a skill.';
			this.render();
			return;
		}
		const parsed = parseSkillMarkdown(text);
		if (token !== this.skillToken || !this.contentEl.isConnected) return;
		if (!parsed) {
			this.skillConfig = null;
			this.skillError = 'That note could not be read as a skill.';
			this.render();
			return;
		}
		this.skillsOpen = true;
		this.skillError = '';
		this.skillConfig = {
			...skillDraft(skillKey(skill), skill),
			name: parsed.name,
			savedName: parsed.name,
			description: parsed.description,
			whenToUse: parsed.whenToUse,
			onlyWhenNamed: parsed.disableModelInvocation,
		};
		this.render();
	}

	private renderSkillConfig(parent: HTMLElement, skill: SkillCatalogEntry): void {
		const draft = this.skillConfig;
		if (!draft) return;
		const panel = parent.createDiv({ cls: 'decaf-picker decaf-menu-skill-form' });
		panel.createDiv({ cls: 'decaf-picker-title', text: skill.name });
		const origin = skill.source === 'bundled' ? `Decaf ${skill.version ?? ''}`.trim() : skill.path ?? 'vault';
		const replaced = skill.replacesBundled ? ' This note replaces the Decaf skill of the same name.' : '';
		panel.createDiv({ cls: 'decaf-picker-desc', text: `${origin}.${replaced}` });
		if (draft.path) {
			const actions = panel.createDiv({ cls: 'decaf-picker-actions' });
			this.textField(actions, draft.name, 'Name', (value) => {
				draft.name = value;
			});
			this.textField(actions, draft.description, 'Description', (value) => {
				draft.description = value;
			});
			this.textField(actions, draft.whenToUse, 'When to use', (value) => {
				draft.whenToUse = value;
			});
			const check = actions.createEl('label', { cls: 'decaf-menu-check' });
			const box = check.createEl('input', { attr: { type: 'checkbox' } });
			box.checked = draft.onlyWhenNamed;
			check.createSpan({ text: 'Only when the user names it' });
			box.addEventListener('change', () => {
				draft.onlyWhenNamed = box.checked;
			});
			const save = actions.createEl('button', { text: 'Save', cls: 'mod-cta', attr: { type: 'button' } });
			save.addEventListener('click', () => {
				void this.saveSkillConfig();
			});
			const open = actions.createEl('button', { text: 'Open note', attr: { type: 'button' } });
			open.addEventListener('click', () => {
				if (draft.path) void this.openSkillNote(draft.path);
			});
			const cancel = actions.createEl('button', { text: 'Cancel', attr: { type: 'button' } });
			cancel.addEventListener('click', () => {
				this.skillToken += 1;
				this.skillConfig = null;
				this.skillError = '';
				this.render();
			});
		} else {
			panel.createDiv({ cls: 'decaf-picker-desc', text: skill.description });
			if (skill.whenToUse) panel.createDiv({ cls: 'decaf-picker-desc', text: skill.whenToUse });
			if (skill.disableModelInvocation) panel.createDiv({ cls: 'decaf-picker-desc', text: 'Only when the user names it.' });
			const actions = panel.createDiv({ cls: 'decaf-picker-actions' });
			const own = actions.createEl('button', { text: 'Use your own', cls: 'mod-cta', attr: { type: 'button' } });
			own.addEventListener('click', () => {
				void this.copyBundledSkill(skill.name);
			});
			const cancel = actions.createEl('button', { text: 'Cancel', attr: { type: 'button' } });
			cancel.addEventListener('click', () => {
				this.skillToken += 1;
				this.skillConfig = null;
				this.skillError = '';
				this.render();
			});
		}
		if (this.skillError) panel.createDiv({ cls: 'decaf-picker-desc', text: this.skillError });
	}

	private textField(parent: HTMLElement, value: string, placeholder: string, onInput: (value: string) => void): void {
		const field = parent.createEl('input', { attr: { type: 'text', placeholder } });
		field.value = value;
		field.addEventListener('input', () => onInput(field.value));
	}

	private async newSkill(): Promise<void> {
		if (this.skillSaving) return;
		this.skillSaving = true;
		this.skillToken += 1;
		try {
			const file = await createSkillFile(this.app);
			this.skillConfig = null;
			this.skillError = '';
			await this.openSkillNote(file.path);
		} catch (error) {
			this.skillError = error instanceof Error ? error.message : 'That skill could not be created.';
			this.render();
		} finally {
			this.skillSaving = false;
		}
	}

	private async copyBundledSkill(name: string): Promise<void> {
		if (this.skillSaving) return;
		const markdown = bundledSkillMarkdown(name);
		if (!markdown) {
			this.skillError = 'That skill could not be copied.';
			this.render();
			return;
		}
		this.skillSaving = true;
		this.skillToken += 1;
		try {
			const file = await createSkillFile(this.app, new Date(), markdown, name);
			this.skillConfig = null;
			this.skillError = '';
			await this.openSkillNote(file.path);
		} catch (error) {
			this.skillError = error instanceof Error ? error.message : 'That skill could not be copied.';
			this.render();
		} finally {
			this.skillSaving = false;
		}
	}

	private async saveSkillConfig(): Promise<void> {
		const draft = this.skillConfig;
		const path = draft?.path;
		if (!draft || !path || this.skillSaving) return;
		const name = draft.name.trim();
		const description = draft.description.trim();
		const whenToUse = draft.whenToUse.trim();
		if (!name) {
			this.skillError = 'Enter a name.';
			this.render();
			return;
		}
		if ([name, description, whenToUse].some((value) => /[\r\n]/.test(value))) {
			this.skillError = 'Keep each field on one line.';
			this.render();
			return;
		}
		if (name !== draft.savedName && vaultSkillPaths(this.app, name).some((item) => item !== path)) {
			this.skillError = 'Another note already has that name.';
			this.render();
			return;
		}
		const file = this.app.vault.getAbstractFileByPath(path);
		if (!(file instanceof TFile)) {
			this.skillError = 'That skill note is missing.';
			this.render();
			return;
		}
		this.skillSaving = true;
		try {
			const text = await skillNoteText(this.app, file);
			await saveSkillDocument(this.app, file, writeSkillFields(text, {
				name,
				description,
				whenToUse,
				disableModelInvocation: draft.onlyWhenNamed,
			}));
			draft.name = name;
			draft.savedName = name;
			draft.description = description;
			draft.whenToUse = whenToUse;
			this.skillError = '';
		} catch (error) {
			this.skillError = error instanceof Error ? error.message : 'That skill could not be saved.';
		} finally {
			this.skillSaving = false;
		}
		this.render();
	}

	private async openSkillNote(notePath: string): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(notePath);
		if (!(file instanceof TFile)) return;
		await this.app.workspace.getLeaf('tab').openFile(file);
	}

	private toggleAddRoot(): void {
		this.rootProbeToken += 1;
		if (this.rootPanel === 'add') {
			this.rootPanel = null;
			this.rootError = '';
			this.render();
			return;
		}
		this.rootPanel = 'add';
		this.rootConfigPath = null;
		this.rootConfigDraft = null;
		this.rootDraft = emptyRootDraft();
		this.rootError = '';
		this.render();
	}

	private renderAddRoot(root: HTMLElement): void {
		const panel = root.createDiv({ cls: 'decaf-picker decaf-menu-root-form' });
		panel.createDiv({ cls: 'decaf-picker-title', text: 'Add folder' });
		const actions = panel.createDiv({ cls: 'decaf-picker-actions' });
		this.rootNoteSuggest = mountRootNoteField(this.app, actions, this.rootDraft);
		this.folderField(actions, this.rootDraft.folder, 'Folder path', (value) => {
			this.rootDraft.folder = value;
		}, () => {
			void this.suggestRootDraft(this.rootDraft.folder);
		});
		this.kindFields(actions, this.rootDraft, () => {
			this.rootDraft.touchedKind = true;
		});
		const browse = actions.createEl('button', { text: 'Browse', attr: { type: 'button' } });
		browse.addEventListener('click', () => {
			void this.browseRootFolder('add');
		});
		const add = actions.createEl('button', { text: 'Add', cls: 'mod-cta', attr: { type: 'button' } });
		add.addEventListener('click', () => {
			void this.addRootFolder();
		});
		const cancel = actions.createEl('button', { text: 'Cancel', attr: { type: 'button' } });
		cancel.addEventListener('click', () => {
			this.rootProbeToken += 1;
			this.rootPanel = null;
			this.rootError = '';
			this.render();
		});
		if (this.rootError) panel.createDiv({ cls: 'decaf-picker-desc', text: this.rootError });
	}

	private renderRootConfig(parent: HTMLElement, name: string): void {
		const draft = this.rootConfigDraft;
		if (!draft) return;
		const panel = parent.createDiv({ cls: 'decaf-picker decaf-menu-root-form' });
		panel.createDiv({ cls: 'decaf-picker-title', text: name });
		panel.createDiv({ cls: 'decaf-picker-desc', text: draft.path });
		const actions = panel.createDiv({ cls: 'decaf-picker-actions' });
		this.kindFields(actions, draft);
		this.folderField(actions, draft.folder, 'Folder on this computer', (value) => {
			draft.folder = value;
		}, () => undefined);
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
		const cancel = actions.createEl('button', { text: 'Cancel', attr: { type: 'button' } });
		cancel.addEventListener('click', () => {
			this.rootConfigPath = null;
			this.rootConfigDraft = null;
			this.rootError = '';
			this.render();
		});
		if (this.rootError) panel.createDiv({ cls: 'decaf-picker-desc', text: this.rootError });
	}

	private folderField(parent: HTMLElement, value: string, placeholder: string, onInput: (value: string) => void, onBlur: () => void): void {
		const folder = parent.createEl('input', { attr: { type: 'text', placeholder } });
		folder.value = value;
		folder.addEventListener('input', () => onInput(folder.value));
		folder.addEventListener('blur', onBlur);
	}

	private kindFields(parent: HTMLElement, draft: RootKindDraft, onEdit?: () => void): void {
		this.labeledSelect(parent, 'Type', ROOT_TYPES, draft.type, (value) => {
			const next = rootType(value);
			if (!next) return;
			draft.type = next;
			onEdit?.();
		});
		this.labeledSelect(parent, 'Version control', ROOT_VERSIONS, draft.versionControl, (value) => {
			const next = rootVersion(value);
			if (!next) return;
			draft.versionControl = next;
			onEdit?.();
		});
		this.labeledSelect(parent, 'Writes', ROOT_WRITES, draft.writes, (value) => {
			const next = rootWrites(value);
			if (!next) return;
			draft.writes = next;
		});
	}

	private labeledSelect(parent: HTMLElement, label: string, choices: readonly { value: string; label: string }[], current: string, onChange: (value: string) => void): void {
		const field = parent.createDiv({ cls: 'decaf-menu-field' });
		field.createSpan({ text: label });
		const select = field.createEl('select');
		for (const choice of choices) {
			const option = select.createEl('option', { text: choice.label });
			option.value = choice.value;
		}
		select.value = current;
		select.addEventListener('change', () => onChange(select.value));
	}

	private async browseRootFolder(target: 'add' | 'config'): Promise<void> {
		const typed = target === 'config' ? this.rootConfigDraft?.folder ?? '' : this.rootDraft.folder;
		const chosen = await pickDirectory(typed);
		if (!chosen.path) {
			if (chosen.unavailable) {
				this.rootError = 'The folder dialog is not available. Type the folder path.';
				this.render();
			}
			return;
		}
		if (target === 'config' && this.rootConfigDraft) {
			this.rootConfigDraft.folder = chosen.path;
			this.rootFormGeneration += 1;
			this.render();
			return;
		}
		this.rootDraft.folder = chosen.path;
		this.rootFormGeneration += 1;
		this.render();
		await this.suggestRootDraft(chosen.path);
	}

	private async suggestRootDraft(folder: string): Promise<void> {
		const trimmed = folder.trim();
		if (!trimmed || this.rootDraft.touchedKind || this.rootPanel !== 'add') return;
		const token = ++this.rootProbeToken;
		const marker = configFolderName(this.app.vault.configDir);
		const hasVaultConfig = marker !== '' && existsSync(path.join(trimmed, marker));
		const probe = await probeRepo(trimmed);
		if (token !== this.rootProbeToken || this.rootDraft.touchedKind || this.rootPanel !== 'add' || !this.contentEl.isConnected) return;
		const suggestion = suggestRootKind(hasVaultConfig, probe.kind === 'repo');
		if (this.rootDraft.type === suggestion.type && this.rootDraft.versionControl === suggestion.versionControl) return;
		this.rootDraft.folder = trimmed;
		this.rootDraft.type = suggestion.type;
		this.rootDraft.versionControl = suggestion.versionControl;
		this.rootFormGeneration += 1;
		this.render();
	}

	private async addRootFolder(): Promise<void> {
		if (this.rootSaving) return;
		this.rootProbeToken += 1;
		const name = this.rootDraft.name.trim();
		if (!name) {
			this.rootError = 'Enter a note.';
			this.render();
			return;
		}
		this.rootSaving = true;
		try {
			await commitRootChoice(this.app, {
				typed: name,
				selectedPath: this.rootDraft.notePath,
				creating: this.rootDraft.creating,
				type: this.rootDraft.type,
				versionControl: this.rootDraft.versionControl,
				writes: this.rootDraft.writes,
				folder: this.rootDraft.folder,
				machine: this.machineLabel(),
				vaultPath: vaultBasePath(this.app),
				directory: '',
			});
		} catch (error) {
			this.rootError = error instanceof Error ? error.message : 'That root could not be created.';
			this.render();
			return;
		} finally {
			this.rootSaving = false;
		}
		this.rootDraft = emptyRootDraft();
		this.rootPanel = null;
		this.rootError = '';
		this.render();
	}

	private async toggleRootConfig(notePath: string): Promise<void> {
		this.rootProbeToken += 1;
		if (this.rootConfigPath === notePath) {
			this.rootConfigPath = null;
			this.rootConfigDraft = null;
			this.rootError = '';
			this.render();
			return;
		}
		const file = this.app.vault.getAbstractFileByPath(notePath);
		if (!(file instanceof TFile)) {
			this.rootError = 'That root note is missing.';
			this.render();
			return;
		}
		const parsed = readRootNote(await rootNoteText(this.app, file));
		if ('error' in parsed) {
			this.rootError = parsed.error;
			this.render();
			return;
		}
		this.rootPanel = null;
		this.rootsOpen = true;
		this.rootConfigPath = file.path;
		this.rootConfigDraft = {
			path: file.path,
			type: parsed.note.type,
			versionControl: parsed.note.versionControl,
			writes: parsed.note.writes,
			folder: parsed.note.paths[this.machineLabel()] ?? '',
		};
		this.rootError = '';
		this.render();
	}

	private async saveRootConfig(): Promise<void> {
		const draft = this.rootConfigDraft;
		const file = draft ? this.app.vault.getAbstractFileByPath(draft.path) : null;
		if (!draft || !(file instanceof TFile) || this.rootSaving) return;
		const text = await rootNoteText(this.app, file);
		const parsed = readRootNote(text);
		if ('error' in parsed) {
			this.rootError = parsed.error;
			this.render();
			return;
		}
		const paths = { ...parsed.note.paths };
		const machine = this.machineLabel();
		const folder = draft.folder.trim();
		if (!folder) delete paths[machine];
		else {
			const checked = inspectRootFolder(folder, vaultBasePath(this.app));
			if ('error' in checked) {
				this.rootError = checked.error;
				this.render();
				return;
			}
			paths[machine] = checked.path;
		}
		this.rootSaving = true;
		try {
			await saveRootDocument(this.app, file, writeRootFields(text, {
				type: draft.type,
				versionControl: draft.versionControl,
				writes: draft.writes,
				paths,
			}));
		} catch (error) {
			this.rootError = error instanceof Error ? error.message : 'That root could not be saved.';
			this.render();
			return;
		} finally {
			this.rootSaving = false;
		}
		this.rootError = '';
		this.rootFormGeneration += 1;
		this.render();
	}

	private async openRootNote(notePath: string): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(notePath);
		if (!(file instanceof TFile)) return;
		await this.plugin.openRoot(file);
	}

	private async openNote(notePath: string): Promise<void> {
		const file = this.app.vault.getAbstractFileByPath(notePath);
		if (!(file instanceof TFile)) return;
		await this.app.workspace.getLeaf('tab').openFile(file);
	}

	private closeNoteSuggest(): void {
		this.rootNoteSuggest?.close();
		this.rootNoteSuggest = null;
	}

	private machineLabel(): string {
		return machineName(this.app.loadLocalStorage(MACHINE_KEY));
	}

	private fold(root: HTMLElement, label: string, count: number, open: boolean, toggle: () => void): void {
		const fold = root.createEl('button', {
			cls: 'decaf-menu-fold',
			attr: { type: 'button', 'aria-expanded': open ? 'true' : 'false' },
		});
		const chevron = fold.createSpan({ cls: 'decaf-menu-fold-icon', attr: { 'aria-hidden': 'true' } });
		setIcon(chevron, open ? 'chevron-down' : 'chevron-right');
		fold.createSpan({ text: label });
		if (count > 0) fold.createSpan({ cls: 'decaf-menu-count', text: String(count) });
		fold.addEventListener('click', () => {
			toggle();
			this.render();
			void this.app.workspace.requestSaveLayout();
		});
	}

	private action(bar: HTMLElement, icon: string, label: string, tooltip: string, onClick: () => void): HTMLButtonElement {
		const button = bar.createEl('button', {
			cls: 'decaf-menu-action',
			attr: { type: 'button', 'aria-label': tooltip, title: tooltip },
		});
		const glyph = button.createSpan({ cls: 'decaf-menu-action-icon', attr: { 'aria-hidden': 'true' } });
		setIcon(glyph, icon);
		button.createSpan({ cls: 'decaf-menu-action-label', text: label });
		button.addEventListener('click', onClick);
		return button;
	}
}

interface RecentEmail extends RecentChat {
	to: string;
	status: EmailStatus;
}

function collectEmails(app: DecafMenuView['app']): RecentEmail[] {
	const emails: RecentEmail[] = [];
	for (const file of app.vault.getMarkdownFiles()) {
		if (pathInConfigDir(file.path, app.vault.configDir)) continue;
		if (!isDecafEmailFile(app, file)) continue;
		const to = emailListTo(app.metadataCache.getFileCache(file)?.frontmatter?.['decaf-email-to']);
		const status: EmailStatus = emailFileSent(app, file) ? 'sent' : emailFileStatus(app, file);
		emails.push({ path: file.path, name: file.basename, mtime: file.stat.mtime, to, status });
	}
	return emails;
}

function collectChats(app: DecafMenuView['app']): RecentChat[] {
	const chats: RecentChat[] = [];
	for (const file of app.vault.getMarkdownFiles()) {
		if (pathInConfigDir(file.path, app.vault.configDir)) continue;
		if (!isDecafChatFile(app, file)) continue;
		chats.push({ path: file.path, name: file.basename, mtime: file.stat.mtime });
	}
	return chats;
}

function collectRoots(app: DecafMenuView['app']): RecentChat[] {
	return listRootNotes(app).map((root) => ({ path: root.path, name: root.name, mtime: root.mtime }));
}

interface RootKindDraft {
	type: RootType;
	versionControl: RootVersionControl;
	writes: RootWrites;
}

interface RootDraft extends RootKindDraft {
	name: string;
	notePath: string | null;
	noteLabel: string;
	creating: boolean;
	folder: string;
	touchedKind: boolean;
}

interface RootConfigDraft extends RootKindDraft {
	path: string;
	folder: string;
}

interface SkillConfigDraft {
	key: string;
	path: string | null;
	name: string;
	savedName: string;
	description: string;
	whenToUse: string;
	onlyWhenNamed: boolean;
}

function skillKey(skill: SkillCatalogEntry): string {
	return skill.path ?? `bundled:${skill.name}`;
}

function skillDraft(key: string, skill: SkillCatalogEntry): SkillConfigDraft {
	return {
		key,
		path: skill.path,
		name: skill.name,
		savedName: skill.name,
		description: skill.description,
		whenToUse: skill.whenToUse,
		onlyWhenNamed: skill.disableModelInvocation,
	};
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

function rootType(value: string): RootType | null {
	if (value === 'vault' || value === 'code' || value === 'folder') return value;
	return null;
}

function rootVersion(value: string): RootVersionControl | null {
	if (value === 'none' || value === 'git') return value;
	return null;
}

function rootWrites(value: string): RootWrites | null {
	if (value === 'allow' || value === 'refuse') return value;
	return null;
}

function openChatPaths(app: DecafMenuView['app']): string[] {
	const paths: string[] = [];
	for (const leaf of app.workspace.getLeavesOfType(VIEW_TYPE_DECAF)) {
		const view = leaf.view;
		if (!(view instanceof FileView) || !view.file || paths.includes(view.file.path)) continue;
		paths.push(view.file.path);
	}
	paths.sort();
	return paths;
}
