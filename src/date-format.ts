// Dates use Obsidian's moment, which follows the vault language.
// The fallback covers a host that has no moment, including the unit tests.
// It speaks the English token subset those call sites and Daily notes use.

interface MomentStamp {
	format(pattern: string): string;
}

interface MomentClock {
	(): MomentStamp;
	(value: number): MomentStamp;
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEKDAYS_MIN = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];

export function formatStamp(pattern: string, value?: number): string {
	const clock = hostClock();
	if (clock) return (value === undefined ? clock() : clock(value)).format(pattern);
	return formatDate(value === undefined ? new Date() : new Date(value), pattern);
}

function hostClock(): MomentClock | undefined {
	const clock = (window as unknown as { moment?: MomentClock }).moment;
	return typeof clock === 'function' ? clock : undefined;
}

export function formatDate(date: Date, pattern: string): string {
	let out = '';
	for (let i = 0; i < pattern.length; i += 1) {
		const mark = pattern[i] ?? '';
		if (mark === '[') {
			const end = pattern.indexOf(']', i + 1);
			if (end === -1) {
				out += '[';
				continue;
			}
			out += pattern.slice(i + 1, end);
			i = end;
			continue;
		}
		const token = takeToken(date, pattern, i);
		if (!token) {
			out += mark;
			continue;
		}
		out += token.text;
		i += token.length - 1;
	}
	return out;
}

function takeToken(date: Date, pattern: string, index: number): { text: string; length: number } | null {
	const rest = pattern.slice(index);
	for (const [token, write] of TOKENS) {
		if (rest.startsWith(token)) return { text: write(date), length: token.length };
	}
	return null;
}

// ISO weeks start Monday, and week 1 holds the year's first Thursday.
// The English locale week starts Sunday, and its year follows that week's Saturday.
const TOKENS: readonly (readonly [string, (when: Date) => string])[] = [
	['GGGG', (when) => String(isoWeek(when).year)],
	['gggg', (when) => String(localeWeek(when).year)],
	['YYYY', (when) => pad(when.getFullYear(), 4)],
	['MMMM', (when) => MONTHS[when.getMonth()] ?? ''],
	['dddd', (when) => WEEKDAYS[when.getDay()] ?? ''],
	['MMM', (when) => MONTHS_SHORT[when.getMonth()] ?? ''],
	['ddd', (when) => WEEKDAYS_SHORT[when.getDay()] ?? ''],
	['GG', (when) => yearShort(isoWeek(when).year)],
	['gg', (when) => yearShort(localeWeek(when).year)],
	['YY', (when) => yearShort(when.getFullYear())],
	['MM', (when) => pad(when.getMonth() + 1, 2)],
	['DD', (when) => pad(when.getDate(), 2)],
	['Do', (when) => ordinal(when.getDate())],
	['dd', (when) => WEEKDAYS_MIN[when.getDay()] ?? ''],
	['HH', (when) => pad(when.getHours(), 2)],
	['hh', (when) => pad(hour12(when), 2)],
	['mm', (when) => pad(when.getMinutes(), 2)],
	['ss', (when) => pad(when.getSeconds(), 2)],
	['WW', (when) => pad(isoWeek(when).week, 2)],
	['ww', (when) => pad(localeWeek(when).week, 2)],
	['M', (when) => String(when.getMonth() + 1)],
	['D', (when) => String(when.getDate())],
	['H', (when) => String(when.getHours())],
	['h', (when) => String(hour12(when))],
	['m', (when) => String(when.getMinutes())],
	['s', (when) => String(when.getSeconds())],
	['Q', (when) => String(Math.floor(when.getMonth() / 3) + 1)],
	['A', (when) => (when.getHours() < 12 ? 'AM' : 'PM')],
	['a', (when) => (when.getHours() < 12 ? 'am' : 'pm')],
	['d', (when) => String(when.getDay())],
	['W', (when) => String(isoWeek(when).week)],
	['w', (when) => String(localeWeek(when).week)],
];

interface WeekStamp {
	week: number;
	year: number;
}

function isoWeek(date: Date): WeekStamp {
	const day = date.getDay() || 7;
	const thursday = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 4 - day);
	return { week: Math.ceil(dayOfYear(thursday) / 7), year: thursday.getFullYear() };
}

function localeWeek(date: Date): WeekStamp {
	const saturday = new Date(date.getFullYear(), date.getMonth(), date.getDate() + 6 - date.getDay());
	return { week: Math.ceil(dayOfYear(saturday) / 7), year: saturday.getFullYear() };
}

function dayOfYear(date: Date): number {
	const start = Date.UTC(date.getFullYear(), 0, 1);
	const here = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
	return Math.round((here - start) / 86400000) + 1;
}

function yearShort(year: number): string {
	return pad(((year % 100) + 100) % 100, 2);
}

function pad(value: number, width: number): string {
	const negative = value < 0;
	const text = String(Math.abs(Math.trunc(value)));
	const padded = text.length >= width ? text : `${'0'.repeat(width - text.length)}${text}`;
	return negative ? `-${padded}` : padded;
}

function hour12(date: Date): number {
	const hour = date.getHours() % 12;
	return hour === 0 ? 12 : hour;
}

function ordinal(day: number): string {
	const mod100 = day % 100;
	if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
	switch (day % 10) {
		case 1: return `${day}st`;
		case 2: return `${day}nd`;
		case 3: return `${day}rd`;
		default: return `${day}th`;
	}
}
