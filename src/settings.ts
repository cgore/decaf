import { App, PluginSettingTab, Setting } from 'obsidian';
import { askConfirm } from './confirm';
import { openExternal } from './desktop';
import { computerName, MACHINE_KEY } from './machine';
import { connectionLabel, connectionStatus, createConnection, nextAccountName, normalizeApproval, PROVIDERS, providerById, usesServerModels, type Connection, type DecafSettings, type ProviderId } from './connections';
import { listLmStudioModels, listModels, loadLmStudioModel, preferLmStudioModelDevice, unloadLmStudioModel } from './client';
import { loadContextForModel } from './lmstudio';
import { contextForListedModel, emptyListedModelFilter, emptyListedModelSort, listedModelById, type ListedModel, type ListedModelFilter, type ListedModelSort } from './model-list';
import { listedModelRowKey, modelOnSeveralMachines } from './lmstudio-link';
import { renderModelPicker } from './model-picker';
import { renderServerModelList } from './server-model-picker';
import { applyStep, normalizeStoredChoice, parseContext, previousStep, summarizeChoice, type ModelChoice, type ModelStep } from './models';
import { displayVerificationUrl, sessionFromTokens, type DeviceAuthorization } from './oauth';
import { exchangeDeviceCode, requestDeviceAuthorization } from './xai-auth';
import { accountUsageLines, XAI_USAGE_SIGN_IN } from './account-usage';
import { formatStamp } from './date-format';
import { gabCreditLines, GAB_USAGE_KEY, isGabConnection } from './gab-credits';
import { readGabCredits } from './gab-usage';
import { readAccountUsage } from './xai-usage';
import type { PermissionEffect, PermissionKind } from './permissions';
import { drawServiceSettings, type ServiceSignInFlow } from './service-settings';
import type DecafPlugin from './main';

export type { DecafSettings };

type SettingsTabId = 'accounts' | 'mail' | 'chat' | 'vault' | 'permissions';

const SETTINGS_TABS: { id: SettingsTabId; label: string }[] = [
	{ id: 'accounts', label: 'Accounts' },
	{ id: 'mail', label: 'Mail' },
	{ id: 'chat', label: 'Chat' },
	{ id: 'vault', label: 'Vault' },
	{ id: 'permissions', label: 'Permissions' },
];

interface SignInFlow {
	generation: number;
	phase: 'requesting' | 'waiting';
	userCode: string;
	verificationUrl: string;
	deviceCode: string;
	intervalSeconds: number;
	deadline: number;
	status: string;
}

export class DecafSettingTab extends PluginSettingTab {
	private focusNewName = false;
	private readonly openAccounts = new Set<string>();
	private readonly openServices = new Set<string>();
	private readonly serviceFlows = new Map<string, ServiceSignInFlow>();
	private readonly serviceMessages = new Map<string, string>();
	private readonly serviceNotice = { text: '' };
	private focusNewService = false;
	private readonly flows = new Map<string, SignInFlow>();
	private readonly generation = new Map<string, number>();
	private readonly signInErrors = new Map<string, string>();
	private modelPicker: { connectionId: string; step: ModelStep; draft: ModelChoice } | null = null;
	private readonly modelLists = new Map<string, { loading: boolean; models: ListedModel[]; error: string; filter: ListedModelFilter; sort: ListedModelSort; busyId: string }>();
	private focusModelSearch: string | null = null;
	private readonly accountUsage = new Map<string, { loading: boolean; lines: string[]; error: string }>();
	private readonly usageChecks = new Map<string, number>();
	private ruleDraft: { kind: PermissionKind; effect: PermissionEffect; pattern: string } = { kind: 'domain', effect: 'deny', pattern: '' };
	private hookDraft = '';
	private activeTab: SettingsTabId = 'accounts';

	constructor(app: App, private readonly plugin: DecafPlugin) {
		super(app, plugin);
	}

	getSettingDefinitions() {
		return [];
	}

	// Obsidian still calls display while the definition list is empty.
	display(): void {
		this.redraw();
	}

	private redraw(): void {
		const { containerEl } = this;
		containerEl.empty();
		containerEl.addClass('decaf-settings');
		this.drawTabs(containerEl);
		const panel = containerEl.createDiv({
			cls: 'decaf-settings-panel',
			attr: { role: 'tabpanel', 'aria-labelledby': `decaf-settings-tab-${this.activeTab}` },
		});

		if (this.activeTab === 'accounts') this.drawAccounts(panel);
		else if (this.activeTab === 'mail') this.drawMail(panel);
		else if (this.activeTab === 'chat') this.drawChat(panel);
		else if (this.activeTab === 'vault') this.drawVault(panel);
		else this.drawPermissions(panel);

		if (this.focusNewName) {
			this.focusNewName = false;
			const names = containerEl.querySelectorAll('input.decaf-connection-name');
			const last = names.item(names.length - 1);
			if (last?.instanceOf(HTMLInputElement)) {
				last.focus();
				last.select();
			}
		}
		if (this.focusNewService) {
			this.focusNewService = false;
			const names = containerEl.querySelectorAll('input.decaf-service-name');
			const last = names.item(names.length - 1);
			if (last?.instanceOf(HTMLInputElement)) {
				last.focus();
				last.select();
			}
		}
	}

