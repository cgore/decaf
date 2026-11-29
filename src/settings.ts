import { App, PluginSettingTab, Setting } from 'obsidian';
import { createConnection, nextAccountName, PROVIDERS, providerById, type Connection, type DecafSettings } from './connections';
import type DecafPlugin from './main';

export type { DecafSettings };

export class DecafSettingTab extends PluginSettingTab {
	private focusNewName = false;

	constructor(app: App, private readonly plugin: DecafPlugin) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		containerEl.addClass('decaf-settings');

		new Setting(containerEl)
			.setName('Accounts')
			.setDesc('Named connections. A chat uses one account, and the chat window can switch. Only xAI is available so far.')
			.addButton((button) => {
				button.setButtonText('Add xAI account').setCta().onClick(() => {
					void this.addAccount();
				});
			});

		if (this.plugin.settings.connections.length === 0) {
			containerEl.createEl('p', { cls: 'decaf-settings-empty', text: 'No accounts yet. Add one for each xAI key, such as work and personal.' });
		}

		for (const connection of this.plugin.settings.connections) {
			this.drawConnection(containerEl, connection);
		}

		if (this.focusNewName) {
			this.focusNewName = false;
			const names = containerEl.querySelectorAll('input.decaf-connection-name');
			const last = names.item(names.length - 1);
			if (last instanceof HTMLInputElement) {
				last.focus();
				last.select();
			}
		}
	}

	private drawConnection(containerEl: HTMLElement, connection: Connection): void {
		const section = containerEl.createDiv({ cls: 'decaf-connection' });
		const heading = section.createEl('h3', { text: headingText(connection) });

		new Setting(section)
			.setName('Name')
			.setDesc('Shown in the chat window. Renaming does not change the id stored on existing notes.')
			.addText((text) => {
				text.inputEl.addClass('decaf-connection-name');
				text.setValue(connection.name).onChange(async (value) => {
					connection.name = value;
					heading.setText(headingText(connection));
					await this.commit(true);
				});
			});

		new Setting(section)
			.setName('Provider')
			.addDropdown((dropdown) => {
				for (const provider of PROVIDERS) dropdown.addOption(provider.id, provider.label);
				dropdown.setValue(connection.provider).onChange(async (value) => {
					const definition = providerById(value);
					if (!definition) return;
					connection.provider = definition.id;
					await this.commit(true);
					this.display();
				});
			});

		const definition = providerById(connection.provider);

		new Setting(section)
			.setName('API key')
			.setDesc('Bearer token for this account. Stored in this vault\'s plugin data.')
			.addText((text) => {
				text.inputEl.type = 'password';
				text
					.setPlaceholder(definition?.keyPlaceholder ?? '')
					.setValue(connection.apiKey)
					.onChange(async (value) => {
						connection.apiKey = value.trim();
						await this.commit(false);
					});
			});

		new Setting(section)
			.setName('Base URL')
			.addText((text) => {
				text
					.setPlaceholder(definition?.defaultBaseUrl ?? '')
					.setValue(connection.baseUrl)
					.onChange(async (value) => {
						connection.baseUrl = value.trim();
						await this.commit(false);
					});
			});

		new Setting(section)
			.setName('Model')
			.setDesc('Used when the chat note does not set model in its frontmatter.')
			.addText((text) => {
				text
					.setPlaceholder(definition?.defaultModel ?? '')
					.setValue(connection.model)
					.onChange(async (value) => {
						connection.model = value.trim();
						await this.commit(false);
					});
			});

		new Setting(section)
			.setName('Default for new chats')
			.addToggle((toggle) => {
				toggle.setValue(connection.id === this.plugin.settings.defaultConnectionId).onChange(async (value) => {
					if (!value) {
						toggle.setValue(true);
						return;
					}
					this.plugin.settings.defaultConnectionId = connection.id;
					await this.commit(true);
					this.display();
				});
			});

		new Setting(section).addButton((button) => {
			button.setButtonText('Remove').setWarning().onClick(() => {
				void this.removeAccount(connection);
			});
		});
	}

	private async addAccount(): Promise<void> {
		const settings = this.plugin.settings;
		const name = nextAccountName(settings.connections);
		const connection = createConnection(name, settings.connections.map((item) => item.id));
		settings.connections.push(connection);
		if (!settings.defaultConnectionId) settings.defaultConnectionId = connection.id;
		this.focusNewName = true;
		await this.commit(true);
		this.display();
	}

	private async removeAccount(connection: Connection): Promise<void> {
		const confirmed = window.confirm(`Remove the account "${headingText(connection)}"? Chats using it will ask you to pick another.`);
		if (!confirmed) return;
		const settings = this.plugin.settings;
		settings.connections = settings.connections.filter((item) => item.id !== connection.id);
		if (settings.defaultConnectionId === connection.id) settings.defaultConnectionId = settings.connections[0]?.id ?? '';
		await this.commit(true);
		this.display();
	}

	private async commit(refreshChats: boolean): Promise<void> {
		await this.plugin.saveSettings();
		if (refreshChats) this.plugin.refreshOpenChats();
	}
}

function headingText(connection: Connection): string {
	return connection.name.trim() || 'Untitled account';
}
