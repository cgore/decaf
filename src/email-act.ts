// New email, reply, forward, attachments, save, and send. Accept comes before a mailbox change.

import { readFileSync, realpathSync, statSync } from 'fs';
import path from 'path';
import { Notice, TFile, type App } from 'obsidian';
import type { DecafSettings } from './connections';
import { pickFile } from './desktop';
import { emailPreview, EMAIL_FILE_MAX, fileMime, outgoingMail, type EmailFileBytes } from './email-compose';
import { createEmailFile, emailFileSent, emailNoteText, openEmailFile, saveEmailDocument } from './email-files';
import { askEmailAccept, askFileName, askMailboxMessage, pickVaultFile } from './email-modal';
import { renderEmailBody } from './email-body';
import {
	emailNoteLink,
	emailStamp,
	linkTarget,
	localPathProblem,
	markEmailDraft,
	markEmailSent,
	newEmailDocument,
	nextAttachmentName,
	putAttachment,
	readEmailNote,
	renderEmailDocument,
	replyEmail,
	splitAddresses,
	writeEmailDocument,
	type EmailAttachment,
	type EmailNote,
	type ReplyParty,
} from './email-note';
import { parseMailMessage } from './google-mail';
import { googleCall, googleResult } from './google-api';
import { MACHINE_KEY, machineName } from './machine';
import { pathInConfigDir } from './note-text';
import { decidePath } from './permissions';
import { deliverMail } from './service-act';
import { accountLabel, resolveServiceAccount, type ServiceAccount, type ServiceSession } from './service-account';
import { vaultBasePath } from './turn-context';

export interface EmailPlugin {
	app: App;
	settings: DecafSettings;
	saveSettings(): Promise<void>;
}

const busy = new Set<string>();
const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';

export async function createEmailNote(plugin: EmailPlugin): Promise<void> {
	const account = defaultMailbox(plugin);
	const file = await createEmailFile(plugin.app, newEmailDocument(account?.address || account?.name || ''));
	await openEmailFile(plugin.app, file);
}

export async function sendEmailNote(plugin: EmailPlugin, file: TFile): Promise<void> {
	await deliverNote(plugin, file, true);
}

export async function saveEmailDraftNote(plugin: EmailPlugin, file: TFile): Promise<void> {
	await deliverNote(plugin, file, false);
}

export async function replyToEmailFile(plugin: EmailPlugin, file: TFile, mode: 'reply' | 'reply-all' | 'forward'): Promise<void> {
	try {
		const parsed = readEmailNote(await emailNoteText(plugin.app, file));
		if ('error' in parsed) {
			new Notice(parsed.error);
			return;
		}
		const account = mailboxFor(plugin, parsed.note.account);
		if ('error' in account) {
			new Notice(account.error);
			return;
		}
		if (!parsed.note.id || !parsed.note.thread || !parsed.note.messageId) {
			new Notice('That email has no sent message to answer.');
			return;
		}
		const rendered = renderEmailBody(parsed.note.body);
		const party: ReplyParty = {
			id: parsed.note.id,
			thread: parsed.note.thread,
			messageId: parsed.note.messageId,
			references: parsed.note.references,
			from: account.address,
			replyTo: '',
			to: parsed.note.to,
			cc: parsed.note.cc,
			subject: parsed.note.subject,
			text: rendered.text,
			note: emailNoteLink(file.path),
		};
		await openReply(plugin, replyEmail(party, mode, parsed.note.account || account.address, account.address, mode === 'forward' ? parsed.note.attachments : {}));
	} catch (error) {
		new Notice(error instanceof Error ? error.message : 'Could not start that reply.');
	}
}

