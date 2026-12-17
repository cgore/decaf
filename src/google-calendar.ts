// Google Calendar bodies and the text Decaf shows for them. The event shape
// stays provider-neutral in service-account.ts. This file speaks Google's API.

import { asRecord, type CalendarAccess, type CalendarEventWrite, type ServiceCalendar, type ShareRole } from './service-account';

const LIST_LIMIT = 20;

export function parseCalendarList(body: unknown): ServiceCalendar[] {
	const items = asRecord(body)?.items;
	if (!Array.isArray(items)) return [];
	const calendars: ServiceCalendar[] = [];
	const seen = new Set<string>();
	for (const entry of items) {
		if (calendars.length >= 200) break;
		const record = asRecord(entry);
		const id = text(record?.id);
		if (!record || !id || seen.has(id)) continue;
		seen.add(id);
		calendars.push({
			id,
			name: text(record.summary) || id,
			primary: record.primary === true,
			access: accessRole(text(record.accessRole)),
			enabled: false,
		});
	}
	return calendars;
}

export function googleEventBody(event: CalendarEventWrite, mode: 'create' | 'update'): Record<string, unknown> | { error: string } {
	const body: Record<string, unknown> = {};
	if (event.summary !== undefined) body.summary = event.summary;
	if (event.description !== undefined) body.description = event.description;
	if (event.location !== undefined) body.location = event.location;
	if (event.eventType && event.eventType !== 'default') body.eventType = event.eventType;
	if (event.visibility) body.visibility = event.visibility;
	if (event.colorId) body.colorId = event.colorId;
	if (event.busy !== undefined) body.transparency = event.busy ? 'opaque' : 'transparent';
	if (event.recurrence) body.recurrence = [event.recurrence];
	if (event.attendees) body.attendees = event.attendees.map((guest) => ({ email: guest.email, optional: guest.optional }));
	if (event.reminders) {
		body.reminders = event.reminders.length === 0
			? { useDefault: true }
			: { useDefault: false, overrides: event.reminders.map((item) => ({ method: item.method, minutes: item.minutes })) };
	}
	const when = eventWhen(event);
	if ('error' in when) return when;
	Object.assign(body, when);
	if (event.meet) {
		body.conferenceData = {
			createRequest: {
				requestId: `decaf-${Date.now()}`,
				conferenceSolutionKey: { type: 'hangoutsMeet' },
			},
		};
	}
	if (event.eventType === 'workingLocation' && event.location !== undefined) {
		const place = event.location.trim().toLowerCase();
		body.workingLocationProperties = place === 'home' || place === 'office'
			? { type: place }
			: { type: 'custom', customLocation: { label: event.location } };
	}
	if (mode === 'create' && typeof body.summary !== 'string') return { error: 'Pass a title.' };
	if (mode === 'create' && !body.start) return { error: 'Pass a start and an end.' };
	return body;
}

export function formatEventList(calendarName: string, body: unknown): string {
	const items = eventItems(body);
	if (items.length === 0) return `${calendarName}: no events.`;
	const lines = items.map(formatEventLine);
	return `${calendarName}\n${lines.join('\n')}`;
}

export function formatEvent(body: unknown): string | { error: string } {
	const record = asRecord(body);
	if (!record || !text(record.id)) return { error: 'Google Calendar returned an empty event.' };
	const lines = [formatEventLine(record)];
	const description = text(record.description);
	const where = text(record.location);
	if (where) lines.push(`Where: ${where}`);
	const guests = attendeeText(record.attendees);
	if (guests) lines.push(`Guests: ${guests}`);
	const meet = meetLink(record);
	if (meet) lines.push(`Meet: ${meet}`);
	const series = text(record.recurringEventId);
	if (series) lines.push(`Series: ${series}`);
	const recurrence = Array.isArray(record.recurrence) ? record.recurrence.filter((item) => typeof item === 'string').join('; ') : '';
	if (recurrence) lines.push(`Repeats: ${recurrence}`);
	if (description) lines.push('', description);
	return lines.join('\n');
}

export function formatFreeBusy(body: unknown, names: ReadonlyMap<string, string>): string {
	const calendars = asRecord(asRecord(body)?.calendars);
	if (!calendars) return 'No free or busy times.';
	const lines: string[] = [];
	for (const [id, value] of Object.entries(calendars)) {
		const name = names.get(id) ?? id;
		const busy = asRecord(value)?.busy;
		if (!Array.isArray(busy) || busy.length === 0) {
			lines.push(`${name}: free`);
			continue;
		}
		const spans = busy.slice(0, LIST_LIMIT).map((item) => {
			const record = asRecord(item);
			return `${stamp(text(record?.start))}–${stamp(text(record?.end))}`;
		});
		lines.push(`${name}: busy ${spans.join(', ')}`);
	}
	return lines.join('\n') || 'No free or busy times.';
}