	private drawTabs(containerEl: HTMLElement): void {
		const tabs = containerEl.createDiv({
			cls: 'decaf-settings-tabs',
			attr: { role: 'tablist', 'aria-label': 'Decaf settings' },
		});
		for (const tab of SETTINGS_TABS) {
			const selected = tab.id === this.activeTab;
			const button = tabs.createEl('button', {
				cls: selected ? 'decaf-settings-tab is-active' : 'decaf-settings-tab',
				text: tab.label,
				attr: {
					type: 'button',
					role: 'tab',
					id: `decaf-settings-tab-${tab.id}`,
					'aria-selected': selected ? 'true' : 'false',
				},
			});
			button.addEventListener('click', () => {
				if (this.activeTab === tab.id) return;
				this.activeTab = tab.id;
				this.redraw();
				const next = this.containerEl.querySelector(`#decaf-settings-tab-${tab.id}`);
				if (next?.instanceOf(HTMLButtonElement)) next.focus();
			});
		}
	}

	private drawAccounts(containerEl: HTMLElement): void {
		const accounts = containerEl.createDiv({ cls: 'decaf-settings-section' });
		new Setting(accounts)
			.setName('Accounts')
			.setHeading()
			.addButton((button) => {
				button.setButtonText('Add xAI account').setCta().onClick(() => {
					void this.addAccount('xai');
				});
			})
			.addButton((button) => {
				button.setButtonText('Add LM Studio account').onClick(() => {
					void this.addAccount('lmstudio');
				});
			})
			.addButton((button) => {
				button.setButtonText('Add OpenAI-compatible account').onClick(() => {
					void this.addAccount('compatible');
				});
			});
		accounts.createEl('p', { cls: 'decaf-settings-note', text: 'A chat uses one account. The chat window can switch.' });

		if (this.plugin.settings.connections.length === 0) {
			accounts.createEl('p', { cls: 'decaf-settings-empty', text: 'No accounts yet. Add one for each login, such as work and personal.' });
		} else {
			new Setting(accounts)
				.setName('Default for new chats')
				.setDesc('A new chat starts on this account. A chat can still switch.')
				.addDropdown((dropdown) => {
					for (const connection of this.plugin.settings.connections) {
						dropdown.addOption(connection.id, connectionLabel(connection, this.plugin.settings.connections));
					}
					const current = this.plugin.settings.connections.some((connection) => connection.id === this.plugin.settings.defaultConnectionId)
						? this.plugin.settings.defaultConnectionId
						: this.plugin.settings.connections[0]?.id ?? '';
					dropdown.setValue(current).onChange(async (value) => {
						this.plugin.settings.defaultConnectionId = value;
						await this.commit(true);
						this.redraw();
					});
				});
		}

		for (const connection of this.plugin.settings.connections) {
			this.drawConnection(accounts, connection);
		}
	}

	private drawMail(containerEl: HTMLElement): void {
		drawServiceSettings(containerEl, {
			settings: this.plugin.settings,
			save: () => this.plugin.saveSettings(),
			redraw: () => this.redraw(),
			open: this.openServices,
			flows: this.serviceFlows,
			messages: this.serviceMessages,
			notice: this.serviceNotice,
			takeFocus: () => {
				this.focusNewService = true;
			},
		});
	}

	private drawChat(containerEl: HTMLElement): void {
		const section = containerEl.createDiv({ cls: 'decaf-settings-section' });
		new Setting(section).setName('Chat').setHeading();
		new Setting(section)
			.setName('Default approval')
			.setDesc('Ask, Smart, or Always for a new chat. Ask is the usual choice. A chat can still change it on its bar. Chats that already exist stay as they are.')
			.addDropdown((dropdown) => {
				dropdown
					.addOption('ask', 'Ask')
					.addOption('smart', 'Smart')
					.addOption('always', 'Always')
					.setValue(this.plugin.settings.defaultApproval);
				dropdown.onChange((value) => {
					this.plugin.settings.defaultApproval = normalizeApproval(value);
					void this.plugin.saveSettings();
				});
			});
	}

	private drawVault(containerEl: HTMLElement): void {
		const computer = computerName();
		const section = containerEl.createDiv({ cls: 'decaf-settings-section' });
		new Setting(section).setName('Vault').setHeading();
		new Setting(section)
			.setName('Machine name')
			.setDesc(`Checkout paths on a chat are stored under this name. Blank uses ${computer}.`)
			.addText((text) => {
				const stored = this.app.loadLocalStorage(MACHINE_KEY) as unknown;
				text.setPlaceholder(computer).setValue(typeof stored === 'string' ? stored : '');
				text.onChange((value) => {
					this.app.saveLocalStorage(MACHINE_KEY, value.trim() ? value.trim() : null);
				});
			});

		new Setting(section)
			.setName('Version control')
			.setDesc('None or Git for this vault. Git tools use it when you point them at the vault. Search of vault notes stays a note search.')
			.addDropdown((dropdown) => {
				dropdown.addOption('none', 'None').addOption('git', 'Git').setValue(this.plugin.settings.vaultVersionControl);
				dropdown.onChange((value) => {
					this.plugin.settings.vaultVersionControl = value === 'git' ? 'git' : 'none';
					void this.plugin.saveSettings();
				});
			});
	}

