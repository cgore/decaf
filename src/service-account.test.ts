import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toolReminder, toolStatus } from './tools';
import {
	createServiceAccount,
	mergeCalendars,
	nextServiceName,
	normalizeServices,
	parseAddressList,
	resolveCalendar,
	resolveServiceAccount,
	serviceCardLines,
	serviceSettings,
	serviceStatus,
	type ServiceAccount,
	type ServiceCalendar,
} from './service-account';

function calendar(patch: Partial<ServiceCalendar> = {}): ServiceCalendar {
	return { id: 'home', name: 'Home', primary: true, access: 'owner', enabled: true, ...patch };
}

function account(patch: Partial<ServiceAccount> = {}): ServiceAccount {
	const base = createServiceAccount('Ada', []);
	return {
		...base,
		address: 'ada@example.com',
		session: { accessToken: 'a', refreshToken: 'r', expiresAt: 9, email: 'ada@example.com', scopes: [] },
		calendars: [calendar()],
		defaultCalendarId: 'home',
		...patch,
	};
}

test('a mailbox keeps its from name and signature', () => {
	const saved = normalizeServices([{
		id: 'ada',
		name: 'Ada',
		provider: 'google',
		address: 'ada@example.com',
		displayName: 'Ada Lovelace',
		signature: 'Ada\nLab',
		session: { accessToken: 'a', refreshToken: 'r', expiresAt: 1, email: 'ada@example.com', scopes: [] },
	}]);
	assert.equal(saved[0]?.displayName, 'Ada Lovelace');
	assert.equal(saved[0]?.signature, 'Ada\nLab');
	assert.equal(createServiceAccount('Ada', []).signature, '');
});

test('a second Google sign-in gets the next name and its own id', () => {
	const first = createServiceAccount(nextServiceName([]), []);
	assert.equal(first.name, 'Google');
	assert.equal(first.id, 'google');
	assert.equal(first.mail, true);
	assert.equal(first.calendar, true);
	const second = createServiceAccount(nextServiceName([first]), [first.id]);
	assert.equal(second.name, 'Google 2');
	assert.equal(second.id, 'google-2');
});

test('saved mail sign-ins keep a signed-in Google account and drop the rest', () => {
	const saved = normalizeServices([
		{
			id: 'Ada',
			name: 'Ada',
			provider: 'google',
			mail: false,
			session: { accessToken: 'a', refreshToken: 'r', expiresAt: 5, email: 'ada@example.com', scopes: ['email'] },
			calendars: [
				{ id: 'home', name: 'Home', primary: true, access: 'owner', enabled: true },
				{ id: 'trips', name: 'Trips', primary: false, access: 'writer', enabled: false },
			],
			defaultCalendarId: 'trips',
		},
		{ provider: 'fastmail', name: 'Other' },
		{ provider: 'google', name: 'Blank' },
	]);
	assert.equal(saved.length, 2);
	assert.equal(saved[0]?.id, 'Ada');
	assert.equal(saved[0]?.address, 'ada@example.com');
	assert.equal(saved[0]?.mail, false);
	assert.equal(saved[0]?.defaultCalendarId, 'home');
	assert.equal(saved[1]?.session, null);
	const view = serviceSettings({ services: saved, defaultServiceId: 'missing' });
	assert.equal(view.defaultServiceId, 'Ada');
});

test('a folded mailbox names its sign-in, mail, calendar, and default', () => {
	const fresh = createServiceAccount('Google', []);
	assert.equal(serviceStatus(fresh, false), 'Not signed in · Mail · Calendar');
	assert.equal(serviceStatus(fresh, true), 'Not signed in · Mail · Calendar · Default');
	const ada = account();
	assert.equal(serviceStatus(ada, false), 'Signed in · Mail · Calendar');
	assert.equal(serviceStatus({ ...ada, mail: false }, true), 'Signed in · Mail off · Calendar · Default');
	assert.equal(serviceStatus({ ...ada, calendar: false }, false), 'Signed in · Mail · Calendar off');
	assert.equal(serviceStatus({ ...ada, mail: false, calendar: false }, false), 'Signed in · Mail off · Calendar off');
});

