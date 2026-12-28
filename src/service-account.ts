// A mailbox sign-in. Several can use the same provider. Google is the first
// provider. Mail and calendar are capabilities of that sign-in. Calendars
// belong to the sign-in, and the user chooses which ones Decaf may use.

export type ServiceProviderId = 'google';

export type CalendarAccess = 'owner' | 'writer' | 'reader' | 'freeBusy' | 'none';

export interface ServiceCalendar {
	id: string;
	name: string;
	primary: boolean;
	access: CalendarAccess;
	enabled: boolean;
}

export interface ServiceSession {
	accessToken: string;
	refreshToken: string;
	expiresAt: number;
	email: string;
	scopes: string[];
}

export interface ServiceSettingsView {
	services: ServiceAccount[];
	defaultServiceId: string;
}

export interface ServiceAccount {
	id: string;
	name: string;
	provider: ServiceProviderId;
	address: string;
	displayName: string;
	signature: string;
	mail: boolean;
	calendar: boolean;
	session: ServiceSession | null;
	calendars: ServiceCalendar[];
	defaultCalendarId: string;
}

export interface MailFile {
	filename: string;
	mime: string;
	bytes: Uint8Array;
	contentId?: string;
}

export interface MailMessage {
	to: string[];
	cc: string[];
	bcc?: string[];
	subject: string;
	text: string;
	html?: string;
	replyTo?: string;
	inReplyTo?: string;
	references?: string[];
	threadId?: string;
	draftId?: string;
	inline?: MailFile[];
	attachments?: MailFile[];
}

export interface CalendarAttendee {
	email: string;
	optional: boolean;
}

export interface CalendarReminder {
	method: 'email' | 'popup';
	minutes: number;
}

export type CalendarVisibility = 'default' | 'public' | 'private';
export type CalendarEventType = 'default' | 'outOfOffice' | 'focusTime' | 'workingLocation';
export type CalendarRsvp = 'accepted' | 'declined' | 'tentative';
export type ShareRole = 'see' | 'details' | 'edit';

export interface CalendarEventWrite {
	summary?: string;
	description?: string;
	location?: string;
	start?: string;
	end?: string;
	allDay?: boolean;
	timeZone?: string;
	recurrence?: string;
	attendees?: CalendarAttendee[];
	busy?: boolean;
	visibility?: CalendarVisibility;
	colorId?: string;
	meet?: boolean;
	eventType?: CalendarEventType;
	reminders?: CalendarReminder[];
	rsvp?: CalendarRsvp;
}

export type ServiceAction =
	| { op: 'mail-send'; message: MailMessage }
	| { op: 'mail-draft'; message: MailMessage }
	| { op: 'event-create'; calendarId: string; event: CalendarEventWrite; notify: boolean }
	| { op: 'event-update'; calendarId: string; eventId: string; event: CalendarEventWrite; notify: boolean }
	| { op: 'event-delete'; calendarId: string; eventId: string; notify: boolean }
	| { op: 'event-move'; calendarId: string; eventId: string; destinationId: string; notify: boolean }
	| { op: 'calendar-create'; name: string; timeZone: string }
	| { op: 'calendar-update'; calendarId: string; name: string | null; colorId: string | null }
	| { op: 'calendar-remove'; calendarId: string; mode: 'delete' | 'unsubscribe' }
	| { op: 'calendar-share'; calendarId: string; email: string; role: ShareRole };

export interface ServiceChange {
	kind: 'service';
	title: string;
	preview: string;
	note: string;
	accountId: string;
	action: ServiceAction;
}

const PROVIDERS = new Set<ServiceProviderId>(['google']);
const ACCESSES = new Set<CalendarAccess>(['owner', 'writer', 'reader', 'freeBusy', 'none']);

export function normalizeServices(raw: unknown): ServiceAccount[] {
	if (!Array.isArray(raw)) return [];
	const ids: string[] = [];
	const accounts: ServiceAccount[] = [];
	for (const entry of raw) {
		if (accounts.length >= 20) break;
		const account = normalizeService(entry, ids);
		if (account) accounts.push(account);
	}
	return accounts;
}

export function serviceSettings(record: Record<string, unknown>): { services: ServiceAccount[]; defaultServiceId: string } {
	const services = normalizeServices(record.services);
	const requested = typeof record.defaultServiceId === 'string' ? record.defaultServiceId : '';
	const defaultServiceId = services.some((item) => item.id === requested) ? requested : services[0]?.id ?? '';
	return { services, defaultServiceId };
}

export function createServiceAccount(name: string, existingIds: readonly string[]): ServiceAccount {
	const trimmed = name.trim() || 'Google';
	return {
		id: uniqueId(slugId(trimmed), existingIds),
		name: trimmed,
		provider: 'google',
		address: '',
		displayName: '',
		signature: '',
		mail: true,
		calendar: true,
		session: null,
		calendars: [],
		defaultCalendarId: '',
	};
}