	private drawHooks(containerEl: HTMLElement): void {
		const hooks = this.plugin.settings.hooks;
		if (hooks.length === 0) containerEl.createEl('p', { cls: 'decaf-settings-empty', text: 'No hooks yet. A hook runs before a tool call. Exit 0 lets it through. Any other exit blocks it.' });
		for (const [index, hook] of hooks.entries()) {
			new Setting(containerEl).setName('Hook').setDesc(hook).addButton((button) => {
				button.setButtonText('Remove').onClick(() => {
					this.plugin.settings.hooks = this.plugin.settings.hooks.filter((_hook, item) => item !== index);
					void this.commit(false).then(() => this.redraw());
				});
			});
		}
		new Setting(containerEl)
			.setName('Add a hook')
			.setDesc('The command receives a JSON object on standard input with the tool name and its arguments. It runs in the vault. The hook command uses the shell. A hook on the denylist does not run.')
			.addText((text) => {
				text.setPlaceholder('exit /b 0').setValue(this.hookDraft).onChange((value) => {
					this.hookDraft = value;
				});
			})
			.addButton((button) => {
				button.setButtonText('Add').setCta().onClick(() => {
					const command = this.hookDraft.trim();
					if (!command || command.length > 500 || this.plugin.settings.hooks.length >= 20) return;
					this.plugin.settings.hooks = [...this.plugin.settings.hooks, command];
					this.hookDraft = '';
					void this.commit(false).then(() => this.redraw());
				});
			});
	}

	private drawPermissions(containerEl: HTMLElement): void {
		const section = containerEl.createDiv({ cls: 'decaf-settings-section' });
		new Setting(section)
			.setName('Permissions')
			.setHeading();
		section.createEl('p', { cls: 'decaf-settings-note', text: 'A deny rule refuses a command, a path, or a site. An allow rule skips the prompt. A read-only command such as git status runs without asking unless a deny rule matches it. Anything else asks in the chat. Each chat chooses Ask, Smart, or Always on its bar. Default approval sets that choice on a new chat. Smart leans toward running the call and asks for a real concern. Always skips the prompt. A command runs as one program and its arguments, with no shell. A pipe, a chain, or a redirect is refused. The environment keeps the path and a few system variables. A program can still open a file by its path. Formatting a disk, wiping free space, or deleting a drive root is refused, and an allow rule does not override that. The vault and this chat\'s extra roots stay readable unless a path rule denies them. A private address stays refused.' });
		this.drawHooks(section);
		const rules = this.plugin.settings.permissions;
		if (rules.length === 0) section.createEl('p', { cls: 'decaf-settings-empty', text: 'No rules yet. A command, a path outside the vault, or a new site asks in the chat.' });
		for (const [index, rule] of rules.entries()) {
			const label = rule.effect === 'deny' ? 'Deny' : 'Allow';
			const kind = rule.kind === 'domain' ? 'domain' : rule.kind === 'path' ? 'path' : 'command';
			new Setting(section).setName(`${label} ${kind}`).setDesc(rule.pattern).addButton((button) => {
				button.setButtonText('Remove').onClick(() => {
					this.plugin.settings.permissions = this.plugin.settings.permissions.filter((_rule, item) => item !== index);
					void this.commit(false).then(() => this.redraw());
				});
			});
		}
		const addRule = new Setting(section)
			.setName('Add a rule')
			.setDesc('A domain is a site name, such as example.com. A path is a file or a folder. A command is the program, such as git, or a longer line.');
		addRule.settingEl.addClass('decaf-rule-add');
		addRule
			.addDropdown((dropdown) => {
				dropdown.addOption('domain', 'Domain').addOption('path', 'Path').addOption('command', 'Command');
				dropdown.setValue(this.ruleDraft.kind).onChange((value) => {
					if (value === 'domain' || value === 'path' || value === 'command') this.ruleDraft.kind = value;
				});
			})
			.addDropdown((dropdown) => {
				dropdown.addOption('deny', 'Deny').addOption('allow', 'Allow');
				dropdown.setValue(this.ruleDraft.effect).onChange((value) => {
					if (value === 'deny' || value === 'allow') this.ruleDraft.effect = value;
				});
			})
			.addText((text) => {
				text.setPlaceholder('example.com').setValue(this.ruleDraft.pattern).onChange((value) => {
					this.ruleDraft.pattern = value;
				});
			})
			.addButton((button) => {
				button.setButtonText('Add').setCta().onClick(() => {
					const pattern = this.ruleDraft.pattern.trim();
					if (!pattern || pattern.length > 500 || this.plugin.settings.permissions.length >= 200) return;
					this.plugin.settings.permissions = [
						...this.plugin.settings.permissions,
						{ kind: this.ruleDraft.kind, effect: this.ruleDraft.effect, pattern },
					];
					this.ruleDraft.pattern = '';
					void this.commit(false).then(() => this.redraw());
				});
			});
	}