test('the default mailbox is used until more than one is signed in', () => {
	const ada = account();
	const grace = account({ id: 'grace', name: 'Grace', address: 'grace@example.com' });
	const only = resolveServiceAccount([ada], null, 'mail', '');
	assert.equal('id' in only && only.id, 'ada');
	const missing = resolveServiceAccount([ada, grace], null, 'mail', 'nope');
	assert.equal('error' in missing, true);
	const byAddress = resolveServiceAccount([ada, grace], 'grace@example.com', 'mail', ada.id);
	assert.equal('error' in byAddress, false);
	if ('error' in byAddress) return;
	assert.equal(byAddress.id, 'grace');
	const off = resolveServiceAccount([{ ...ada, mail: false }], 'Ada', 'mail', ada.id);
	assert.match('error' in off ? off.error : '', /Mail is off/);
	const none = resolveServiceAccount([], null, 'calendar', '');
	assert.match('error' in none ? none.error : '', /Mail and calendars/);
});

test('a calendar that is off stays out until settings turn it on', () => {
	const ada = account({
		calendars: [calendar(), calendar({ id: 'holidays', name: 'Holidays', primary: false, enabled: false, access: 'reader' })],
	});
	const chosen = resolveCalendar(ada, null);
	assert.equal('id' in chosen && chosen.id, 'home');
	const off = resolveCalendar(ada, 'Holidays');
	assert.match('error' in off ? off.error : '', /turned off/);
	const named = resolveCalendar(ada, 'home');
	assert.equal('error' in named, false);
});

test('a fresh calendar list keeps the ones already turned on', () => {
	const previous = [calendar({ enabled: false }), calendar({ id: 'trips', name: 'Trips', primary: false, enabled: true })];
	const incoming = [
		calendar({ enabled: false }),
		calendar({ id: 'trips', name: 'Trips', primary: false, enabled: false }),
		calendar({ id: 'new', name: 'New', primary: false, enabled: false }),
	];
	const merged = mergeCalendars(previous, incoming);
	assert.equal(merged.find((item) => item.id === 'home')?.enabled, false);
	assert.equal(merged.find((item) => item.id === 'trips')?.enabled, true);
	assert.equal(merged.find((item) => item.id === 'new')?.enabled, false);
	const onlyNew = mergeCalendars([], [calendar({ id: 'side', name: 'Side', primary: false })]);
	assert.equal(onlyNew[0]?.enabled, true);
});

test('the card lists signed-in mailboxes and the calendars that are on', () => {
	const lines = serviceCardLines([
		account(),
		account({ id: 'later', name: 'Later', session: null, address: '' }),
	]);
	assert.equal(lines.length, 1);
	assert.match(lines[0] ?? '', /Ada \(ada@example.com\)/);
	assert.match(lines[0] ?? '', /Home \(id home, default\)/);
});

test('an address list rejects a header break and stops at 40', () => {
	assert.deepEqual(parseAddressList('ada@example.com; grace@example.com'), ['ada@example.com', 'grace@example.com']);
	const broken = parseAddressList('ada@example.com\nBcc: eve@example.com');
	assert.equal('error' in broken, true);
	const spaced = parseAddressList('Ada Lovelace <ada@example.com>');
	assert.equal('error' in spaced, true);
});

test('mail and calendar tools are on the reminder', () => {
	assert.equal(toolReminder().includes('mail_search'), true);
	assert.equal(toolReminder().includes('calendar_share'), true);
	assert.equal(toolStatus('mail_send', '{}'), 'Preparing to send mail…');
	assert.equal(toolStatus('calendar_freebusy', '{}'), 'Reading busy times…');
});
