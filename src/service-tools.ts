// Mail and calendar tool calls. A read returns text. A change becomes a
// preview and waits for Accept. Google is the first provider behind these names.

import { googleCall, googleResult } from './google-api';
import { formatEvent, formatEventList, formatFreeBusy, googleEventBody, machineTimeZone, nextDate, recurrenceRule } from './google-calendar';
import { formatMailList, formatMailMessage, mailMessageReady, mailPreview, parseMailList, parseMailMessage } from './google-mail';
import { queuedPreviewLead, ProposalGate } from './proposal-gate';
import {
	accountLabel,
	calendarLabel,
	parseAddressList,
	resolveCalendar,
	resolveServiceAccount,
	type CalendarAttendee,
	type CalendarEventType,
	type CalendarEventWrite,
	type CalendarReminder,
	type CalendarRsvp,
	type CalendarVisibility,
	type MailMessage,
	type ServiceAccount,
	type ServiceCalendar,
	type ServiceChange,
	type ServiceSession,
	type ServiceSettingsView,
	type ShareRole,
} from './service-account';
import { argFlag, argString, argStrings } from './tools';

const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me';
const CALENDAR = 'https://www.googleapis.com/calendar/v3';

export interface ServiceToolHost {
	settings: ServiceSettingsView;
	save: () => Promise<void>;
	onProposal: (proposal: ServiceChange) => number;
	proposals: ProposalGate;
}

export async function runServiceTool(name: string, args: Record<string, unknown>, host: ServiceToolHost): Promise<string> {
	try {
		if (name === 'mail_search') return await mailSearch(args, host);
		if (name === 'mail_read') return await mailRead(args, host);
		if (name === 'mail_send' || name === 'mail_draft') return await proposeMail(name, args, host);
		if (name === 'calendar_list') return calendarList(args, host);
		if (name === 'calendar_events') return await calendarEvents(args, host);
		if (name === 'calendar_read') return await calendarRead(args, host);
		if (name === 'calendar_instances') return await calendarInstances(args, host);
		if (name === 'calendar_freebusy') return await calendarFreeBusy(args, host);
		if (name === 'calendar_create_event') return await proposeEventCreate(args, host);
		if (name === 'calendar_update_event') return await proposeEventUpdate(args, host);
		if (name === 'calendar_delete_event') return await proposeEventDelete(args, host);
		if (name === 'calendar_move_event') return await proposeEventMove(args, host);
		if (name === 'calendar_create') return await proposeCalendarCreate(args, host);
		if (name === 'calendar_update') return await proposeCalendarUpdate(args, host);
		if (name === 'calendar_delete') return await proposeCalendarDelete(args, host);
		if (name === 'calendar_share') return await proposeCalendarShare(args, host);
		return `Unknown tool ${name}.`;
	} catch (error) {
		return error instanceof Error && error.message ? error.message : 'Could not reach Google.';
	}
}

function calendarList(args: Record<string, unknown>, host: ServiceToolHost): string {
	const account = accountFor(args, host, 'calendar');
	if ('error' in account) return account.error;
	const enabled = account.calendars.filter((calendar) => calendar.enabled);
	if (enabled.length === 0) return `No calendar is turned on for ${accountLabel(account)}.`;
	return enabled.slice(0, 40).map((calendar) => {
		const mark = calendar.id === account.defaultCalendarId ? ' default' : '';
		return `${calendarLabel(calendar)}  id: ${calendar.id}  ${calendar.access}${mark}`;
	}).join('\n');
}

