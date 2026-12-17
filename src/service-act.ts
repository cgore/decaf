// Accept for mail and calendar. Google is the first provider. The preview
// already told the user whether guests are emailed. Undo does not unsend.

import { googleCall, googleResult } from './google-api';
import { base64url } from './google-auth';
import { googleEventBody, parseCalendarList, shareRole } from './google-calendar';
import { mailRaw, parseMailMessage } from './google-mail';
import {
	accountLabel,
	asRecord,
	calendarLabel,
	keepDefaultCalendar,
	mergeCalendars,
	type CalendarRsvp,
	type MailMessage,
	type ServiceAccount,
	type ServiceChange,
	type ServiceSession,
	type ServiceSettingsView,
} from './service-account';

const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';
const CALENDAR = 'https://www.googleapis.com/calendar/v3';

export interface MailReceipt {
	draftId: string;
	messageId: string;
	threadId: string;
	rfcMessageId: string;
}

export async function deliverMail(settings: ServiceSettingsView, accountId: string, message: MailMessage, sending: boolean, save: () => Promise<void>): Promise<MailReceipt> {
	const account = accountById(settings, accountId);
	if (!account.mail) throw new Error(`Mail is off for ${accountLabel(account)}.`);
	const persist = saveSession(account, save);
	const raw = base64url(new TextEncoder().encode(mailRaw(account.address, message, account.displayName ?? '')));
	const threadId = message.threadId?.trim() ?? '';
	const payload: Record<string, unknown> = { raw };
	if (threadId) payload.threadId = threadId;
	if (sending) {
		const sent = asRecord(await call(account, persist, `${GMAIL}/messages/send`, 'POST', payload));
		const id = text(sent?.id);
		const thread = text(sent?.threadId) || threadId;
		let rfc = '';
		if (id) {
			try {
				const meta = await call(account, persist, `${GMAIL}/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=Message-ID`);
				const parsed = parseMailMessage(meta);
				if (!('error' in parsed)) rfc = parsed.messageId;
			} catch {
				rfc = '';
			}
		}
		return { draftId: '', messageId: id, threadId: thread, rfcMessageId: rfc };
	}
	const existing = message.draftId?.trim() ?? '';
	let record: Record<string, unknown> | null;
	if (existing) {
		const response = await googleCall(account, persist, `${GMAIL}/drafts/${encodeURIComponent(existing)}`, 'PUT', { id: existing, message: payload });
		if (response.status === 404) record = asRecord(await call(account, persist, `${GMAIL}/drafts`, 'POST', { message: payload }));
		else {
			const failure = googleResult(response.status, response.body);
			if (failure) throw new Error(failure);
			record = asRecord(response.body);
		}
	} else record = asRecord(await call(account, persist, `${GMAIL}/drafts`, 'POST', { message: payload }));
	const stored = asRecord(record?.message);
	return {
		draftId: text(record?.id),
		messageId: text(stored?.id),
		threadId: text(stored?.threadId) || threadId,
		rfcMessageId: '',
	};
}

export async function applyServiceChange(settings: ServiceSettingsView, change: ServiceChange, save: () => Promise<void>): Promise<void> {
	const account = accountFor(settings, change);
	const persist = saveSession(account, save);
	const action = change.action;
	if (action.op === 'mail-send' || action.op === 'mail-draft') {
		await deliverMail(settings, change.accountId, action.message, action.op === 'mail-send', save);
		return;
	}
	if (!account.calendar) throw new Error(`Calendar is off for ${accountLabel(account)}.`);
	if (action.op === 'event-create') {
		requireCalendar(account, action.calendarId);
		const body = eventBody(action.event, 'create');
		await call(account, persist, eventUrl(action.calendarId, '', action.notify, action.event.meet === true), 'POST', body);
		return;
	}
	if (action.op === 'event-update') {
		requireCalendar(account, action.calendarId);
		const body = eventBody(action.event, 'update');
		if (action.event.rsvp) body.attendees = await rsvpAttendees(account, persist, action.calendarId, action.eventId, action.event, action.event.rsvp);
		await call(account, persist, eventUrl(action.calendarId, `/${encodeURIComponent(action.eventId)}`, action.notify, action.event.meet === true), 'PATCH', body);
		return;
	}
	if (action.op === 'event-delete') {
		requireCalendar(account, action.calendarId);
		await call(account, persist, eventUrl(action.calendarId, `/${encodeURIComponent(action.eventId)}`, action.notify, false), 'DELETE');
		return;
	}
	if (action.op === 'event-move') {
		requireCalendar(account, action.calendarId);
		requireCalendar(account, action.destinationId);
		const send = action.notify ? 'all' : 'none';
		await call(account, persist, `${CALENDAR}/calendars/${encodeURIComponent(action.calendarId)}/events/${encodeURIComponent(action.eventId)}/move?destination=${encodeURIComponent(action.destinationId)}&sendUpdates=${send}`, 'POST');
		return;
	}
	if (action.op === 'calendar-create') {
		const created = await call(account, persist, `${CALENDAR}/calendars`, 'POST', { summary: action.name, timeZone: action.timeZone });
		const id = text(asRecord(created)?.id);
		if (!id) throw new Error('Google Calendar did not return the new calendar.');
		await refreshGoogleCalendars(account, save, { id, name: action.name });
		return;
	}
	if (action.op === 'calendar-update') {
		requireCalendar(account, action.calendarId);
		if (action.name) await call(account, persist, `${CALENDAR}/calendars/${encodeURIComponent(action.calendarId)}`, 'PATCH', { summary: action.name });
		if (action.colorId) await call(account, persist, `${CALENDAR}/users/me/calendarList/${encodeURIComponent(action.calendarId)}`, 'PATCH', { colorId: action.colorId });
		await refreshGoogleCalendars(account, save);
		return;
	}
	if (action.op === 'calendar-remove') {
		requireCalendar(account, action.calendarId);
		const path = action.mode === 'delete'
			? `${CALENDAR}/calendars/${encodeURIComponent(action.calendarId)}`
			: `${CALENDAR}/users/me/calendarList/${encodeURIComponent(action.calendarId)}`;
		await call(account, persist, path, 'DELETE');
		await refreshGoogleCalendars(account, save);
		return;
	}
	requireCalendar(account, action.calendarId);
	await call(account, persist, `${CALENDAR}/calendars/${encodeURIComponent(action.calendarId)}/acl`, 'POST', {
		role: shareRole(action.role),
		scope: { type: 'user', value: action.email },
	});
}

