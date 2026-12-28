// Gab AI credit balance. Chat still uses the OpenAI-compatible account.
// The credits reply is Gab's own billing shape, not a chat-completions usage object.

export const GAB_USAGE_KEY = 'Add this account\'s Gab API key to see how many credits are left.';

export interface GabCredits {
	plan: string | null;
	monthlyTotal: number | null;
	monthlyUsed: number | null;
	monthlyRemaining: number | null;
	purchased: number | null;
	totalAvailable: number | null;
	resetsAt: number | null;
}

export function isGabBaseUrl(baseUrl: string): boolean {
	try {
		const url = new URL(baseUrl.trim());
		if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
		const host = url.hostname.toLowerCase();
		return host === 'gab.ai' || host.endsWith('.gab.ai');
	} catch {
		return false;
	}
}

export function isGabConnection(connection: { provider: string; baseUrl: string }): boolean {
	return connection.provider === 'compatible' && isGabBaseUrl(connection.baseUrl);
}

export function gabCreditsUrl(baseUrl: string): string {
	const trimmed = baseUrl.trim().replace(/\/+$/, '');
	if (/\/v1$/i.test(trimmed)) return `${trimmed}/credits`;
	return 'https://gab.ai/v1/credits';
}

export function parseGabCredits(body: unknown): GabCredits {
	const root = asRecord(body);
	if (!root) throw new Error('That account did not report a credit balance.');
	const monthly = asRecord(root.monthly_allotment);
	const purchased = asRecord(root.purchased);
	const credits: GabCredits = {
		plan: planName(root),
		monthlyTotal: firstNumber(monthly?.total, root.monthly_credits),
		monthlyUsed: firstNumber(monthly?.used, root.monthly_used),
		monthlyRemaining: firstNumber(monthly?.remaining, root.monthly_remaining),
		purchased: firstNumber(purchased?.available, root.purchased_credits),
		totalAvailable: firstNumber(root.total_available),
		resetsAt: firstTime(monthly?.reset_date, root.resets_at),
	};
	if (
		credits.monthlyTotal === null
		&& credits.monthlyUsed === null
		&& credits.monthlyRemaining === null
		&& credits.purchased === null
		&& credits.totalAvailable === null
	) {
		throw new Error('That account did not report a credit balance.');
	}
	return credits;
}

export function gabCreditLines(credits: GabCredits, formatReset: (when: number) => string): string[] {
	const lines: string[] = [];
	if (credits.plan) lines.push(credits.plan);
	const monthly = monthlyLine(credits);
	if (monthly) lines.push(monthly);
	if (credits.resetsAt !== null) lines.push(`Resets ${formatReset(credits.resetsAt)}`);
	if (credits.purchased !== null) lines.push(`Purchased credits: ${creditText(credits.purchased)}`);
	if (credits.totalAvailable !== null) lines.push(`Total available: ${creditText(credits.totalAvailable)}`);
	return lines;
}

export function gabUsageError(status: number, body: unknown): string {
	const code = errorCode(body);
	if (status === 401 || code === 'invalid_api_key' || code === 'missing_api_key') {
		return 'The Gab API key was refused. Check the key on this account.';
	}
	if (code === 'plus_required') return 'Gab API use needs Plus or Plus Premium.';
	const detail = errorText(body);
	if (detail) return detail;
	return `Gab returned ${status}.`;
}

function monthlyLine(credits: GabCredits): string | null {
	if (credits.monthlyUsed !== null && credits.monthlyRemaining !== null && credits.monthlyTotal !== null) {
		return `Monthly: ${creditText(credits.monthlyUsed)} used, ${creditText(credits.monthlyRemaining)} left of ${creditText(credits.monthlyTotal)}`;
	}
	if (credits.monthlyRemaining !== null && credits.monthlyTotal !== null) {
		return `Monthly: ${creditText(credits.monthlyRemaining)} left of ${creditText(credits.monthlyTotal)}`;
	}
	if (credits.monthlyRemaining !== null) return `Monthly: ${creditText(credits.monthlyRemaining)} left`;
	if (credits.monthlyUsed !== null && credits.monthlyTotal !== null) {
		return `Monthly: ${creditText(credits.monthlyUsed)} used of ${creditText(credits.monthlyTotal)}`;
	}
	return null;
}

function planName(root: Record<string, unknown>): string | null {
	if (root.is_plus_premium === true) return 'Plus Premium';
	if (root.is_plus === true) return 'Plus';
	return null;
}

function firstNumber(...values: unknown[]): number | null {
	for (const value of values) {
		const amount = finite(value);
		if (amount !== null) return amount;
	}
	return null;
}

function firstTime(...values: unknown[]): number | null {
	for (const value of values) {
		if (typeof value !== 'string' || !value.trim()) continue;
		const when = Date.parse(value);
		if (Number.isFinite(when)) return when;
	}
	return null;
}

function creditText(value: number): string {
	const rounded = Math.round(value * 100) / 100;
	return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function errorCode(body: unknown): string | null {
	const record = asRecord(body);
	const error = asRecord(record?.error);
	return text(error?.code) ?? text(record?.code);
}

function errorText(body: unknown): string | null {
	const record = asRecord(body);
	if (!record) return null;
	return text(record.error) ?? text(record.message) ?? text(asRecord(record.error)?.message);
}

function finite(value: unknown): number | null {
	return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function text(value: unknown): string | null {
	return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
	return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