async function mailSearch(args: Record<string, unknown>, host: ServiceToolHost): Promise<string> {
	const account = accountFor(args, host, 'mail');
	if ('error' in account) return account.error;
	const query = argString(args, 'query')?.trim() ?? '';
	const listed = await googleCall(account, saveSession(account, host), `${GMAIL}/messages?maxResults=20${query ? `&q=${encodeURIComponent(query)}` : ''}`);
	const failure = googleResult(listed.status, listed.body);
	if (failure) return failure;
	const rows: { id: string; from: string; date: string; subject: string; snippet: string }[] = [];
	for (const item of parseMailList(listed.body)) {
		const got = await googleCall(account, saveSession(account, host), `${GMAIL}/messages/${encodeURIComponent(item.id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`);
		if (googleResult(got.status, got.body)) continue;
		const parsed = parseMailMessage(got.body);
		if ('error' in parsed) continue;
		rows.push(parsed);
	}
	return formatMailList(rows);
}

async function mailRead(args: Record<string, unknown>, host: ServiceToolHost): Promise<string> {
	const account = accountFor(args, host, 'mail');
	if ('error' in account) return account.error;
	const id = argString(args, 'id')?.trim() ?? '';
	if (!id) return 'Pass id.';
	const got = await googleCall(account, saveSession(account, host), `${GMAIL}/messages/${encodeURIComponent(id)}?format=full`);
	const failure = googleResult(got.status, got.body);
	if (failure) return failure;
	const parsed = parseMailMessage(got.body);
	if ('error' in parsed) return parsed.error;
	return formatMailMessage(parsed);
}

async function proposeMail(name: string, args: Record<string, unknown>, host: ServiceToolHost): Promise<string> {
	const account = accountFor(args, host, 'mail');
	if ('error' in account) return account.error;
	const message = readMailMessage(args);
	if ('error' in message) return message.error;
	const ready = mailMessageReady(account.address, message);
	if (ready) return ready;
	const sending = name === 'mail_send';
	return queue(host, {
		kind: 'service',
		title: sending ? `Send mail from ${accountLabel(account)}` : `Save a draft in ${accountLabel(account)}`,
		preview: mailPreview(message),
		note: sending ? 'Accept sends this message. Undo does not unsend.' : 'Accept saves this draft. Undo does not delete it.',
		accountId: account.id,
		action: sending ? { op: 'mail-send', message } : { op: 'mail-draft', message },
	});
}

async function calendarEvents(args: Record<string, unknown>, host: ServiceToolHost): Promise<string> {
	const located = locateCalendar(args, host);
	if ('error' in located) return located.error;
	const range = readRange(args);
	if ('error' in range) return range.error;
	const query = argString(args, 'query')?.trim() ?? '';
	const url = `${CALENDAR}/calendars/${encodeURIComponent(located.calendar.id)}/events?maxResults=20&singleEvents=true&orderBy=startTime&timeMin=${encodeURIComponent(range.start)}&timeMax=${encodeURIComponent(range.end)}${query ? `&q=${encodeURIComponent(query)}` : ''}`;
	const got = await googleCall(located.account, saveSession(located.account, host), url);
	const failure = googleResult(got.status, got.body);
	if (failure) return failure;
	return formatEventList(calendarLabel(located.calendar), got.body);
}

async function calendarRead(args: Record<string, unknown>, host: ServiceToolHost): Promise<string> {
	const located = locateCalendar(args, host);
	if ('error' in located) return located.error;
	const event = argString(args, 'event')?.trim() ?? '';
	if (!event) return 'Pass event.';
	const got = await googleCall(located.account, saveSession(located.account, host), `${CALENDAR}/calendars/${encodeURIComponent(located.calendar.id)}/events/${encodeURIComponent(event)}`);
	const failure = googleResult(got.status, got.body);
	if (failure) return failure;
	const text = formatEvent(got.body);
	return typeof text === 'string' ? text : text.error;
}