	private drawConnection(containerEl: HTMLElement, connection: Connection): void {
		const section = containerEl.createEl('details', { cls: 'decaf-connection' });
		if (this.openAccounts.has(connection.id)) section.open = true;
		section.addEventListener('toggle', () => {
			if (section.open) this.openAccounts.add(connection.id);
			else this.openAccounts.delete(connection.id);
		});
		const summary = section.createEl('summary');
		const nameEl = summary.createSpan({ cls: 'decaf-connection-title' });
		const statusEl = summary.createSpan({ cls: 'decaf-connection-status' });
		const paintSummary = () => {
			nameEl.setText(connectionLabel(connection, this.plugin.settings.connections));
			statusEl.setText(connectionStatus(connection, connection.id === this.plugin.settings.defaultConnectionId));
		};
		paintSummary();

		new Setting(section).setName('Account').setHeading();
		new Setting(section)
			.setName('Name')
			.setDesc('Shown in the chat window. Renaming does not change the id stored on existing notes.')
			.addText((text) => {
				text.inputEl.addClass('decaf-connection-name');
				text.setValue(connection.name).onChange(async (value) => {
					connection.name = value;
					paintSummary();
					await this.commit(true);
				});
			});

		new Setting(section).setName('Sign-in').setHeading();
		const definition = providerById(connection.provider);
		if (connection.provider === 'xai') this.drawSignIn(section, connection);
		if (connection.provider === 'xai') this.drawAccountUsage(section, connection);

		new Setting(section)
			.setName('API key')
			.setDesc(connection.provider === 'lmstudio'
				? 'Optional. Leave this blank unless Require Authentication is on in LM Studio.'
				: connection.provider === 'compatible'
					? 'Optional. Leave this blank unless that server requires a token.'
					: 'Used when this account is not signed in. Stored in this vault\'s plugin data.')
			.addText((text) => {
				const hadKey = Boolean(connection.apiKey.trim());
				text.inputEl.type = 'password';
				text
					.setPlaceholder(definition?.keyPlaceholder ?? '')
					.setValue(connection.apiKey)
					.onChange(async (value) => {
						connection.apiKey = value.trim();
						paintSummary();
						await this.commit(false);
					});
				text.inputEl.addEventListener('blur', () => {
					if (isGabConnection(connection) && hadKey !== Boolean(connection.apiKey.trim())) this.redraw();
				});
			});

		new Setting(section).setName('Model').setHeading();
		this.drawModel(section, connection);

		new Setting(section).setName('Connection').setHeading();
		new Setting(section)
			.setName('Base URL')
			.setDesc(connection.provider === 'lmstudio'
				? 'LM Studio’s default is http://localhost:1234/v1. Start the server before loading models.'
				: connection.provider === 'compatible'
					? 'Any OpenAI-compatible server, such as Gab AI at https://gab.ai/v1. Start that server before loading models.'
					: '')
			.addText((text) => {
				const gabBefore = isGabConnection(connection);
				text
					.setPlaceholder(definition?.defaultBaseUrl || 'https://gab.ai/v1')
					.setValue(connection.baseUrl)
					.onChange(async (value) => {
						connection.baseUrl = value.trim();
						paintSummary();
						await this.commit(false);
					});
				text.inputEl.addEventListener('blur', () => {
					if (gabBefore !== isGabConnection(connection)) this.redraw();
				});
			});
		if (isGabConnection(connection)) this.drawGabUsage(section, connection);

		new Setting(section)
			.setName('Provider')
			.setDesc('Changing the provider clears the sign-in and the API key.')
			.addDropdown((dropdown) => {
				for (const provider of PROVIDERS) dropdown.addOption(provider.id, provider.label);
				dropdown.setValue(connection.provider).onChange(async (value) => {
					const next = providerById(value);
					if (!next || next.id === connection.provider) return;
					connection.provider = next.id;
					connection.baseUrl = next.defaultBaseUrl;
					connection.apiKey = '';
					connection.oauth = null;
					if (next.id === 'xai') {
						const choice = normalizeStoredChoice({ model: next.defaultModel, context: null, effort: null });
						connection.model = choice.model;
						connection.context = choice.context;
						connection.effort = choice.effort;
					} else {
						connection.model = '';
						connection.context = null;
						connection.effort = null;
					}
					await this.commit(true);
					this.redraw();
				});
			});

		new Setting(section).addButton((button) => {
			button.setButtonText('Remove');
			button.buttonEl.addClass('mod-warning');
			button.onClick(() => {
				void this.removeAccount(connection);
			});
		});
	}