export async function replyToMailboxMessage(plugin: EmailPlugin, mode: 'reply' | 'reply-all' | 'forward'): Promise<void> {
	const accounts = signedInMail(plugin);
	if (accounts.length === 0) {
		new Notice('No mailbox is signed in. Add one under Mail and calendars in Decaf settings.');
		return;
	}
	const title = mode === 'forward' ? 'Forward a message' : mode === 'reply-all' ? 'Reply all to a message' : 'Reply to a message';
	const asked = await askMailboxMessage(plugin.app, title, accounts.map((account) => ({ id: account.id, label: accountLabel(account) })));
	if (!asked) return;
	const account = accounts.find((item) => item.id === asked.accountId) ?? accounts[0];
	if (!account) return;
	try {
		const got = await googleCall(account, persistSession(plugin, account), `${GMAIL}/messages/${encodeURIComponent(asked.messageId)}?format=full`);
		const failure = googleResult(got.status, got.body);
		if (failure) {
			new Notice(failure);
			return;
		}
		const parsed = parseMailMessage(got.body);
		if ('error' in parsed) {
			new Notice(parsed.error);
			return;
		}
		if (!parsed.threadId || !parsed.messageId) {
			new Notice('That message has no id to answer.');
			return;
		}
		const party: ReplyParty = {
			id: parsed.id,
			thread: parsed.threadId,
			messageId: parsed.messageId,
			references: parsed.references,
			from: parsed.from,
			replyTo: parsed.replyTo,
			to: splitAddresses(parsed.to),
			cc: splitAddresses(parsed.cc),
			subject: parsed.subject,
			text: parsed.text,
			note: null,
		};
		await openReply(plugin, replyEmail(party, mode, account.address || account.name, account.address, {}));
	} catch (error) {
		new Notice(error instanceof Error ? error.message : 'Could not read that message.');
	}
}

export async function attachVaultFile(plugin: EmailPlugin, file: TFile): Promise<void> {
	if (emailFileSent(plugin.app, file)) {
		new Notice('That email was already sent.');
		return;
	}
	const chosen = await pickVaultFile(plugin.app);
	if (!chosen || chosen.path === file.path) {
		if (chosen) new Notice('That file is the email note.');
		return;
	}
	await addAttachment(plugin, file, chosen.name, { kind: 'vault', link: emailNoteLink(chosen.path) });
}

export async function attachLocalFile(plugin: EmailPlugin, file: TFile): Promise<void> {
	if (emailFileSent(plugin.app, file)) {
		new Notice('That email was already sent.');
		return;
	}
	const picked = await pickFile();
	if (!picked.path) {
		if (picked.unavailable) new Notice('The file dialog is unavailable.');
		return;
	}
	const problem = localPathProblem(picked.path);
	if (problem) {
		new Notice(problem);
		return;
	}
	const machine = currentMachine(plugin.app);
	await addAttachment(plugin, file, path.basename(picked.path), { kind: 'paths', paths: { [machine]: picked.path } });
}

async function openReply(plugin: EmailPlugin, note: EmailNote): Promise<void> {
	const file = await createEmailFile(plugin.app, renderEmailDocument(note), note.subject);
	await openEmailFile(plugin.app, file);
}

async function addAttachment(plugin: EmailPlugin, file: TFile, filename: string, attachment: EmailAttachment): Promise<void> {
	try {
		const parsed = readEmailNote(await emailNoteText(plugin.app, file));
		if ('error' in parsed) {
			new Notice(parsed.error);
			return;
		}
		const initial = nextAttachmentName(filename, Object.keys(parsed.note.attachments));
		const named = await askFileName(plugin.app, initial);
		if (named === null) return;
		const updated = putAttachment(parsed.note, named.trim(), attachment, currentMachine(plugin.app));
		if ('error' in updated) {
			new Notice(updated.error);
			return;
		}
		await saveEmailDocument(plugin.app, file, writeEmailDocument(await emailNoteText(plugin.app, file), updated.note));
	} catch (error) {
		new Notice(error instanceof Error ? error.message : 'Could not add that file.');
	}
}