async function calendarInstances(args: Record<string, unknown>, host: ServiceToolHost): Promise<string> {
	const located = locateCalendar(args, host);
	if ('error' in located) return located.error;
	const event = argString(args, 'event')?.trim() ?? '';
	if (!event) return 'Pass event.';
	const range = readRange(args);
	if ('error' in range) return range.error;
	const url = `${CALENDAR}/calendars/${encodeURIComponent(located.calendar.id)}/events/${encodeURIComponent(event)}/instances?maxResults=20&timeMin=${encodeURIComponent(range.start)}&timeMax=${encodeURIComponent(range.end)}`;
	const got = await googleCall(located.account, saveSession(located.account, host), url);
	const failure = googleResult(got.status, got.body);
	if (failure) return failure;
	return formatEventList(calendarLabel(located.calendar), got.body);
}

async function calendarFreeBusy(args: Record<string, unknown>, host: ServiceToolHost): Promise<string> {
	const account = accountFor(args, host, 'calendar');
	if ('error' in account) return account.error;
	const enabled = account.calendars.filter((calendar) => calendar.enabled).slice(0, 40);
	if (enabled.length === 0) return `No calendar is turned on for ${accountLabel(account)}.`;
	const range = readRange(args);
	if ('error' in range) return range.error;
	const got = await googleCall(account, saveSession(account, host), `${CALENDAR}/freeBusy`, 'POST', {
		timeMin: range.start,
		timeMax: range.end,
		items: enabled.map((calendar) => ({ id: calendar.id })),
	});
	const failure = googleResult(got.status, got.body);
	if (failure) return failure;
	const names = new Map(enabled.map((calendar) => [calendar.id, calendarLabel(calendar)]));
	return formatFreeBusy(got.body, names);
}

async function proposeEventCreate(args: Record<string, unknown>, host: ServiceToolHost): Promise<string> {
	const located = locateCalendar(args, host);
	if ('error' in located) return located.error;
	const event = readEventWrite(args, true);
	if ('error' in event) return event.error;
	const built = googleEventBody(event, 'create');
	if ('error' in built && typeof built.error === 'string') return built.error;
	const notify = notifyGuests(args, (event.attendees?.length ?? 0) > 0);
	return queue(host, {
		kind: 'service',
		title: `Create an event on ${calendarLabel(located.calendar)}`,
		preview: previewEvent(calendarLabel(located.calendar), event, notify, 'New event'),
		note: noticeNote(notify, 'Accept creates this event.'),
		accountId: located.account.id,
		action: { op: 'event-create', calendarId: located.calendar.id, event, notify },
	});
}

async function proposeEventUpdate(args: Record<string, unknown>, host: ServiceToolHost): Promise<string> {
	const located = locateCalendar(args, host);
	if ('error' in located) return located.error;
	const eventId = eventTarget(args);
	if (typeof eventId !== 'string') return eventId.error;
	const event = readEventWrite(args, false);
	if ('error' in event) return event.error;
	if (!eventHasChange(event)) return 'Pass a change.';
	const built = googleEventBody(event, 'update');
	if ('error' in built && typeof built.error === 'string') return built.error;
	const guests = (event.attendees?.length ?? 0) > 0 || event.rsvp !== undefined || event.start !== undefined;
	const notify = notifyGuests(args, guests);
	const series = (argString(args, 'scope')?.trim().toLowerCase() ?? 'instance') === 'series';
	return queue(host, {
		kind: 'service',
		title: `${series ? 'Update the series' : 'Update an event'} on ${calendarLabel(located.calendar)}`,
		preview: previewEvent(calendarLabel(located.calendar), event, notify, series ? 'Whole series' : 'This occurrence'),
		note: noticeNote(notify, 'Accept updates this event.'),
		accountId: located.account.id,
		action: { op: 'event-update', calendarId: located.calendar.id, eventId, event, notify },
	});
}