export function shareRole(role: ShareRole): 'freeBusyReader' | 'reader' | 'writer' {
	if (role === 'see') return 'freeBusyReader';
	if (role === 'edit') return 'writer';
	return 'reader';
}

export function recurrenceRule(value: string): string | { error: string } {
	const textValue = value.trim();
	if (!textValue) return { error: 'Pass a repeat rule, such as FREQ=WEEKLY.' };
	if (/[\r\n]/.test(textValue)) return { error: 'A repeat rule stays on one line.' };
	if (/^RRULE:/i.test(textValue)) return textValue.replace(/^rrule:/i, 'RRULE:');
	if (/^FREQ=/i.test(textValue)) return `RRULE:${textValue}`;
	return { error: 'A repeat rule starts with FREQ= or RRULE:.' };
}

export function nextDate(isoDate: string): string {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
	if (!match) return isoDate;
	const year = Number(match[1]);
	const month = Number(match[2]);
	const day = Number(match[3]);
	const date = new Date(Date.UTC(year, month - 1, day));
	date.setUTCDate(date.getUTCDate() + 1);
	return date.toISOString().slice(0, 10);
}

function eventWhen(event: CalendarEventWrite): Record<string, unknown> | { error: string } {
	if (event.start === undefined && event.end === undefined) return {};
	if (!event.start || !event.end) return { error: 'Pass both a start and an end.' };
	const allDay = event.allDay === true || (isDate(event.start) && isDate(event.end));
	if (allDay) {
		if (!isDate(event.start) || !isDate(event.end)) return { error: 'An all-day event uses dates, such as 2026-12-17.' };
		const end = event.end > event.start ? nextDate(event.end) : nextDate(event.start);
		return { start: { date: event.start }, end: { date: end } };
	}
	if (!isDateTime(event.start) || !isDateTime(event.end)) return { error: 'Pass a start and an end, such as 2026-12-17T15:00:00.' };
	const zone = event.timeZone || machineTimeZone();
	return {
		start: { dateTime: event.start, timeZone: zone },
		end: { dateTime: event.end, timeZone: zone },
	};
}

function eventItems(body: unknown): Record<string, unknown>[] {
	const items = asRecord(body)?.items;
	if (!Array.isArray(items)) return [];
	const rows: Record<string, unknown>[] = [];
	for (const entry of items) {
		if (rows.length >= LIST_LIMIT) break;
		const record = asRecord(entry);
		if (record && text(record.id)) rows.push(record);
	}
	return rows;
}

function formatEventLine(record: Record<string, unknown>): string {
	const when = whenFromRecord(record);
	const title = text(record.summary) || '(no title)';
	const id = text(record.id);
	return `${when}  ${title}  id: ${id}`;
}

function whenFromRecord(record: Record<string, unknown>): string {
	const start = asRecord(record.start);
	const end = asRecord(record.end);
	const startDate = text(start?.date);
	const endDate = text(end?.date);
	if (startDate) {
		const last = endDate ? previousDate(endDate) : startDate;
		return last && last !== startDate ? `${startDate}–${last} all day` : `${startDate} all day`;
	}
	return `${stamp(text(start?.dateTime))}–${stamp(text(end?.dateTime))}`;
}

function attendeeText(value: unknown): string {
	if (!Array.isArray(value)) return '';
	const guests: string[] = [];
	for (const entry of value) {
		if (guests.length >= 40) break;
		const record = asRecord(entry);
		const email = text(record?.email);
		if (!email) continue;
		const status = text(record?.responseStatus);
		guests.push(status ? `${email} ${status}` : email);
	}
	return guests.join(', ');
}

function meetLink(record: Record<string, unknown>): string {
	const data = asRecord(record.conferenceData);
	const points = data?.entryPoints;
	if (!Array.isArray(points)) return '';
	for (const entry of points) {
		const uri = text(asRecord(entry)?.uri);
		if (uri) return uri;
	}
	return '';
}

function accessRole(value: string): CalendarAccess {
	if (value === 'owner' || value === 'writer' || value === 'reader') return value;
	if (value === 'freeBusyReader') return 'freeBusy';
	return 'none';
}

function previousDate(isoDate: string): string {
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
	if (!match) return '';
	const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
	date.setUTCDate(date.getUTCDate() - 1);
	return date.toISOString().slice(0, 10);
}

function stamp(value: string): string {
	if (!value) return 'unknown';
	return value.replace('T', ' ').replace(/:\d{2}(?:\.\d+)?(Z|[+-]\d{2}:\d{2})$/, '$1').replace(/Z$/, ' Z');
}

function isDate(value: string): boolean {
	return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function isDateTime(value: string): boolean {
	return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2})?(?:Z|[+-]\d{2}:\d{2})?$/.test(value);
}

export function machineTimeZone(): string {
	return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

function text(value: unknown): string {
	return typeof value === 'string' ? value.trim() : '';
}