export function nextServiceName(accounts: readonly ServiceAccount[]): string {
	const taken = new Set(accounts.map((account) => account.name.trim().toLowerCase()));
	if (!taken.has('google')) return 'Google';
	for (let n = 2; n < 1000; n += 1) {
		const name = `Google ${n}`;
		if (!taken.has(name.toLowerCase())) return name;
	}
	return `Google ${accounts.length + 1}`;
}

export function resolveServiceAccount(
	accounts: readonly ServiceAccount[],
	requested: string | null,
	kind: 'mail' | 'calendar',
	defaultId: string,
): ServiceAccount | { error: string } {
	const signedIn = accounts.filter((account) => account.session && (kind === 'mail' ? account.mail : account.calendar));
	const token = requested?.trim() ?? '';
	if (!token) {
		const chosen = signedIn.find((account) => account.id === defaultId) ?? (signedIn.length === 1 ? signedIn[0] : undefined);
		if (chosen) return chosen;
		if (signedIn.length === 0) {
			return { error: kind === 'mail'
				? 'No mailbox is signed in. Add one under Mail and calendars in Decaf settings.'
				: 'No calendar account is signed in. Add one under Mail and calendars in Decaf settings.' };
		}
		return { error: `Pass account. Signed-in ${kind === 'mail' ? 'mailboxes' : 'calendars'}: ${signedIn.map(accountLabel).join(', ')}.` };
	}
	const match = accounts.find((account) => accountMatches(account, token));
	if (!match) return { error: `There is no ${kind === 'mail' ? 'mailbox' : 'calendar account'} named "${token}".` };
	if (!match.session) return { error: `${accountLabel(match)} is not signed in.` };
	if (kind === 'mail' && !match.mail) return { error: `Mail is off for ${accountLabel(match)}.` };
	if (kind === 'calendar' && !match.calendar) return { error: `Calendar is off for ${accountLabel(match)}.` };
	return match;
}

export function resolveCalendar(account: ServiceAccount, requested: string | null): ServiceCalendar | { error: string } {
	const enabled = account.calendars.filter((calendar) => calendar.enabled);
	const token = requested?.trim() ?? '';
	if (!token) {
		const chosen = enabled.find((calendar) => calendar.id === account.defaultCalendarId)
			?? enabled.find((calendar) => calendar.primary)
			?? (enabled.length === 1 ? enabled[0] : undefined);
		if (chosen) return chosen;
		if (enabled.length === 0) return { error: `No calendar is turned on for ${accountLabel(account)}.` };
		return { error: `Pass calendar. Turned on for ${accountLabel(account)}: ${enabled.map(calendarLabel).join(', ')}.` };
	}
	const lowered = token.toLowerCase();
	const match = account.calendars.find((calendar) => calendar.id === token || calendar.name.trim().toLowerCase() === lowered);
	if (!match) return { error: `${accountLabel(account)} has no calendar named "${token}".` };
	if (!match.enabled) return { error: `${calendarLabel(match)} is turned off for ${accountLabel(account)}.` };
	return match;
}

export function mergeCalendars(previous: readonly ServiceCalendar[], incoming: readonly ServiceCalendar[]): ServiceCalendar[] {
	const merged = incoming.map((item) => {
		const old = previous.find((entry) => entry.id === item.id);
		return { ...item, enabled: old ? old.enabled : item.primary };
	});
	if (merged.length > 0 && merged.every((item) => !item.enabled)) {
		const primary = merged.find((item) => item.primary) ?? merged[0];
		if (primary) primary.enabled = true;
	}
	return merged;
}

export function keepDefaultCalendar(account: ServiceAccount): string {
	const enabled = account.calendars.filter((calendar) => calendar.enabled);
	if (enabled.some((calendar) => calendar.id === account.defaultCalendarId)) return account.defaultCalendarId;
	return enabled.find((calendar) => calendar.primary)?.id ?? enabled[0]?.id ?? '';
}

export function accountLabel(account: ServiceAccount): string {
	const name = account.name.trim() || 'Untitled';
	return account.address ? `${name} (${account.address})` : name;
}

export function serviceStatus(account: ServiceAccount, isDefault: boolean): string {
	const parts: string[] = [];
	parts.push(account.session ? 'Signed in' : 'Not signed in');
	parts.push(account.mail ? 'Mail' : 'Mail off');
	parts.push(account.calendar ? 'Calendar' : 'Calendar off');
	if (isDefault) parts.push('Default');
	return parts.join(' · ');
}

export function calendarLabel(calendar: ServiceCalendar): string {
	return calendar.name.trim() || calendar.id;
}