async function proposeEventDelete(args: Record<string, unknown>, host: ServiceToolHost): Promise<string> {
	const located = locateCalendar(args, host);
	if ('error' in located) return located.error;
	const eventId = eventTarget(args);
	if (typeof eventId !== 'string') return eventId.error;
	const notify = notifyGuests(args, true);
	const series = (argString(args, 'scope')?.trim().toLowerCase() ?? 'instance') === 'series';
	return queue(host, {
		kind: 'service',
		title: `${series ? 'Cancel the series' : 'Cancel an event'} on ${calendarLabel(located.calendar)}`,
		preview: `Calendar: ${calendarLabel(located.calendar)}\nEvent: ${eventId}\n${series ? 'Whole series' : 'This occurrence'}\n${notify ? 'Guests will be emailed.' : 'Guests are not emailed.'}`,
		note: noticeNote(notify, 'Accept cancels this event. Undo does not restore it.'),
		accountId: located.account.id,
		action: { op: 'event-delete', calendarId: located.calendar.id, eventId, notify },
	});
}

async function proposeEventMove(args: Record<string, unknown>, host: ServiceToolHost): Promise<string> {
	const located = locateCalendar(args, host);
	if ('error' in located) return located.error;
	const eventId = argString(args, 'event')?.trim() ?? '';
	if (!eventId) return 'Pass event.';
	const destination = resolveCalendar(located.account, argString(args, 'to'));
	if ('error' in destination) return destination.error;
	const notify = notifyGuests(args, true);
	return queue(host, {
		kind: 'service',
		title: `Move an event to ${calendarLabel(destination)}`,
		preview: `From: ${calendarLabel(located.calendar)}\nTo: ${calendarLabel(destination)}\nEvent: ${eventId}\n${notify ? 'Guests will be emailed.' : 'Guests are not emailed.'}`,
		note: noticeNote(notify, 'Accept moves this event.'),
		accountId: located.account.id,
		action: { op: 'event-move', calendarId: located.calendar.id, eventId, destinationId: destination.id, notify },
	});
}

async function proposeCalendarCreate(args: Record<string, unknown>, host: ServiceToolHost): Promise<string> {
	const account = accountFor(args, host, 'calendar');
	if ('error' in account) return account.error;
	const name = argString(args, 'name')?.trim() ?? '';
	if (!name || /[\r\n]/.test(name)) return 'Pass a calendar name on one line.';
	const timeZone = argString(args, 'time_zone')?.trim() || machineTimeZone();
	return queue(host, {
		kind: 'service',
		title: `Create a calendar on ${accountLabel(account)}`,
		preview: `Name: ${name}\nTime zone: ${timeZone}`,
		note: 'Accept creates this calendar and turns it on. Undo does not remove it.',
		accountId: account.id,
		action: { op: 'calendar-create', name, timeZone },
	});
}

async function proposeCalendarUpdate(args: Record<string, unknown>, host: ServiceToolHost): Promise<string> {
	const located = locateCalendar(args, host);
	if ('error' in located) return located.error;
	const name = argString(args, 'name')?.trim() ?? '';
	const color = argString(args, 'color')?.trim() ?? '';
	if (!name && !color) return 'Pass a name or a color.';
	if (name && /[\r\n]/.test(name)) return 'Pass a calendar name on one line.';
	if (color && !/^\d{1,2}$/.test(color)) return 'Pass a color id, such as 1.';
	return queue(host, {
		kind: 'service',
		title: `Update ${calendarLabel(located.calendar)}`,
		preview: [name ? `Name: ${name}` : '', color ? `Color: ${color}` : ''].filter((line) => line.length > 0).join('\n'),
		note: 'Accept updates this calendar.',
		accountId: located.account.id,
		action: { op: 'calendar-update', calendarId: located.calendar.id, name: name || null, colorId: color || null },
	});
}

