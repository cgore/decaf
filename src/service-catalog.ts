// Mail and calendar tool names. Google is the first provider. The names stay
// the same when another provider is added.

const ACCOUNT = { type: 'string', description: 'Mailbox name, address, or id. Omit to use the default.' };
const CALENDAR = { type: 'string', description: 'Calendar name or id on that account. Omit to use the default calendar.' };
const NOTIFY = { type: 'boolean', description: 'Email guests about this change. Omit to email them when the event has guests.' };

export const SERVICE_TOOLS = [
	{
		type: 'function',
		function: {
			name: 'mail_search',
			description: 'List messages in a signed-in mailbox. Pass query using that mailbox\'s search, such as from:ada newer_than:7d. The list stops at 20. Nothing is written into the chat note.',
			parameters: { type: 'object', properties: { account: ACCOUNT, query: { type: 'string', description: 'Mailbox search, such as from:ada is:unread.' } }, required: [] },
		},
	},
	{
		type: 'function',
		function: {
			name: 'mail_read',
			description: 'Read one message from a signed-in mailbox. Pass id from mail_search. The text stops at 100000 characters. Nothing is written into the chat note.',
			parameters: { type: 'object', properties: { account: ACCOUNT, id: { type: 'string', description: 'Message id from mail_search.' } }, required: ['id'] },
		},
	},
	{
		type: 'function',
		function: {
			name: 'mail_send',
			description: 'Preview sending one email from a signed-in mailbox. Pass to, subject, and text. Pass cc for copies. Accept sends it. Undo does not unsend.',
			parameters: {
				type: 'object',
				properties: {
					account: ACCOUNT,
					to: { type: 'string', description: 'One address, or several separated by commas.' },
					cc: { type: 'string', description: 'Copy addresses, separated by commas.' },
					subject: { type: 'string', description: 'Subject line.' },
					text: { type: 'string', description: 'Plain text of the message.' },
				},
				required: ['to', 'subject', 'text'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'mail_draft',
			description: 'Preview saving one email draft in a signed-in mailbox. Pass to, subject, and text. Accept saves the draft. Undo does not delete it.',
			parameters: {
				type: 'object',
				properties: {
					account: ACCOUNT,
					to: { type: 'string', description: 'One address, or several separated by commas.' },
					cc: { type: 'string', description: 'Copy addresses, separated by commas.' },
					subject: { type: 'string', description: 'Subject line.' },
					text: { type: 'string', description: 'Plain text of the message.' },
				},
				required: ['to', 'subject', 'text'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'calendar_list',
			description: 'List the calendars turned on for a signed-in account. Nothing is written into the chat note.',
			parameters: { type: 'object', properties: { account: ACCOUNT }, required: [] },
		},
	},
	{
		type: 'function',
		function: {
			name: 'calendar_events',
			description: 'List events on one turned-on calendar. Pass start and end as dates or times, such as 2026-12-17 or 2026-12-17T15:00:00. Pass query to search titles. The list stops at 20. Nothing is written into the chat note.',
			parameters: {
				type: 'object',
				properties: {
					account: ACCOUNT,
					calendar: CALENDAR,
					start: { type: 'string', description: 'Range start, as a date or a time.' },
					end: { type: 'string', description: 'Range end, as a date or a time.' },
					query: { type: 'string', description: 'Text to find in the event.' },
				},
				required: ['start', 'end'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'calendar_read',
			description: 'Read one event. Pass event, the id from calendar_events. Nothing is written into the chat note.',
			parameters: { type: 'object', properties: { account: ACCOUNT, calendar: CALENDAR, event: { type: 'string', description: 'Event id.' } }, required: ['event'] },
		},
	},
	{
		type: 'function',
		function: {
			name: 'calendar_instances',
			description: 'List occurrences of one repeating event between start and end. The list stops at 20. Nothing is written into the chat note.',
			parameters: {
				type: 'object',
				properties: {
					account: ACCOUNT,
					calendar: CALENDAR,
					event: { type: 'string', description: 'Repeating event id.' },
					start: { type: 'string', description: 'Range start.' },
					end: { type: 'string', description: 'Range end.' },
				},
				required: ['event', 'start', 'end'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'calendar_freebusy',
			description: 'Read busy times for the turned-on calendars on one account between start and end. Nothing is written into the chat note.',
			parameters: {
				type: 'object',
				properties: {
					account: ACCOUNT,
					start: { type: 'string', description: 'Range start.' },
					end: { type: 'string', description: 'Range end.' },
				},
				required: ['start', 'end'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'calendar_create_event',
			description: 'Preview a new event. Pass summary, start, and end. Pass all_day for a date range, whose end is the last day. Pass recurrence such as FREQ=WEEKLY. Pass attendees as addresses. Pass meet for a Google Meet link. Pass event_type outOfOffice, focusTime, or workingLocation on Google. Accept creates it. The preview says whether guests are emailed. Undo does not take back that mail.',
			parameters: {
				type: 'object',
				properties: {
					account: ACCOUNT,
					calendar: CALENDAR,
					summary: { type: 'string', description: 'Event title.' },
					start: { type: 'string', description: 'Start date or time.' },
					end: { type: 'string', description: 'End date or time. For an all-day event, the last day.' },
					all_day: { type: 'boolean', description: 'True for an all-day event.' },
					time_zone: { type: 'string', description: 'Time zone, such as America/Chicago. Omit for this computer.' },
					description: { type: 'string', description: 'Notes.' },
					location: { type: 'string', description: 'Place. For a working location, home, office, or a label.' },
					recurrence: { type: 'string', description: 'Repeat rule, such as FREQ=WEEKLY or RRULE:FREQ=WEEKLY.' },
					attendees: { type: 'array', items: { type: 'string' }, description: 'Guest addresses. Add the word optional after an address to mark that guest optional.' },
					busy: { type: 'boolean', description: 'False marks the time free. Omit to mark it busy.' },
					visibility: { type: 'string', description: 'default, public, or private.' },
					color: { type: 'string', description: 'Color id, such as 1.' },
					meet: { type: 'boolean', description: 'True adds a Google Meet link.' },
					event_type: { type: 'string', description: 'default, outOfOffice, focusTime, or workingLocation.' },
					reminders: { type: 'array', description: 'Reminders. An empty list uses the calendar default. Each item has method popup or email, and minutes from 0 to 40320. At most 5.', items: { type: 'object', properties: { method: { type: 'string', description: 'popup or email.' }, minutes: { type: 'number', description: 'Minutes before the event.' } } } },
					notify: NOTIFY,
				},
				required: ['summary', 'start', 'end'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'calendar_update_event',
			description: 'Preview a change to one event. Pass event. Pass scope instance for one occurrence, or series for the whole repeat. Pass series when calendar_read gave a series id. Pass rsvp accepted, declined, or tentative to answer an invitation. Pass the fields to change. Accept updates it. The preview says whether guests are emailed.',
			parameters: {
				type: 'object',
				properties: {
					account: ACCOUNT,
					calendar: CALENDAR,
					event: { type: 'string', description: 'Event id.' },
					series: { type: 'string', description: 'Series id when scope is series.' },
					scope: { type: 'string', description: 'instance or series. Omit for this occurrence.' },
					summary: { type: 'string' },
					start: { type: 'string' },
					end: { type: 'string' },
					all_day: { type: 'boolean' },
					time_zone: { type: 'string' },
					description: { type: 'string' },
					location: { type: 'string' },
					recurrence: { type: 'string' },
					attendees: { type: 'array', items: { type: 'string' }, description: 'The full guest list. Omit to leave the guests.' },
					busy: { type: 'boolean' },
					visibility: { type: 'string' },
					color: { type: 'string' },
					meet: { type: 'boolean' },
					event_type: { type: 'string' },
					rsvp: { type: 'string', description: 'accepted, declined, or tentative.' },
					reminders: { type: 'array', description: 'Reminders. An empty list uses the calendar default. Each item has method popup or email, and minutes from 0 to 40320. At most 5.', items: { type: 'object', properties: { method: { type: 'string', description: 'popup or email.' }, minutes: { type: 'number', description: 'Minutes before the event.' } } } },
					notify: NOTIFY,
				},
				required: ['event'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'calendar_delete_event',
			description: 'Preview cancelling one event. Pass scope instance or series. Accept cancels it. The preview says whether guests are emailed. Undo does not restore the event.',
			parameters: {
				type: 'object',
				properties: {
					account: ACCOUNT,
					calendar: CALENDAR,
					event: { type: 'string', description: 'Event id.' },
					series: { type: 'string', description: 'Series id when scope is series.' },
					scope: { type: 'string', description: 'instance or series.' },
					notify: NOTIFY,
				},
				required: ['event'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'calendar_move_event',
			description: 'Preview moving one event to another calendar on the same account. Pass to with that calendar\'s name or id. Accept moves it.',
			parameters: {
				type: 'object',
				properties: {
					account: ACCOUNT,
					calendar: CALENDAR,
					event: { type: 'string', description: 'Event id.' },
					to: { type: 'string', description: 'Destination calendar name or id.' },
					notify: NOTIFY,
				},
				required: ['event', 'to'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'calendar_create',
			description: 'Preview a new calendar on a signed-in account. Pass name. Accept creates it and turns it on. Undo does not remove it.',
			parameters: {
				type: 'object',
				properties: {
					account: ACCOUNT,
					name: { type: 'string', description: 'Calendar name.' },
					time_zone: { type: 'string', description: 'Time zone. Omit for this computer.' },
				},
				required: ['name'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'calendar_update',
			description: 'Preview renaming a calendar or changing its color id. Accept updates it.',
			parameters: {
				type: 'object',
				properties: {
					account: ACCOUNT,
					calendar: CALENDAR,
					name: { type: 'string', description: 'New name.' },
					color: { type: 'string', description: 'Color id.' },
				},
				required: ['calendar'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'calendar_delete',
			description: 'Preview removing a calendar. A calendar this account owns is deleted. Any other calendar is unsubscribed. Pass unsubscribe true to leave a calendar you own and only remove it from this account. Accept removes it. Undo does not bring it back.',
			parameters: {
				type: 'object',
				properties: {
					account: ACCOUNT,
					calendar: CALENDAR,
					unsubscribe: { type: 'boolean', description: 'True removes it from this account and leaves the calendar itself.' },
				},
				required: ['calendar'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'calendar_share',
			description: 'Preview sharing one calendar with one person. Pass email and role see, details, or edit. Accept shares it. Undo does not remove the share.',
			parameters: {
				type: 'object',
				properties: {
					account: ACCOUNT,
					calendar: CALENDAR,
					email: { type: 'string', description: 'The person\'s email address.' },
					role: { type: 'string', description: 'see, details, or edit.' },
				},
				required: ['calendar', 'email', 'role'],
			},
		},
	},
];

const SERVICE_NAMES = new Set(SERVICE_TOOLS.map((tool) => tool.function.name));

export function isServiceTool(name: string): boolean {
	return SERVICE_NAMES.has(name);
}

export function serviceToolStatus(name: string): string | null {
	if (name === 'mail_search') return 'Searching mail…';
	if (name === 'mail_read') return 'Reading a message…';
	if (name === 'mail_send') return 'Preparing to send mail…';
	if (name === 'mail_draft') return 'Preparing a draft…';
	if (name === 'calendar_list') return 'Listing calendars…';
	if (name === 'calendar_events') return 'Listing events…';
	if (name === 'calendar_read') return 'Reading an event…';
	if (name === 'calendar_instances') return 'Listing event occurrences…';
	if (name === 'calendar_freebusy') return 'Reading busy times…';
	if (name === 'calendar_create_event') return 'Preparing an event…';
	if (name === 'calendar_update_event') return 'Preparing an event change…';
	if (name === 'calendar_delete_event') return 'Preparing to cancel an event…';
	if (name === 'calendar_move_event') return 'Preparing to move an event…';
	if (name === 'calendar_create') return 'Preparing a calendar…';
	if (name === 'calendar_update') return 'Preparing a calendar change…';
	if (name === 'calendar_delete') return 'Preparing to remove a calendar…';
	if (name === 'calendar_share') return 'Preparing to share a calendar…';
	return null;
}