async function deliverNote(plugin: EmailPlugin, file: TFile, sending: boolean): Promise<void> {
	if (busy.has(file.path)) return;
	busy.add(file.path);
	try {
		const snapshot = await emailNoteText(plugin.app, file);
		const parsed = readEmailNote(snapshot);
		if ('error' in parsed) {
			new Notice(parsed.error);
			return;
		}
		if (parsed.note.status === 'sent') {
			new Notice('That email was already sent.');
			return;
		}
		const account = mailboxFor(plugin, parsed.note.account);
		if ('error' in account) {
			new Notice(account.error);
			return;
		}
		const planned = planFiles(plugin, file, parsed.note);
		if ('error' in planned) {
			new Notice(planned.error);
			return;
		}
		const rendered = renderEmailBody(parsed.note.body);
		const preview = emailPreview(
			parsed.note,
			rendered.text,
			account.signature,
			planned.files.filter((item) => !item.contentId).map((item) => ({ name: item.filename, path: item.display })),
		);
		const imageLines = planned.files.filter((item) => item.contentId).map((item) => `- ${item.filename}  ${item.display}`);
		const shown = imageLines.length > 0 ? `${preview}\n\nImages:\n${imageLines.join('\n')}` : preview;
		const accepted = await askEmailAccept(
			plugin.app,
			sending ? `Send mail from ${accountLabel(account)}` : `Save a draft in ${accountLabel(account)}`,
			shown,
			sending ? 'Send' : 'Save draft',
		);
		if (!accepted) return;
		const currentText = await emailNoteText(plugin.app, file);
		const current = readEmailNote(currentText);
		if ('error' in current) {
			new Notice(current.error);
			return;
		}
		if (current.note.status === 'sent') {
			new Notice('That email was already sent.');
			return;
		}
		const ready = planFiles(plugin, file, current.note);
		if ('error' in ready) {
			new Notice(ready.error);
			return;
		}
		const files: EmailFileBytes[] = [];
		for (const item of ready.files) {
			const bytes = await item.load();
			if (bytes.byteLength > EMAIL_FILE_MAX) {
				new Notice(`${item.filename} is over 10 MB.`);
				return;
			}
			files.push({ filename: item.filename, path: item.display, bytes, contentId: item.contentId, mime: item.mime });
		}
		const accountNow = mailboxFor(plugin, current.note.account);
		if ('error' in accountNow) {
			new Notice(accountNow.error);
			return;
		}
		const outgoing = outgoingMail(current.note, accountNow.address, accountNow.displayName, accountNow.signature, files, sending);
		if ('error' in outgoing) {
			new Notice(outgoing.error);
			return;
		}
		const receipt = await deliverMail(plugin.settings, accountNow.id, outgoing.message, sending, () => plugin.saveSettings());
		if (!sending && !receipt.draftId) {
			new Notice('Gmail did not return the draft.');
			return;
		}
		try {
			const latestText = await emailNoteText(plugin.app, file);
			const latest = readEmailNote(latestText);
			const base = 'error' in latest ? current.note : latest.note;
			const when = emailStamp(new Date());
			const marked = sending
				? markEmailSent(base, { id: receipt.messageId, thread: receipt.threadId, messageId: receipt.rfcMessageId, when })
				: markEmailDraft(base, receipt.draftId, when);
			const source = 'error' in latest ? currentText : latestText;
			await saveEmailDocument(plugin.app, file, writeEmailDocument(source, marked));
		} catch (error) {
			const detail = error instanceof Error ? error.message : 'The note could not store that.';
			new Notice(sending ? `Sent. ${detail}` : `Saved the draft. ${detail}`);
			return;
		}
		new Notice(sending ? 'Sent.' : 'Saved the draft.');
	} catch (error) {
		new Notice(error instanceof Error ? error.message : sending ? 'Could not send that email.' : 'Could not save that draft.');
	} finally {
		busy.delete(file.path);
	}
}

interface PlannedFile {
	filename: string;
	display: string;
	contentId?: string;
	mime?: string;
	load: () => Promise<Uint8Array>;
}

function planFiles(plugin: EmailPlugin, email: TFile, note: EmailNote): { files: PlannedFile[] } | { error: string } {
	const rendered = renderEmailBody(note.body);
	const files: PlannedFile[] = [];
	const seen = new Set<string>();
	for (const image of rendered.images) {
		const located = locateVault(plugin.app, image.target, email.path);
		if (!located) return { error: `${image.target} is missing.` };
		const checked = vaultPlan(plugin, email, located, image.alt || located.name);
		if ('error' in checked) return checked;
		seen.add(located.path);
		files.push({ ...checked, contentId: image.contentId, mime: fileMime(located.name) });
	}
	for (const [name, attachment] of Object.entries(note.attachments)) {
		const planned = attachment.kind === 'vault'
			? planVaultAttachment(plugin, email, name, attachment.link, seen)
			: planLocalAttachment(plugin, email, name, attachment.paths);
		if ('error' in planned) return planned;
		if (planned.file) files.push(planned.file);
	}
	for (const embed of rendered.embeds) {
		const located = locateVault(plugin.app, embed.target, email.path);
		if (!located) return { error: `${embed.filename} is missing.` };
		if (seen.has(located.path)) continue;
		const filename = nextAttachmentName(embed.filename, files.map((item) => item.filename));
		const checked = vaultPlan(plugin, email, located, filename);
		if ('error' in checked) return checked;
		seen.add(located.path);
		files.push(checked);
	}
	return { files };
}

function planVaultAttachment(plugin: EmailPlugin, email: TFile, name: string, link: string, seen: Set<string>): { file: PlannedFile | null } | { error: string } {
	const located = locateVault(plugin.app, link, email.path);
	if (!located) return { error: `${name} is missing.` };
	if (seen.has(located.path)) return { file: null };
	const checked = vaultPlan(plugin, email, located, name);
	if ('error' in checked) return checked;
	seen.add(located.path);
	return { file: checked };
}