export function serviceCardLines(accounts: readonly ServiceAccount[]): string[] {
	const lines: string[] = [];
	for (const account of accounts) {
		if (!account.session) continue;
		const parts = [accountLabel(account)];
		if (account.mail) parts.push('mail');
		const enabled = account.calendars.filter((calendar) => calendar.enabled);
		if (account.calendar && enabled.length > 0) {
			const shown = enabled.slice(0, 40).map((calendar) => {
				const mark = calendar.id === account.defaultCalendarId ? ', default' : '';
				return `${calendarLabel(calendar)} (id ${calendar.id}${mark})`;
			});
			const extra = enabled.length > shown.length ? `, ${enabled.length - shown.length} more` : '';
			parts.push(`calendars: ${shown.join('; ')}${extra}`);
		}
		lines.push(`- ${parts.join(' · ')}`);
		if (lines.length >= 20) break;
	}
	return lines;
}

export function headerSafe(value: string): boolean {
	return value.trim().length > 0 && !/[\r\n]/.test(value);
}

export function parseAddressList(value: string): string[] | { error: string } {
	const items = value.split(/[,;]/).map((item) => item.trim()).filter((item) => item.length > 0);
	if (items.length > 40) return { error: 'Pass at most 40 addresses.' };
	for (const item of items) {
		if (!headerSafe(item) || !item.includes('@') || /\s/.test(item)) return { error: `"${item}" is not an email address.` };
	}
	return items;
}

function normalizeService(value: unknown, existingIds: string[]): ServiceAccount | null {
	const record = asRecord(value);
	if (!record || typeof record.provider !== 'string' || !PROVIDERS.has(record.provider as ServiceProviderId)) return null;
	const name = typeof record.name === 'string' && record.name.trim() ? record.name.trim() : 'Google';
	let id = typeof record.id === 'string' ? record.id.trim() : '';
	if (!id || existingIds.includes(id)) id = uniqueId(slugId(name), existingIds);
	existingIds.push(id);
	const calendars = normalizeCalendars(record.calendars);
	const account: ServiceAccount = {
		id,
		name,
		provider: 'google',
		address: clean(record.address),
		displayName: clean(record.displayName),
		signature: cleanBlock(record.signature),
		mail: record.mail !== false,
		calendar: record.calendar !== false,
		session: normalizeSession(record.session),
		calendars,
		defaultCalendarId: '',
	};
	const requested = clean(record.defaultCalendarId);
	account.defaultCalendarId = calendars.some((calendar) => calendar.id === requested && calendar.enabled)
		? requested
		: keepDefaultCalendar(account);
	if (account.session && !account.address) account.address = account.session.email;
	return account;
}

function normalizeCalendars(value: unknown): ServiceCalendar[] {
	if (!Array.isArray(value)) return [];
	const calendars: ServiceCalendar[] = [];
	const seen = new Set<string>();
	for (const entry of value) {
		if (calendars.length >= 200) break;
		const record = asRecord(entry);
		if (!record) continue;
		const id = clean(record.id);
		if (!id || seen.has(id)) continue;
		seen.add(id);
		const access = record.access;
		calendars.push({
			id,
			name: clean(record.name) || id,
			primary: record.primary === true,
			access: typeof access === 'string' && ACCESSES.has(access as CalendarAccess) ? access as CalendarAccess : 'none',
			enabled: record.enabled === true,
		});
	}
	return calendars;
}

function normalizeSession(value: unknown): ServiceSession | null {
	const record = asRecord(value);
	if (!record) return null;
	const accessToken = clean(record.accessToken);
	const refreshToken = clean(record.refreshToken);
	const email = clean(record.email);
	const expiresAt = typeof record.expiresAt === 'number' && Number.isFinite(record.expiresAt) ? record.expiresAt : 0;
	if (!accessToken || !refreshToken || !email) return null;
	const scopes = Array.isArray(record.scopes)
		? record.scopes.filter((item): item is string => typeof item === 'string' && item.trim().length > 0).slice(0, 20)
		: [];
	return { accessToken, refreshToken, expiresAt, email, scopes };
}

function accountMatches(account: ServiceAccount, token: string): boolean {
	const lowered = token.toLowerCase();
	return account.id === token
		|| account.name.trim().toLowerCase() === lowered
		|| account.address.toLowerCase() === lowered;
}

function slugId(name: string): string {
	const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
	return slug || 'google';
}

function uniqueId(base: string, existing: readonly string[]): string {
	if (!existing.includes(base)) return base;
	for (let n = 2; n < 1000; n += 1) {
		const id = `${base}-${n}`;
		if (!existing.includes(id)) return id;
	}
	return `${base}-${existing.length + 1}`;
}

function clean(value: unknown): string {
	return typeof value === 'string' ? value.trim() : '';
}

function cleanBlock(value: unknown): string {
	if (typeof value !== 'string') return '';
	return value.replace(/\r\n/g, '\n').trim();
}

export function asRecord(value: unknown): Record<string, unknown> | null {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
	return value as Record<string, unknown>;
}
