// Settings for mailbox and calendar sign-ins. Google is the first provider.
// One row is one address. Sign-in shows a link that can be copied, opens the default browser, and listens on this computer.

import { Setting } from 'obsidian';
import { openExternal } from './desktop';
import { createOAuthState, createPkce, googleAuthUrl, googleScopes, isGoogleSignInUrl, GOOGLE_OAUTH_CLIENT_ID } from './google-auth';
import { exchangeGoogleCode } from './google-api';
import { listenForOAuthCode, oauthRedirectUri, type OAuthListener } from './google-listen';
import { refreshGoogleCalendars } from './service-act';
import {
	accountLabel,
	calendarLabel,
	createServiceAccount,
	keepDefaultCalendar,
	nextServiceName,
	serviceStatus,
	type ServiceAccount,
	type ServiceCalendar,
} from './service-account';
import type { DecafSettings } from './connections';

export interface ServiceSignInFlow {
	abort: AbortController;
	status: string;
	url: string;
}

export interface ServiceSettingsHost {
	settings: DecafSettings;
	save: () => Promise<void>;
	redraw: () => void;
	open: Set<string>;
	flows: Map<string, ServiceSignInFlow>;
	messages: Map<string, string>;
	notice: { text: string };
	takeFocus: () => void;
}

export function drawServiceSettings(containerEl: HTMLElement, host: ServiceSettingsHost): void {
	const section = containerEl.createDiv({ cls: 'decaf-settings-section' });
	new Setting(section)
		.setName('Mail and calendars')
		.setHeading()
		.addButton((button) => {
			button.setButtonText('Add Google account').setCta().onClick(() => {
				void addService(host);
			});
		});
	section.createEl('p', { cls: 'decaf-settings-note', text: 'Named sign-ins, separate from the model accounts. Add one for each address. Turn on mail or calendar before you sign in.' });

	if (host.notice.text) section.createEl('p', { cls: 'decaf-settings-empty', text: host.notice.text });
	const services = host.settings.services;
	if (services.length === 0) {
		section.createEl('p', { cls: 'decaf-settings-empty', text: 'No mail or calendar accounts yet. Add one for each address.' });
	} else {
		new Setting(section)
			.setName('Default mailbox')
			.setDesc('Used when a tool omits the account and more than one mailbox is signed in.')
			.addDropdown((dropdown) => {
				for (const account of services) dropdown.addOption(account.id, accountLabel(account));
				const current = services.some((account) => account.id === host.settings.defaultServiceId)
					? host.settings.defaultServiceId
					: services[0]?.id ?? '';
				dropdown.setValue(current).onChange(async (value) => {
					host.settings.defaultServiceId = value;
					await host.save();
					host.redraw();
				});
			});
	}
	for (const account of services) drawService(section, host, account);
}