async function proposeCalendarDelete(args: Record<string, unknown>, host: ServiceToolHost): Promise<string> {
	const located = locateCalendar(args, host);
	if ('error' in located) return located.error;
	const unsubscribe = argFlag(args, 'unsubscribe', false) || located.calendar.access !== 'owner';
	const mode = unsubscribe ? 'unsubscribe' : 'delete';
	return queue(host, {
		kind: 'service',
		title: mode === 'delete' ? `Delete ${calendarLabel(located.calendar)}` : `Unsubscribe from ${calendarLabel(located.calendar)}`,
		preview: mode === 'delete'
			? `${calendarLabel(located.calendar)} is deleted, including its events.`
			: `${calendarLabel(located.calendar)} is removed from ${accountLabel(located.account)}. The calendar stays for its owner.`,
		note: 'Accept removes this calendar. Undo does not bring it back.',
		accountId: located.account.id,
		action: { op: 'calendar-remove', calendarId: located.calendar.id, mode },
	});
}

async function proposeCalendarShare(args: Record<string, unknown>, host: ServiceToolHost): Promise<string> {
	const located = locateCalendar(args, host);
	if ('error' in located) return located.error;
	const email = argString(args, 'email')?.trim() ?? '';
	const parsed = parseAddressList(email);
	if ('error' in parsed) return parsed.error;
	const address = parsed[0];
	if (!address || parsed.length !== 1) return 'Pass one email address.';
	const role = shareArg(argString(args, 'role'));
	if (typeof role !== 'string') return role.error;
	const label = role === 'see' ? 'see free and busy' : role === 'edit' ? 'edit' : 'see details';
	return queue(host, {
		kind: 'service',
		title: `Share ${calendarLabel(located.calendar)}`,
		preview: `${address} can ${label}.`,
		note: 'Accept shares this calendar. Undo does not remove the share.',
		accountId: located.account.id,
		action: { op: 'calendar-share', calendarId: located.calendar.id, email: address, role },
	});
}

function accountFor(args: Record<string, unknown>, host: ServiceToolHost, kind: 'mail' | 'calendar'): ServiceAccount | { error: string } {
	return resolveServiceAccount(host.settings.services, argString(args, 'account'), kind, host.settings.defaultServiceId);
}

function locateCalendar(args: Record<string, unknown>, host: ServiceToolHost): { account: ServiceAccount; calendar: ServiceCalendar } | { error: string } {
	const account = accountFor(args, host, 'calendar');
	if ('error' in account) return account;
	const calendar = resolveCalendar(account, argString(args, 'calendar'));
	if ('error' in calendar) return calendar;
	return { account, calendar };
}

async function queue(host: ServiceToolHost, change: ServiceChange): Promise<string> {
	return host.proposals.run(() => {
		const behind = host.onProposal(change);
		return `${queuedPreviewLead(behind)}${change.title}. Waiting for Accept.`;
	});
}

function saveSession(account: ServiceAccount, host: ServiceToolHost): (session: ServiceSession) => Promise<void> {
	return async (session) => {
		account.session = session;
		if (!account.address) account.address = session.email;
		await host.save();
	};
}

function readMailMessage(args: Record<string, unknown>): MailMessage | { error: string } {
	const to = parseAddressList(argString(args, 'to') ?? '');
	if ('error' in to) return to;
	const ccRaw = argString(args, 'cc');
	const cc = ccRaw && ccRaw.trim() ? parseAddressList(ccRaw) : [];
	if ('error' in cc) return cc;
	const subject = argString(args, 'subject')?.trim() ?? '';
	const text = argString(args, 'text') ?? '';
	return { to, cc, subject, text };
}