	private drawModel(section: HTMLElement, connection: Connection): void {
		if (usesServerModels(connection.provider)) {
			this.drawServerModel(section, connection);
			return;
		}
		const choice = normalizeStoredChoice(connection);
		const summary = summarizeChoice(choice);
		const block = section.createDiv({ cls: 'decaf-model-setting' });
		const setting = new Setting(block).setName('Model').setDesc('Default for a chat that has not chosen its own. The steps are model, tokens, then detail.');
		setting.addButton((button) => {
			button.setButtonText('Change Model').onClick(() => {
				this.modelPicker = { connectionId: connection.id, step: 'model', draft: choice };
				this.redraw();
			});
		});
		const current = block.createDiv({ cls: 'decaf-model' });
		current.createSpan({ cls: 'decaf-model-name', text: summary.name });
		if (summary.context) current.createSpan({ cls: 'decaf-model-context', text: summary.context, attr: { title: summary.contextTitle ?? '' } });
		if (summary.effort) current.createSpan({ cls: 'decaf-model-effort', text: summary.effort });
		if (this.modelPicker?.connectionId !== connection.id) return;
		renderModelPicker(block, this.modelPicker.draft, this.modelPicker.step, (value) => {
			if (!this.modelPicker || this.modelPicker.connectionId !== connection.id) return;
			const next = applyStep(this.modelPicker.draft, this.modelPicker.step, value);
			if (next.step === 'done') {
				this.modelPicker = null;
				void this.saveModel(connection.id, next.choice);
				return;
			}
			this.modelPicker = { connectionId: connection.id, step: next.step, draft: next.choice };
			this.redraw();
		}, () => {
			if (!this.modelPicker || this.modelPicker.connectionId !== connection.id) return;
			const step = previousStep(this.modelPicker.draft, this.modelPicker.step);
			if (!step) return;
			this.modelPicker = { ...this.modelPicker, step };
			this.redraw();
		}, () => {
			this.modelPicker = null;
			this.redraw();
		});
	}

	private drawServerModel(section: HTMLElement, connection: Connection): void {
		new Setting(section)
			.setName('Model')
			.setDesc(connection.provider === 'lmstudio'
				? 'Load models asks LM Studio what is downloaded. Load puts a model in memory, and Unload frees it. Choosing a model fills the context window when LM Studio reports one. When LM Link is on, the table names the machine, and choosing a model that is on more than one machine serves it from that machine. State is a choice, Context is a minimum window, and Can use is a checkbox for each capability the list reports. Each column except Load and Unload has a sort button.'
				: 'The id that server expects. Load models asks it what is available. A long list can be searched. State is a choice, Context is a minimum window, and Can use is a checkbox for each capability the list reports. Each column has a sort button. Choosing a model fills the context window when the server reports one.')
			.addText((text) => {
				text.setPlaceholder('model id').setValue(connection.model).onChange(async (value) => {
					connection.model = value.trim();
					await this.commit(true);
				});
				text.inputEl.addEventListener('blur', () => {
					const listed = listedModelById(this.modelLists.get(connection.id)?.models ?? [], connection.model);
					const next = contextForListedModel(listed, connection.context);
					if (next === connection.context) return;
					connection.context = next;
					void this.commit(true).then(() => this.redraw());
				});
			})
			.addButton((button) => {
				button.setButtonText('Load models').onClick(() => {
					void this.loadServerModels(connection);
				});
			});
		const list = this.modelLists.get(connection.id);
		if (list?.loading) section.createEl('p', { cls: 'decaf-settings-empty', text: 'Loading models…' });
		if (list?.error) section.createEl('p', { cls: 'decaf-oauth-error', text: list.error });
		if (list && list.models.length > 0) {
			const panel = section.createDiv({ cls: 'decaf-picker decaf-model-list' });
			const search = renderServerModelList(panel, list.models, connection.model, list.filter, (filter) => {
				list.filter = filter;
			}, list.sort, (sort) => {
				list.sort = sort;
			}, (model) => {
				void this.pickListedModel(connection, model);
			}, this.lmStudioActions(connection));
			if (this.focusModelSearch === connection.id) {
				this.focusModelSearch = null;
				search.focus();
			}
		}
		new Setting(section)
			.setName('Context window')
			.setDesc('Shown on the meter, such as 32768 or 32k. Choosing a listed model fills this when the server reports a window. The server still decides what it accepts.')
			.addText((text) => {
				text.setPlaceholder('32768').setValue(connection.context ? String(connection.context) : '').onChange(async (value) => {
					connection.context = parseContext(value);
					await this.commit(true);
				});
			});
	}

	private async loadServerModels(connection: Connection): Promise<void> {
		const previous = this.modelLists.get(connection.id);
		const filter = previous?.filter ?? emptyListedModelFilter();
		const sort = previous?.sort ?? emptyListedModelSort();
		this.modelLists.set(connection.id, { loading: true, models: [], error: '', filter, sort, busyId: '' });
		this.redraw();
		try {
			const models = connection.provider === 'lmstudio'
				? await listLmStudioModels(connection.baseUrl, connection.apiKey)
				: await listModels(connection.baseUrl, connection.apiKey);
			this.modelLists.set(connection.id, { loading: false, models, error: '', filter, sort, busyId: '' });
			this.focusModelSearch = connection.id;
		} catch (error) {
			const message = error instanceof Error && error.message ? error.message : 'Could not load models.';
			this.modelLists.set(connection.id, { loading: false, models: [], error: message, filter, sort, busyId: '' });
		}
		this.redraw();
	}

	private lmStudioActions(connection: Connection): { busyId: string; onLoad: (model: ListedModel) => void; onUnload: (model: ListedModel) => void } | undefined {
		if (connection.provider !== 'lmstudio') return undefined;
		const list = this.modelLists.get(connection.id);
		return {
			busyId: list?.busyId ?? '',
			onLoad: (model) => {
				void this.loadLmStudioRow(connection, model);
			},
			onUnload: (model) => {
				void this.unloadLmStudioRow(connection, model);
			},
		};
	}