function drawService(containerEl: HTMLElement, host: ServiceSettingsHost, account: ServiceAccount): void {
	const section = containerEl.createEl('details', { cls: 'decaf-connection' });
	if (host.open.has(account.id)) section.open = true;
	section.addEventListener('toggle', () => {
		if (!section.isConnected) return;
		if (section.open) host.open.add(account.id);
		else host.open.delete(account.id);
	});
	const summary = section.createEl('summary');
	const nameEl = summary.createSpan({ cls: 'decaf-connection-title' });
	const statusEl = summary.createSpan({ cls: 'decaf-connection-status' });
	const paintSummary = () => {
		nameEl.setText(accountLabel(account));
		statusEl.setText(serviceStatus(account, account.id === host.settings.defaultServiceId));
	};
	paintSummary();

	new Setting(section).setName('Account').setHeading();
	new Setting(section)
		.setName('Name')
		.setDesc('Shown on the card. Renaming does not change the id.')
		.addText((text) => {
			text.inputEl.addClass('decaf-service-name');
			text.setValue(account.name).onChange(async (value) => {
				account.name = value;
				paintSummary();
				await host.save();
			});
		});

	new Setting(section)
		.setName('From name')
		.setDesc('The name on mail from this mailbox, such as Chris Gore.')
		.addText((text) => {
			text.setValue(account.displayName).onChange(async (value) => {
				account.displayName = value;
				await host.save();
			});
		});

	new Setting(section)
		.setName('Signature')
		.setDesc('Added under the message when an email note is saved or sent. The note stays without it.')
		.addTextArea((text) => {
			text.setValue(account.signature).onChange(async (value) => {
				account.signature = value;
				await host.save();
			});
			text.inputEl.rows = 4;
		});

	new Setting(section).setName('Sign-in').setHeading();
	new Setting(section)
		.setName('Mail')
		.setDesc('Search, read, send, and drafts for this address. Sign in again after changing this.')
		.addToggle((toggle) => {
			toggle.setValue(account.mail).onChange(async (value) => {
				account.mail = value;
				paintSummary();
				await host.save();
			});
		});

	new Setting(section)
		.setName('Calendar')
		.setDesc('Events and calendars for this address. Sign in again after changing this.')
		.addToggle((toggle) => {
			toggle.setValue(account.calendar).onChange(async (value) => {
				account.calendar = value;
				await host.save();
				host.redraw();
			});
		});

	const flow = host.flows.get(account.id);
	const message = host.messages.get(account.id) ?? '';
	const linkReady = Boolean(flow && isGoogleSignInUrl(flow.url));
	const setting = new Setting(section)
		.setName(account.session ? `Signed in as ${account.address || account.session.email}` : 'Not signed in')
		.setDesc(linkReady ? '' : flow?.status ?? '');
	if (!linkReady) {
		setting.addButton((button) => {
			button.setButtonText(flow ? 'Cancel' : account.session ? 'Sign in again' : 'Sign in').onClick(() => {
				void signIn(host, account);
			});
		});
	}
	if (flow && linkReady) drawSignInLink(section, host, account, flow);
	else if (message) section.createEl('p', { cls: 'decaf-oauth-error', text: message });

	if (account.session && account.calendar) {
		new Setting(section).setName('Calendars').setHeading();
		new Setting(section)
			.setName('Calendars')
			.setDesc('Decaf uses the ones that are on. The primary starts on. A holiday or shared calendar can stay off.')
			.addButton((button) => {
				button.setButtonText('Refresh').onClick(() => {
					void refresh(host, account);
				});
			});
		if (account.calendars.length === 0) {
			section.createEl('p', { cls: 'decaf-settings-empty', text: 'No calendars yet. Refresh after sign-in.' });
		}
		for (const calendar of account.calendars) drawCalendar(section, host, account, calendar);
		const enabled = account.calendars.filter((calendar) => calendar.enabled);
		if (enabled.length > 0) {
			new Setting(section)
				.setName('Default calendar')
				.setDesc('Used when a tool omits the calendar.')
				.addDropdown((dropdown) => {
					for (const calendar of enabled) dropdown.addOption(calendar.id, calendarLabel(calendar));
					dropdown.setValue(enabled.some((calendar) => calendar.id === account.defaultCalendarId) ? account.defaultCalendarId : enabled[0]?.id ?? '');
					dropdown.onChange(async (value) => {
						account.defaultCalendarId = value;
						await host.save();
					});
				});
		}
	}

	new Setting(section).addButton((button) => {
		button.setButtonText('Remove');
		button.buttonEl.addClass('mod-warning');
		button.onClick(() => {
			void removeService(host, account);
		});
	});
}

function drawCalendar(section: HTMLElement, host: ServiceSettingsHost, account: ServiceAccount, calendar: ServiceCalendar): void {
	const mark = calendar.primary ? 'Primary. ' : '';
	new Setting(section)
		.setName(calendarLabel(calendar))
		.setDesc(`${mark}${calendar.access}. ${calendar.id}`)
		.addToggle((toggle) => {
			toggle.setValue(calendar.enabled).onChange(async (value) => {
				calendar.enabled = value;
				account.defaultCalendarId = keepDefaultCalendar(account);
				await host.save();
				host.redraw();
			});
		});
}

async function addService(host: ServiceSettingsHost): Promise<void> {
	if (host.settings.services.length >= 20) {
		host.notice.text = 'Twenty accounts is the limit.';
		host.redraw();
		return;
	}
	host.notice.text = '';
	const account = createServiceAccount(nextServiceName(host.settings.services), host.settings.services.map((item) => item.id));
	host.settings.services.push(account);
	if (!host.settings.defaultServiceId) host.settings.defaultServiceId = account.id;
	host.open.add(account.id);
	host.takeFocus();
	await host.save();
	host.redraw();
}

async function removeService(host: ServiceSettingsHost, account: ServiceAccount): Promise<void> {
	host.flows.get(account.id)?.abort.abort();
	host.flows.delete(account.id);
	host.messages.delete(account.id);
	host.open.delete(account.id);
	host.settings.services = host.settings.services.filter((item) => item.id !== account.id);
	if (host.settings.defaultServiceId === account.id) host.settings.defaultServiceId = host.settings.services[0]?.id ?? '';
	await host.save();
	host.redraw();
}

async function refresh(host: ServiceSettingsHost, account: ServiceAccount): Promise<void> {
	host.messages.delete(account.id);
	try {
		await refreshGoogleCalendars(account, host.save);
	} catch (error) {
		host.messages.set(account.id, error instanceof Error && error.message ? error.message : 'Could not refresh calendars.');
	}
	host.redraw();
}