function readEventWrite(args: Record<string, unknown>, creating: boolean): CalendarEventWrite | { error: string } {
	const event: CalendarEventWrite = {};
	const summary = argString(args, 'summary');
	if (summary !== null) event.summary = summary.trim();
	else if (creating) return { error: 'Pass a title.' };
	const description = argString(args, 'description');
	if (description !== null) event.description = description;
	const location = argString(args, 'location');
	if (location !== null) event.location = location.trim();
	const start = argString(args, 'start')?.trim();
	const end = argString(args, 'end')?.trim();
	if (start) event.start = start;
	if (end) event.end = end;
	if (args.all_day !== undefined) event.allDay = argFlag(args, 'all_day', false);
	const zone = argString(args, 'time_zone')?.trim();
	if (zone) event.timeZone = zone;
	const recurrence = argString(args, 'recurrence');
	if (recurrence !== null) {
		const rule = recurrenceRule(recurrence);
		if (typeof rule !== 'string') return rule;
		event.recurrence = rule;
	}
	if (args.attendees !== undefined) {
		const guests = readGuests(args);
		if ('error' in guests) return guests;
		event.attendees = guests;
	}
	if (args.busy !== undefined) event.busy = argFlag(args, 'busy', true);
	const visibility = argString(args, 'visibility');
	if (visibility !== null) {
		const parsed = visibilityArg(visibility);
		if (typeof parsed !== 'string') return parsed;
		event.visibility = parsed;
	}
	const color = argString(args, 'color')?.trim();
	if (color) {
		if (!/^\d{1,2}$/.test(color)) return { error: 'Pass a color id, such as 1.' };
		event.colorId = color;
	}
	if (args.meet !== undefined) event.meet = argFlag(args, 'meet', false);
	const kind = argString(args, 'event_type');
	if (kind !== null) {
		const parsed = eventTypeArg(kind);
		if (typeof parsed !== 'string') return parsed;
		event.eventType = parsed;
	}
	if (args.reminders !== undefined) {
		const reminders = readReminders(args);
		if ('error' in reminders) return reminders;
		event.reminders = reminders;
	}
	const rsvp = argString(args, 'rsvp');
	if (rsvp !== null) {
		const parsed = rsvpArg(rsvp);
		if (typeof parsed !== 'string') return parsed;
		event.rsvp = parsed;
	}
	return event;
}

function readGuests(args: Record<string, unknown>): CalendarAttendee[] | { error: string } {
	const list = argStrings(args, 'attendees');
	if (!list) return { error: 'Pass attendees as a list of addresses.' };
	const guests: CalendarAttendee[] = [];
	for (const raw of list) {
		const optional = /\s+optional$/i.test(raw.trim());
		const email = raw.trim().replace(/\s+optional$/i, '');
		const parsed = parseAddressList(email);
		if ('error' in parsed) return parsed;
		const address = parsed[0];
		if (!address || parsed.length !== 1) return { error: 'Pass one address for each guest.' };
		guests.push({ email: address, optional });
	}
	if (guests.length > 40) return { error: 'Pass at most 40 guests.' };
	return guests;
}

function readReminders(args: Record<string, unknown>): CalendarReminder[] | { error: string } {
	const value = args.reminders;
	if (!Array.isArray(value)) return { error: 'Pass reminders as a list.' };
	const reminders: CalendarReminder[] = [];
	for (const entry of value) {
		if (!entry || typeof entry !== 'object') return { error: 'A reminder needs a method and minutes.' };
		const record = entry as Record<string, unknown>;
		const method = record.method === 'email' || record.method === 'popup' ? record.method : null;
		const minutes = typeof record.minutes === 'number' ? record.minutes : Number(record.minutes);
		if (!method || !Number.isInteger(minutes) || minutes < 0 || minutes > 40320) return { error: 'A reminder uses popup or email, and minutes from 0 to 40320.' };
		reminders.push({ method, minutes });
		if (reminders.length > 5) return { error: 'Pass at most 5 reminders.' };
	}
	return reminders;
}

function readRange(args: Record<string, unknown>): { start: string; end: string } | { error: string } {
	const start = argString(args, 'start')?.trim() ?? '';
	const end = argString(args, 'end')?.trim() ?? '';
	const startBound = rangeBound(start, 'start');
	if (typeof startBound !== 'string') return startBound;
	const endBound = rangeBound(end, 'end');
	if (typeof endBound !== 'string') return endBound;
	return { start: startBound, end: endBound };
}