	private async loadLmStudioRow(connection: Connection, model: ListedModel): Promise<void> {
		const list = this.modelLists.get(connection.id);
		if (!list || list.busyId) return;
		list.busyId = listedModelRowKey(model);
		list.error = '';
		this.redraw();
		try {
			if (model.deviceId && modelOnSeveralMachines(list.models, model.id)) {
				await preferLmStudioModelDevice(connection.baseUrl, model.deviceId);
			}
			const loaded = await loadLmStudioModel(connection.baseUrl, connection.apiKey, model.loadId ?? model.id, loadContextForModel(model, connection.context));
			if (loaded.context !== null && connection.model === model.id) connection.context = loaded.context;
			const models = await listLmStudioModels(connection.baseUrl, connection.apiKey);
			this.modelLists.set(connection.id, { loading: false, models, error: '', filter: list.filter, sort: list.sort, busyId: '' });
			await this.commit(true);
		} catch (error) {
			const message = error instanceof Error && error.message ? error.message : 'Could not load that model.';
			this.modelLists.set(connection.id, { ...list, busyId: '', error: message });
		}
		this.redraw();
	}

	private async unloadLmStudioRow(connection: Connection, model: ListedModel): Promise<void> {
		const list = this.modelLists.get(connection.id);
		if (!list || list.busyId) return;
		list.busyId = listedModelRowKey(model);
		list.error = '';
		this.redraw();
		try {
			await unloadLmStudioModel(connection.baseUrl, connection.apiKey, model.instanceId ?? model.id);
			const models = await listLmStudioModels(connection.baseUrl, connection.apiKey);
			this.modelLists.set(connection.id, { loading: false, models, error: '', filter: list.filter, sort: list.sort, busyId: '' });
		} catch (error) {
			const message = error instanceof Error && error.message ? error.message : 'Could not unload that model.';
			this.modelLists.set(connection.id, { ...list, busyId: '', error: message });
		}
		this.redraw();
	}

	private async pickListedModel(connection: Connection, model: ListedModel): Promise<void> {
		const list = this.modelLists.get(connection.id);
		try {
			if (connection.provider === 'lmstudio' && model.deviceId && modelOnSeveralMachines(list?.models ?? [], model.id)) {
				await preferLmStudioModelDevice(connection.baseUrl, model.deviceId);
			}
		} catch (error) {
			const message = error instanceof Error && error.message ? error.message : 'Could not choose that machine.';
			if (list) this.modelLists.set(connection.id, { ...list, error: message });
			this.redraw();
			return;
		}
		connection.model = model.id;
		connection.context = contextForListedModel(model, connection.context);
		await this.commit(true);
		this.redraw();
	}

	private async saveModel(connectionId: string, choice: ModelChoice): Promise<void> {
		const connection = this.plugin.settings.connections.find((item) => item.id === connectionId);
		if (!connection) return;
		connection.model = choice.model;
		connection.context = choice.context;
		connection.effort = choice.effort;
		await this.commit(true);
		this.redraw();
	}

	private drawSignIn(section: HTMLElement, connection: Connection): void {
		const flow = this.flows.get(connection.id);
		if (flow) {
			const block = section.createDiv({ cls: 'decaf-oauth' });
			block.createDiv({ cls: 'decaf-oauth-note', text: flow.status });
			if (flow.phase === 'waiting') {
				block.createDiv({ cls: 'decaf-oauth-note', text: 'Confirm this code in your browser.' });
				block.createEl('code', { cls: 'decaf-oauth-code', text: flow.userCode });
				block.createDiv({ cls: 'decaf-oauth-note', text: 'Only continue with a code you requested.' });
				const link = block.createEl('a', { cls: 'decaf-oauth-link', href: flow.verificationUrl, text: flow.verificationUrl });
				link.addEventListener('click', (event) => {
					event.preventDefault();
					this.openVerification(connection.id, flow.verificationUrl);
				});
			}
			const actions = block.createDiv({ cls: 'decaf-oauth-actions' });
			if (flow.phase === 'waiting') {
				const open = actions.createEl('button', { text: 'Open browser', cls: 'mod-cta', attr: { type: 'button' } });
				open.addEventListener('click', () => {
					this.openVerification(connection.id, flow.verificationUrl);
				});
				const copy = actions.createEl('button', { text: 'Copy code', attr: { type: 'button' } });
				copy.addEventListener('click', () => {
					void navigator.clipboard?.writeText(flow.userCode);
				});
			}
			const cancel = actions.createEl('button', { text: 'Cancel', attr: { type: 'button' } });
			cancel.addEventListener('click', () => {
				this.stopSignIn(connection.id);
				this.redraw();
			});
			return;
		}

		const error = this.signInErrors.get(connection.id);
		const signedIn = Boolean(connection.oauth?.accessToken);
		const setting = new Setting(section).setName('Grok sign-in').setDesc(signInDescription(connection));
		setting.addButton((button) => {
			button.setButtonText(signedIn ? 'Sign in again' : 'Sign in with Grok').setCta().onClick(() => {
				void this.startSignIn(connection.id);
			});
		});
		if (signedIn) {
			setting.addButton((button) => {
				button.setButtonText('Sign out').onClick(() => {
					void this.signOut(connection.id);
				});
			});
		}
		if (error) section.createEl('p', { cls: 'decaf-oauth-error', text: error });
	}

