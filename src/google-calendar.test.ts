import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
	formatEvent,
	formatEventList,
	formatFreeBusy,
	googleEventBody,
	nextDate,
	parseCalendarList,
	recurrenceRule,
	shareRole,
} from './google-calendar';

test('a calendar list remembers access and leaves the choice to settings', () => {
	const calendars = parseCalendarList({
		items: [
			{ id: 'ada@example.com', summary: 'Ada', primary: true, accessRole: 'owner' },
			{ id: 'holidays', summary: 'Holidays', accessRole: 'freeBusyReader' },
			{ id: 'read', summary: 'Read', accessRole: 'reader' },
		],
	});
	assert.equal(calendars.length, 3);
	assert.equal(calendars.every((calendar) => calendar.enabled === false), true);
	assert.equal(calendars[0]?.primary, true);
	assert.equal(calendars[1]?.access, 'freeBusy');
	assert.equal(calendars[2]?.access, 'reader');
});

test('an all-day event treats the end date as the last day', () => {
	const one = googleEventBody({ summary: 'Off', start: '2026-12-17', end: '2026-12-17', allDay: true }, 'create');
	assert.equal('error' in one, false);
	if ('error' in one) return;
	assert.deepEqual(one.start, { date: '2026-12-17' });
	assert.deepEqual(one.end, { date: '2026-12-18' });
	const span = googleEventBody({ summary: 'Trip', start: '2026-12-17', end: '2026-12-18' }, 'create');
	assert.equal('error' in span, false);
	if ('error' in span) return;
	assert.deepEqual(span.end, { date: '2026-12-19' });
	assert.equal(nextDate('2026-12-31'), '2027-01-01');
});

test('a timed event, a meet link, and a working location become Google fields', () => {
	const timed = googleEventBody({
		summary: 'Standup',
		start: '2026-12-17T15:00:00',
		end: '2026-12-17T15:30:00',
		timeZone: 'America/Chicago',
		recurrence: 'RRULE:FREQ=WEEKLY',
		attendees: [{ email: 'grace@example.com', optional: true }],
		busy: false,
		meet: true,
		reminders: [],
		rsvp: 'accepted',
	}, 'create');
	assert.equal('error' in timed, false);
	if ('error' in timed) return;
	assert.deepEqual(timed.start, { dateTime: '2026-12-17T15:00:00', timeZone: 'America/Chicago' });
	assert.equal(timed.transparency, 'transparent');
	assert.deepEqual(timed.recurrence, ['RRULE:FREQ=WEEKLY']);
	assert.deepEqual(timed.reminders, { useDefault: true });
	assert.equal('rsvp' in timed, false);
	const conference = timed.conferenceData as { createRequest?: { conferenceSolutionKey?: { type?: string } } };
	assert.equal(conference.createRequest?.conferenceSolutionKey?.type, 'hangoutsMeet');
	const place = googleEventBody({
		summary: 'Home',
		start: '2026-12-17T09:00:00',
		end: '2026-12-17T17:00:00',
		eventType: 'workingLocation',
		location: 'home',
	}, 'create');
	assert.equal('error' in place, false);
	if ('error' in place) return;
	assert.deepEqual(place.workingLocationProperties, { type: 'home' });
	const missing = googleEventBody({ start: '2026-12-17T09:00:00' }, 'update');
	assert.equal('error' in missing && missing.error, 'Pass both a start and an end.');
});

test('event text names the series, the guests, and busy spans', () => {
	const text = formatEvent({
		id: 'evt',
		summary: 'Standup',
		start: { dateTime: '2026-12-17T15:00:00Z' },
		end: { dateTime: '2026-12-17T15:30:00Z' },
		location: 'Desk',
		description: 'Notes',
		recurringEventId: 'series',
		attendees: [{ email: 'grace@example.com', responseStatus: 'accepted' }],
		conferenceData: { entryPoints: [{ uri: 'https://meet.google.com/abc' }] },
	});
	assert.equal(typeof text, 'string');
	if (typeof text !== 'string') return;
	assert.match(text, /id: evt/);
	assert.match(text, /Series: series/);
	assert.match(text, /grace@example.com accepted/);
	assert.match(text, /https:\/\/meet\.google\.com\/abc/);
	assert.equal(formatEventList('Home', { items: [] }), 'Home: no events.');
	const busy = formatFreeBusy({
		calendars: { home: { busy: [{ start: '2026-12-17T15:00:00Z', end: '2026-12-17T16:00:00Z' }] } },
	}, new Map([['home', 'Home']]));
	assert.match(busy, /Home: busy/);
	assert.equal(shareRole('see'), 'freeBusyReader');
	assert.equal(shareRole('details'), 'reader');
	assert.equal(shareRole('edit'), 'writer');
	assert.equal(recurrenceRule('freq=WEEKLY'), 'RRULE:freq=WEEKLY');
	const bad = recurrenceRule('every week');
	assert.equal(typeof bad === 'string', false);
});