function rangeBound(value: string, edge: 'start' | 'end'): string | { error: string } {
	if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
		const date = edge === 'end' ? nextDate(value) : value;
		const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
		if (!match) return { error: 'Pass a date or a time.' };
		return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3])).toISOString();
	}
	const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?(Z|[+-]\d{2}:\d{2})?$/.exec(value);
	if (!match) return { error: 'Pass a date or a time, such as 2026-12-17 or 2026-12-17T15:00:00.' };
	if (match[7]) return value;
	return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), Number(match[4]), Number(match[5]), Number(match[6] ?? 0)).toISOString();
}

function eventTarget(args: Record<string, unknown>): string | { error: string } {
	const event = argString(args, 'event')?.trim() ?? '';
	if (!event) return { error: 'Pass event.' };
	const scope = argString(args, 'scope')?.trim().toLowerCase() ?? 'instance';
	if (scope !== 'instance' && scope !== 'series') return { error: 'Pass scope instance or series.' };
	if (scope === 'series') return argString(args, 'series')?.trim() || event;
	return event;
}

function eventHasChange(event: CalendarEventWrite): boolean {
	return Object.values(event).some((value) => value !== undefined);
}

function notifyGuests(args: Record<string, unknown>, fallback: boolean): boolean {
	if (args.notify === undefined) return fallback;
	return argFlag(args, 'notify', fallback);
}

function noticeNote(notify: boolean, lead: string): string {
	return `${lead} ${notify ? 'Guests will be emailed. Undo does not take back that mail.' : 'Guests are not emailed.'}`;
}

function previewEvent(calendarName: string, event: CalendarEventWrite, notify: boolean, verb: string): string {
	const lines = [`Calendar: ${calendarName}`, verb];
	if (event.summary) lines.push(`Title: ${event.summary}`);
	if (event.start || event.end) lines.push(`When: ${event.start ?? ''}–${event.end ?? ''}${event.allDay ? ' all day' : ''}${event.timeZone ? ` ${event.timeZone}` : ''}`);
	if (event.location) lines.push(`Where: ${event.location}`);
	if (event.description) lines.push('', event.description);
	if (event.recurrence) lines.push(`Repeats: ${event.recurrence}`);
	if (event.attendees) lines.push(`Guests: ${event.attendees.map((guest) => guest.optional ? `${guest.email} optional` : guest.email).join(', ') || '(none)'}`);
	if (event.rsvp) lines.push(`Reply: ${event.rsvp}`);
	if (event.meet) lines.push('Meet: yes');
	if (event.eventType && event.eventType !== 'default') lines.push(`Kind: ${event.eventType}`);
	if (event.busy === false) lines.push('Busy: free');
	lines.push(notify ? 'Guests will be emailed.' : 'Guests are not emailed.');
	return lines.join('\n');
}

function visibilityArg(value: string): CalendarVisibility | { error: string } {
	const text = value.trim().toLowerCase();
	if (text === 'default' || text === 'public' || text === 'private') return text;
	return { error: 'Pass visibility default, public, or private.' };
}

function eventTypeArg(value: string): CalendarEventType | { error: string } {
	const text = value.trim();
	if (text === 'default' || text === 'outOfOffice' || text === 'focusTime' || text === 'workingLocation') return text;
	return { error: 'Pass event_type default, outOfOffice, focusTime, or workingLocation.' };
}

function rsvpArg(value: string): CalendarRsvp | { error: string } {
	const text = value.trim().toLowerCase();
	if (text === 'accepted' || text === 'declined' || text === 'tentative') return text;
	return { error: 'Pass rsvp accepted, declined, or tentative.' };
}

function shareArg(value: string | null): ShareRole | { error: string } {
	const text = value?.trim().toLowerCase() ?? '';
	if (text === 'see' || text === 'details' || text === 'edit') return text;
	return { error: 'Pass role see, details, or edit.' };
}