	private drawAccountUsage(section: HTMLElement, connection: Connection): void {
		const signedIn = Boolean(connection.oauth?.accessToken);
		const state = this.accountUsage.get(connection.id);
		const setting = new Setting(section)
			.setName('Usage')
			.setDesc(signedIn
				? 'How much of this account\'s included plan is used, and how much is left.'
				: XAI_USAGE_SIGN_IN);
		if (signedIn) {
			setting.addButton((button) => {
				button.setButtonText(state?.loading ? 'Checking usage…' : 'Check usage').setDisabled(Boolean(state?.loading)).onClick(() => {
					void this.checkAccountUsage(connection);
				});
			});
		}
		if (state?.error) section.createEl('p', { cls: 'decaf-oauth-error', text: state.error });
		if (state && state.lines.length > 0) {
			const block = section.createDiv({ cls: 'decaf-account-usage' });
			for (const line of state.lines) block.createDiv({ cls: 'decaf-account-usage-line', text: line });
		}
	}

	private drawGabUsage(section: HTMLElement, connection: Connection): void {
		const hasKey = Boolean(connection.apiKey.trim());
		const state = this.accountUsage.get(connection.id);
		const setting = new Setting(section)
			.setName('Usage')
			.setDesc(hasKey
				? 'Monthly credits, purchased credits, and how many are left on this Gab account.'
				: GAB_USAGE_KEY);
		if (hasKey) {
			setting.addButton((button) => {
				button.setButtonText(state?.loading ? 'Checking usage…' : 'Check usage').setDisabled(Boolean(state?.loading)).onClick(() => {
					void this.checkAccountUsage(connection);
				});
			});
		}
		if (state?.error) section.createEl('p', { cls: 'decaf-oauth-error', text: state.error });
		if (state && state.lines.length > 0) {
			const block = section.createDiv({ cls: 'decaf-account-usage' });
			for (const line of state.lines) block.createDiv({ cls: 'decaf-account-usage-line', text: line });
		}
	}

	private async checkAccountUsage(connection: Connection): Promise<void> {
		const token = (this.usageChecks.get(connection.id) ?? 0) + 1;
		this.usageChecks.set(connection.id, token);
		this.accountUsage.set(connection.id, { loading: true, lines: [], error: '' });
		this.redraw();
		try {
			const lines = await this.usageLines(connection);
			if (this.usageChecks.get(connection.id) !== token) return;
			this.accountUsage.set(connection.id, {
				loading: false,
				lines,
				error: '',
			});
		} catch (error) {
			if (this.usageChecks.get(connection.id) !== token) return;
			const message = error instanceof Error && error.message ? error.message : 'Could not read usage.';
			this.accountUsage.set(connection.id, { loading: false, lines: [], error: message });
		}
		this.redraw();
	}

	private async usageLines(connection: Connection): Promise<string[]> {
		const format = (when: number) => formatStamp('MMMM D, YYYY, h:mm A', when);
		if (isGabConnection(connection)) {
			return gabCreditLines(await readGabCredits(connection), format);
		}
		const usage = await readAccountUsage(connection, () => this.plugin.saveSettings());
		return accountUsageLines(usage, format);
	}

	private async startSignIn(connectionId: string): Promise<void> {
		if (this.flows.has(connectionId)) return;
		const generation = (this.generation.get(connectionId) ?? 0) + 1;
		this.generation.set(connectionId, generation);
		this.signInErrors.delete(connectionId);
		this.flows.set(connectionId, {
			generation,
			phase: 'requesting',
			userCode: '',
			verificationUrl: '',
			deviceCode: '',
			intervalSeconds: 5,
			deadline: 0,
			status: 'Requesting a code…',
		});
		this.redraw();
		try {
			const device = await requestDeviceAuthorization();
			if (this.generation.get(connectionId) !== generation) return;
			const url = displayVerificationUrl(device);
			this.flows.set(connectionId, waitingFlow(generation, device, url));
			this.redraw();
			this.openVerification(connectionId, url);
			await this.pollSignIn(connectionId, generation);
		} catch (error) {
			if (this.generation.get(connectionId) !== generation) return;
			this.flows.delete(connectionId);
			this.signInErrors.set(connectionId, error instanceof Error && error.message ? error.message : 'Sign-in failed.');
			this.redraw();
		}
	}