async function signIn(host: ServiceSettingsHost, account: ServiceAccount): Promise<void> {
	const existing = host.flows.get(account.id);
	if (existing) {
		existing.abort.abort();
		host.flows.delete(account.id);
		host.messages.delete(account.id);
		host.redraw();
		return;
	}
	if (!account.mail && !account.calendar) {
		host.open.add(account.id);
		host.messages.set(account.id, 'Turn on mail or calendar, then sign in.');
		host.redraw();
		return;
	}
	host.open.add(account.id);
	const abort = new AbortController();
	const flow: ServiceSignInFlow = { abort, status: 'Starting sign-in…', url: '' };
	host.flows.set(account.id, flow);
	host.messages.delete(account.id);
	host.redraw();
	let listener: OAuthListener | undefined;
	let onAbort: (() => void) | undefined;
	let cancelled = false;
	const stillHere = () => !cancelled && host.settings.services.some((item) => item.id === account.id);
	try {
		const state = createOAuthState();
		const pkce = createPkce();
		listener = listenForOAuthCode(state);
		onAbort = () => {
			cancelled = true;
			listener?.close();
		};
		abort.signal.addEventListener('abort', onAbort);
		const port = await listener.port;
		if (!stillHere()) return;
		const url = googleAuthUrl({
			clientId: GOOGLE_OAUTH_CLIENT_ID,
			redirectUri: oauthRedirectUri(port),
			scopes: googleScopes(account.mail, account.calendar),
			challenge: pkce.challenge,
			state,
			loginHint: account.address || account.session?.email || '',
		});
		if (!isGoogleSignInUrl(url)) throw new Error('The sign-in link was not a Google address.');
		flow.url = url;
		flow.status = account.session ? 'Open the link to sign in again.' : 'Open the link to sign in with Google.';
		host.redraw();
		await openSignInUrl(host, account.id, url);
		const outcome = await listener.result;
		if (!stillHere()) return;
		if ('error' in outcome) {
			host.messages.set(account.id, outcome.error);
			return;
		}
		const session = await exchangeGoogleCode({
			code: outcome.code,
			redirectUri: oauthRedirectUri(port),
			verifier: pkce.verifier,
		});
		if (!stillHere()) return;
		const expected = (account.address || account.session?.email || '').trim().toLowerCase();
		if (expected && session.email.toLowerCase() !== expected) {
			throw new Error(`Google signed in ${session.email}. This account is ${account.address || account.session?.email}. Add another account for that address.`);
		}
		account.session = session;
		account.address = session.email || account.address;
		await host.save();
		if (account.calendar) await refreshGoogleCalendars(account, host.save);
		host.messages.delete(account.id);
	} catch (error) {
		if (!stillHere()) return;
		host.messages.set(account.id, error instanceof Error && error.message ? error.message : 'Sign-in did not finish.');
	} finally {
		if (onAbort) abort.signal.removeEventListener('abort', onAbort);
		listener?.close();
		if (host.flows.get(account.id) === flow) host.flows.delete(account.id);
		if (stillHere()) host.redraw();
	}
}

function drawSignInLink(section: HTMLElement, host: ServiceSettingsHost, account: ServiceAccount, flow: ServiceSignInFlow): void {
	const block = section.createDiv({ cls: 'decaf-oauth' });
	block.createDiv({ cls: 'decaf-oauth-note', text: flow.status });
	const field = block.createEl('input', { cls: 'decaf-oauth-url' });
	field.type = 'text';
	field.readOnly = true;
	field.spellcheck = false;
	field.value = flow.url;
	field.addEventListener('focus', () => field.select());
	const actions = block.createDiv({ cls: 'decaf-oauth-actions' });
	const open = actions.createEl('button', { text: 'Open browser', cls: 'mod-cta', attr: { type: 'button' } });
	open.addEventListener('click', () => {
		void openSignInUrl(host, account.id, flow.url);
	});
	const copy = actions.createEl('button', { text: 'Copy link', attr: { type: 'button' } });
	copy.addEventListener('click', () => {
		void copySignInUrl(field).then((copied) => {
			copy.setText(copied ? 'Copied' : 'Copy link');
		});
	});
	const cancel = actions.createEl('button', { text: 'Cancel', attr: { type: 'button' } });
	cancel.addEventListener('click', () => {
		void signIn(host, account);
	});
}

async function copySignInUrl(field: HTMLInputElement): Promise<boolean> {
	field.focus();
	field.select();
	try {
		await navigator.clipboard.writeText(field.value);
		return true;
	} catch {
		return false;
	}
}

async function openSignInUrl(host: ServiceSettingsHost, accountId: string, url: string): Promise<void> {
	if (!isGoogleSignInUrl(url)) return;
	try {
		await openExternal(url);
	} catch {
		const flow = host.flows.get(accountId);
		if (!flow || flow.url !== url) return;
		flow.status = 'Copy the link and open it in your browser.';
		host.redraw();
	}
}
