import { App, PluginSettingTab, Setting } from 'obsidian';
import { createConnection, nextAccountName, PROVIDERS, providerById, type Connection, type DecafSettings } from './connections';
import { renderModelPicker } from './model-picker';
import { applyStep, normalizeStoredChoice, previousStep, summarizeChoice, type ModelChoice, type ModelStep } from './models';
import { displayVerificationUrl, sessionFromTokens, type DeviceAuthorization } from './oauth';
import { exchangeDeviceCode, requestDeviceAuthorization } from './xai-auth';
import type DecafPlugin from './main';

export type { DecafSettings };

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
	private readonly flows = new Map<string, SignInFlow>();
	private readonly generation = new Map<string, number>();
	private readonly signInErrors = new Map<string, string>();
	private modelPicker: { connectionId: string; step: ModelStep; draft: ModelChoice } | null = null;

	constructor(app: App, private readonly plugin: DecafPlugin) {
		super(app, plugin);
	}

	display(): void {
		const { containerEl } = this;
		containerEl.empty();
		containerEl.addClass('decaf-settings');

		new Setting(containerEl)
			.setName('Accounts')
			.setDesc('Named connections. A chat uses one account, and the chat window can switch. An account can sign in with Grok or use an API key. Only xAI is available so far.')
			.addButton((button) => {
				button.setButtonText('Add xAI account').setCta().onClick(() => {
					void this.addAccount();
				});
			});

		if (this.plugin.settings.connections.length === 0) {
			containerEl.createEl('p', { cls: 'decaf-settings-empty', text: 'No accounts yet. Add one for each login, such as work and personal.' });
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
		if (connection.provider === 'xai') this.drawSignIn(section, connection);

		new Setting(section)
			.setName('API key')
			.setDesc('Used when this account is not signed in. Stored in this vault\'s plugin data.')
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

		this.drawModel(section, connection);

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

	private drawModel(section: HTMLElement, connection: Connection): void {
		const choice = normalizeStoredChoice(connection);
		const summary = summarizeChoice(choice);
		const block = section.createDiv({ cls: 'decaf-model-setting' });
		const setting = new Setting(block).setName('Model').setDesc('Default for a chat that has not chosen its own. The steps are model, tokens, then detail.');
		setting.addButton((button) => {
			button.setButtonText('Change Model').onClick(() => {
				this.modelPicker = { connectionId: connection.id, step: 'model', draft: choice };
				this.display();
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
			this.display();
		}, () => {
			if (!this.modelPicker || this.modelPicker.connectionId !== connection.id) return;
			const step = previousStep(this.modelPicker.draft, this.modelPicker.step);
			if (!step) return;
			this.modelPicker = { ...this.modelPicker, step };
			this.display();
		}, () => {
			this.modelPicker = null;
			this.display();
		});
	}

	private async saveModel(connectionId: string, choice: ModelChoice): Promise<void> {
		const connection = this.plugin.settings.connections.find((item) => item.id === connectionId);
		if (!connection) return;
		connection.model = choice.model;
		connection.context = choice.context;
		connection.effort = choice.effort;
		await this.commit(true);
		this.display();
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
				this.display();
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
		this.display();
		try {
			const device = await requestDeviceAuthorization();
			if (this.generation.get(connectionId) !== generation) return;
			const url = displayVerificationUrl(device);
			this.flows.set(connectionId, waitingFlow(generation, device, url));
			this.display();
			this.openVerification(connectionId, url);
			await this.pollSignIn(connectionId, generation);
		} catch (error) {
			if (this.generation.get(connectionId) !== generation) return;
			this.flows.delete(connectionId);
			this.signInErrors.set(connectionId, error instanceof Error && error.message ? error.message : 'Sign-in failed.');
			this.display();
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
		this.display();
	}

	private failSignIn(connectionId: string, generation: number, message: string): void {
		if (this.generation.get(connectionId) !== generation) return;
		this.flows.delete(connectionId);
		this.signInErrors.set(connectionId, message);
		this.display();
	}

	private async signOut(connectionId: string): Promise<void> {
		const connection = this.plugin.settings.connections.find((item) => item.id === connectionId);
		if (!connection?.oauth) return;
		const confirmed = window.confirm(`Sign out of "${headingText(connection)}"?`);
		if (!confirmed) return;
		this.stopSignIn(connectionId);
		connection.oauth = null;
		await this.commit(true);
		this.display();
	}

	private stopSignIn(connectionId: string): void {
		this.generation.set(connectionId, (this.generation.get(connectionId) ?? 0) + 1);
		this.flows.delete(connectionId);
	}

	cancelSignIns(): void {
		for (const connectionId of [...this.flows.keys()]) this.stopSignIn(connectionId);
	}

	private openVerification(connectionId: string, url: string): void {
		try {
			openExternal(url);
		} catch {
			const flow = this.flows.get(connectionId);
			if (!flow) return;
			flow.status = 'Open the verification page to continue.';
			this.display();
		}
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
		this.stopSignIn(connection.id);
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

declare function require(name: string): unknown;

function openExternal(url: string): void {
	const electron = require('electron') as { shell?: { openExternal?: (target: string) => Promise<void> | void } };
	const open = electron.shell?.openExternal;
	if (!open) throw new Error('Could not open the browser.');
	void Promise.resolve(open(url)).catch(() => undefined);
}
