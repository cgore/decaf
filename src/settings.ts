import { App, PluginSettingTab, Setting } from 'obsidian';
import type DecafPlugin from './main';

export interface DecafSettings {
	baseUrl: string;
	apiKey: string;
	model: string;
}

export const DEFAULT_SETTINGS: DecafSettings = {
	baseUrl: 'https://api.x.ai/v1',
	apiKey: '',
	model: 'grok-4.7',
};

export class DecafSettingTab extends PluginSettingTab {
	constructor(app: App, private readonly plugin: DecafPlugin) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();

		new Setting(containerEl)
			.setName('API key')
			.setDesc('Bearer token for the chat completions endpoint. Stored in this vault\'s plugin data.')
			.addText((text) => {
				text.inputEl.type = 'password';
				text
					.setPlaceholder('xai-...')
					.setValue(this.plugin.settings.apiKey)
					.onChange(async (value) => {
						this.plugin.settings.apiKey = value.trim();
						await this.plugin.saveSettings();
					});
			});

		new Setting(containerEl)
			.setName('Base URL')
			.setDesc('OpenAI-compatible root, such as https://api.x.ai/v1 or a local server.')
			.addText((text) => {
				text
					.setPlaceholder(DEFAULT_SETTINGS.baseUrl)
					.setValue(this.plugin.settings.baseUrl)
					.onChange(async (value) => {
						this.plugin.settings.baseUrl = value.trim();
						await this.plugin.saveSettings();
					});
			});

		new Setting(containerEl)
			.setName('Model')
			.setDesc('Used when a chat note does not set model in its frontmatter.')
			.addText((text) => {
				text
					.setPlaceholder(DEFAULT_SETTINGS.model)
					.setValue(this.plugin.settings.model)
					.onChange(async (value) => {
						this.plugin.settings.model = value.trim();
						await this.plugin.saveSettings();
					});
			});
	}
}