export async function refreshGoogleCalendars(account: ServiceAccount, save: () => Promise<void>, enable?: { id: string; name: string }): Promise<void> {
	if (!googleAccount(account)) throw new Error('That provider is not connected yet.');
	const incoming = await fetchCalendarList(account, saveSession(account, save));
	account.calendars = mergeCalendars(account.calendars, incoming);
	if (enable?.id) {
		const created = account.calendars.find((calendar) => calendar.id === enable.id);
		if (created) created.enabled = true;
		else account.calendars.push({ id: enable.id, name: enable.name || enable.id, primary: false, access: 'owner', enabled: true });
	}
	account.defaultCalendarId = keepDefaultCalendar(account);
	await save();
}

async function fetchCalendarList(account: ServiceAccount, save: (session: ServiceSession) => Promise<void>) {
	const items: unknown[] = [];
	let page = '';
	for (let step = 0; step < 10 && items.length < 200; step += 1) {
		const suffix = page ? `&pageToken=${encodeURIComponent(page)}` : '';
		const body = await call(account, save, `${CALENDAR}/users/me/calendarList?maxResults=200${suffix}`);
		const record = asRecord(body);
		const batch = record?.items;
		if (isUnknownList(batch)) items.push(...batch);
		page = text(record?.nextPageToken);
		if (!page) break;
	}
	return parseCalendarList({ items });
}

async function rsvpAttendees(
	account: ServiceAccount,
	save: (session: ServiceSession) => Promise<void>,
	calendarId: string,
	eventId: string,
	event: { attendees?: { email: string; optional: boolean }[] },
	rsvp: CalendarRsvp,
): Promise<Record<string, unknown>[]> {
	let attendees: Record<string, unknown>[];
	if (event.attendees) {
		attendees = event.attendees.map((guest) => ({ email: guest.email, optional: guest.optional }));
	} else {
		const body = await call(account, save, `${CALENDAR}/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`);
		const existing = asRecord(body)?.attendees;
		attendees = [];
		if (Array.isArray(existing)) {
			for (const entry of existing) {
				const record = asRecord(entry);
				if (record) attendees.push(record);
			}
		}
	}
	const address = account.address.trim().toLowerCase();
	let found = false;
	const next = attendees.map((guest) => {
		const email = text(guest.email).toLowerCase();
		if (!address || email !== address) return guest;
		found = true;
		return { ...guest, responseStatus: rsvp };
	});
	if (!found) throw new Error('This account is not a guest on that event.');
	return next;
}

function eventBody(event: Parameters<typeof googleEventBody>[0], mode: 'create' | 'update'): Record<string, unknown> {
	const body = googleEventBody(event, mode);
	if ('error' in body && typeof body.error === 'string') throw new Error(body.error);
	return body;
}

function eventUrl(calendarId: string, suffix: string, notify: boolean, meet: boolean): string {
	const params = new URLSearchParams({ sendUpdates: notify ? 'all' : 'none' });
	if (meet) params.set('conferenceDataVersion', '1');
	return `${CALENDAR}/calendars/${encodeURIComponent(calendarId)}/events${suffix}?${params.toString()}`;
}

async function call(account: ServiceAccount, save: (session: ServiceSession) => Promise<void>, url: string, method = 'GET', body?: unknown): Promise<unknown> {
	const response = await googleCall(account, save, url, method, body);
	const failure = googleResult(response.status, response.body);
	if (failure) throw new Error(failure);
	return response.body;
}

function accountFor(settings: ServiceSettingsView, change: ServiceChange): ServiceAccount {
	return accountById(settings, change.accountId);
}

function accountById(settings: ServiceSettingsView, accountId: string): ServiceAccount {
	const account = settings.services.find((item) => item.id === accountId);
	if (!account) throw new Error('That account is gone.');
	if (!googleAccount(account)) throw new Error('That provider is not connected yet.');
	if (!account.session) throw new Error(`${accountLabel(account)} is not signed in.`);
	return account;
}

function requireCalendar(account: ServiceAccount, id: string): void {
	const calendar = account.calendars.find((item) => item.id === id);
	if (!calendar) throw new Error('That calendar is gone. Refresh calendars in Decaf settings.');
	if (!calendar.enabled) throw new Error(`${calendarLabel(calendar)} is turned off for ${accountLabel(account)}.`);
}

function saveSession(account: ServiceAccount, save: () => Promise<void>): (session: ServiceSession) => Promise<void> {
	return async (session) => {
		account.session = session;
		if (!account.address) account.address = session.email;
		await save();
	};
}

function googleAccount(account: ServiceAccount): boolean {
	const provider: string = account.provider;
	return provider === 'google';
}

function text(value: unknown): string {
	return typeof value === 'string' ? value.trim() : '';
}

function isUnknownList(value: unknown): value is readonly unknown[] {
	return Array.isArray(value);
}