	private async pollSignIn(connectionId: string, generation: number): Promise<void> {
		while (this.generation.get(connectionId) === generation) {
			const flow = this.flows.get(connectionId);
			if (!flow || flow.phase !== 'waiting') return;
			await sleep(flow.intervalSeconds * 1000);
			if (this.generation.get(connectionId) !== generation) return;
			const current = this.flows.get(connectionId);
			if (!current || current.phase !== 'waiting') return;
			if (Date.now() > current.deadline) {
				this.failSignIn(connectionId, generation, 'That code expired. Sign in again.');
				return;
			}
			let result;
			try {
				result = await exchangeDeviceCode(current.deviceCode);
			} catch (error) {
				const message = error instanceof Error && error.message ? error.message : 'Sign-in failed.';
				this.failSignIn(connectionId, generation, scrub(message, current.deviceCode));
				return;
			}
			if (this.generation.get(connectionId) !== generation) return;
			if (result.kind === 'pending') continue;
			if (result.kind === 'slow_down') {
				current.intervalSeconds = Math.min(current.intervalSeconds + 5, 300);
				continue;
			}
			if (result.kind === 'tokens') {
				await this.finishSignIn(connectionId, generation, result.tokens);
				return;
			}
			this.failSignIn(connectionId, generation, scrub(result.message, current.deviceCode));
			return;
		}
	}

	private async finishSignIn(connectionId: string, generation: number, tokens: Parameters<typeof sessionFromTokens>[0]): Promise<void> {
		if (this.generation.get(connectionId) !== generation) return;
		const connection = this.plugin.settings.connections.find((item) => item.id === connectionId);
		if (!connection) {
			this.flows.delete(connectionId);
			return;
		}
		const previous = connection.oauth;
		connection.oauth = sessionFromTokens(tokens, Date.now(), previous);
		try {
			await this.commit(true);
		} catch (error) {
			connection.oauth = previous;
			this.failSignIn(connectionId, generation, error instanceof Error && error.message ? error.message : 'Could not save the sign-in.');
			return;
		}
		this.flows.delete(connectionId);
		this.signInErrors.delete(connectionId);
		this.redraw();
	}

	private failSignIn(connectionId: string, generation: number, message: string): void {
		if (this.generation.get(connectionId) !== generation) return;
		this.flows.delete(connectionId);
		this.signInErrors.set(connectionId, message);
		this.redraw();
	}

	private async signOut(connectionId: string): Promise<void> {
		const connection = this.plugin.settings.connections.find((item) => item.id === connectionId);
		if (!connection?.oauth) return;
		const confirmed = await askConfirm(this.app, 'Sign out', `Sign out of "${headingText(connection)}"?`, 'Sign out');
		if (!confirmed) return;
		this.stopSignIn(connectionId);
		connection.oauth = null;
		await this.commit(true);
		this.redraw();
	}

	private stopSignIn(connectionId: string): void {
		this.generation.set(connectionId, (this.generation.get(connectionId) ?? 0) + 1);
		this.flows.delete(connectionId);
	}

	cancelSignIns(): void {
		for (const connectionId of [...this.flows.keys()]) this.stopSignIn(connectionId);
	}

	private openVerification(connectionId: string, url: string): void {
		void openExternal(url).catch(() => {
			const flow = this.flows.get(connectionId);
			if (!flow) return;
			flow.status = 'Open the verification page to continue.';
			this.redraw();
		});
	}

	private async addAccount(provider: ProviderId): Promise<void> {
		const settings = this.plugin.settings;
		const name = nextAccountName(settings.connections, provider);
		const connection = createConnection(name, settings.connections.map((item) => item.id), { provider });
		settings.connections.push(connection);
		if (!settings.defaultConnectionId) settings.defaultConnectionId = connection.id;
		this.openAccounts.add(connection.id);
		this.focusNewName = true;
		await this.commit(true);
		this.redraw();
	}

	private async removeAccount(connection: Connection): Promise<void> {
		const confirmed = await askConfirm(this.app, 'Remove account', `Remove the account "${headingText(connection)}"? Chats using it will ask you to pick another.`, 'Remove');
		if (!confirmed) return;
		this.stopSignIn(connection.id);
		this.openAccounts.delete(connection.id);
		const settings = this.plugin.settings;
		settings.connections = settings.connections.filter((item) => item.id !== connection.id);
		if (settings.defaultConnectionId === connection.id) settings.defaultConnectionId = settings.connections[0]?.id ?? '';
		await this.commit(true);
		this.redraw();
	}

	private async commit(refreshChats: boolean): Promise<void> {
		await this.plugin.saveSettings();
		if (refreshChats) this.plugin.refreshOpenChats();
	}
}

function headingText(connection: Connection): string {
	return connection.name.trim() || 'Untitled account';
}

function signInDescription(connection: Connection): string {
	const email = connection.oauth?.email;
	if (email) return `Signed in as ${email}. This sign-in is stored in this vault's plugin data.`;
	if (connection.oauth?.accessToken) return 'Signed in. This sign-in is stored in this vault\'s plugin data.';
	return 'Opens a browser so this account can sign in on its own. The sign-in is stored in this vault\'s plugin data.';
}

function waitingFlow(generation: number, device: DeviceAuthorization, verificationUrl: string): SignInFlow {
	return {
		generation,
		phase: 'waiting',
		userCode: device.userCode,
		verificationUrl,
		deviceCode: device.deviceCode,
		intervalSeconds: device.intervalSeconds,
		deadline: Date.now() + device.expiresInSeconds * 1000,
		status: 'Waiting for approval…',
	};
}

function scrub(message: string, secret: string): string {
	if (!secret) return message;
	return message.split(secret).join('…');
}

function sleep(ms: number): Promise<void> {
	return new Promise((resolve) => {
		window.setTimeout(resolve, ms);
	});
}