function planLocalAttachment(plugin: EmailPlugin, email: TFile, name: string, paths: Record<string, string>): { file: PlannedFile | null } | { error: string } {
	const machine = currentMachine(plugin.app);
	const raw = paths[machine];
	if (!raw) return { error: `This computer has no path for ${name}.` };
	const problem = localPathProblem(raw);
	if (problem) return { error: problem };
	let facts: { real: string; size: number };
	try {
		const stat = statSync(raw);
		if (stat.isDirectory()) return { error: `${name} is a folder.` };
		facts = { real: realpathSync(raw), size: stat.size };
	} catch {
		return { error: `${name} is missing.` };
	}
	const refused = refusePath(plugin, email, path.resolve(raw), facts.real);
	if (refused) return { error: refused };
	if (facts.size > EMAIL_FILE_MAX) return { error: `${name} is over 10 MB.` };
	return {
		file: {
			filename: name,
			display: raw,
			mime: fileMime(name),
			load: async () => new Uint8Array(readFileSync(facts.real)),
		},
	};
}

function vaultPlan(plugin: EmailPlugin, email: TFile, file: TFile, filename: string): PlannedFile | { error: string } {
	if (pathInConfigDir(file.path, plugin.app.vault.configDir)) return { error: 'That path is inside the configuration folder.' };
	if (file.path === email.path) return { error: 'That file is the email note.' };
	const base = vaultBasePath(plugin.app);
	const absolute = base ? path.resolve(base, file.path) : file.path;
	let real = absolute;
	try {
		if (base) real = realpathSync(absolute);
	} catch {
		real = absolute;
	}
	const refused = refusePath(plugin, email, absolute, real);
	if (refused) return { error: refused };
	const size = file.stat.size;
	if (size > EMAIL_FILE_MAX) return { error: `${filename} is over 10 MB.` };
	return {
		filename,
		display: file.path,
		mime: fileMime(filename),
		load: async () => new Uint8Array(await plugin.app.vault.readBinary(file)),
	};
}

function refusePath(plugin: EmailPlugin, email: TFile, absolute: string, real: string): string | null {
	const base = vaultBasePath(plugin.app);
	const noteAbsolute = base ? path.resolve(base, email.path) : email.path;
	let noteReal = noteAbsolute;
	try {
		if (base) noteReal = realpathSync(noteAbsolute);
	} catch {
		noteReal = noteAbsolute;
	}
	if (real === noteReal || absolute === noteReal) return 'That file is the email note.';
	if (configPath(plugin.app, absolute) || configPath(plugin.app, real)) return 'That path is inside the configuration folder.';
	const roots = base ? [base] : [];
	if (decidePath(plugin.settings.permissions, absolute, roots) === 'deny') return 'Decaf denied that path.';
	if (decidePath(plugin.settings.permissions, real, roots) === 'deny') return 'Decaf denied that path.';
	return null;
}

function configPath(app: App, absolute: string): boolean {
	const base = vaultBasePath(app);
	if (!base) return false;
	const relative = path.relative(base, absolute);
	if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return false;
	return pathInConfigDir(relative.split(path.sep).join('/'), app.vault.configDir);
}

function locateVault(app: App, link: string, source: string): TFile | null {
	const target = linkTarget(link);
	if (!target) return null;
	const linked = app.metadataCache.getFirstLinkpathDest(target.replace(/\.md$/i, ''), source);
	if (linked) return linked;
	const exact = app.vault.getAbstractFileByPath(target);
	return exact instanceof TFile ? exact : null;
}

function mailboxFor(plugin: EmailPlugin, requested: string): ServiceAccount | { error: string } {
	return resolveServiceAccount(plugin.settings.services, requested.trim() || null, 'mail', plugin.settings.defaultServiceId);
}

function defaultMailbox(plugin: EmailPlugin): ServiceAccount | null {
	const resolved = resolveServiceAccount(plugin.settings.services, null, 'mail', plugin.settings.defaultServiceId);
	return 'error' in resolved ? null : resolved;
}

function signedInMail(plugin: EmailPlugin): ServiceAccount[] {
	return plugin.settings.services.filter((account) => account.session && account.mail);
}

function currentMachine(app: App): string {
	return machineName(app.loadLocalStorage(MACHINE_KEY));
}

function persistSession(plugin: EmailPlugin, account: ServiceAccount): (session: ServiceSession) => Promise<void> {
	return async (session) => {
		account.session = session;
		if (!account.address) account.address = session.email;
		await plugin.saveSettings();
	};
}
