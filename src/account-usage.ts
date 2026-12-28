// Included plan usage for a signed-in xAI account. The billing reply is
// proto JSON, so a missing zero can mean none used. A missing figure with
// no period is left unknown.

export const XAI_USAGE_URL = 'https://cli-chat-proxy.grok.com/v1/billing?format=credits';
export const XAI_USAGE_SETTINGS_URL = 'https://cli-chat-proxy.grok.com/v1/settings';
export const XAI_USAGE_SIGN_IN = 'Sign in with Grok on this account to see how much usage is left.';

export interface AccountUsage {
	plan: string | null;
	period: 'weekly' | 'monthly' | null;
	usedPercent: number;
	resetsAt: number | null;
	prepaidCents: number | null;
	onDemandUsedCents: number | null;
	onDemandCapCents: number | null;
}

export function parseAccountUsage(billing: unknown, settings: unknown): AccountUsage {
	const root = asRecord(billing);
	const config = asRecord(root?.config) ?? root;
	if (!config) throw new Error('That account did not report a usage figure.');
	const period = readPeriod(config);
	const used = readUsedPercent(config, period);
	if (used === null) throw new Error('That account did not report a usage figure.');
	return {
		plan: planName(settings),
		period: period?.kind ?? null,
		usedPercent: used,
		resetsAt: period?.end ?? readTime(config.billingPeriodEnd),
		prepaidCents: readCents(config.prepaidBalance),
		onDemandUsedCents: readCents(config.onDemandUsed),
		onDemandCapCents: readCents(config.onDemandCap),
	};
}

export function accountUsageLines(usage: AccountUsage, formatReset: (when: number) => string): string[] {
	const lines: string[] = [];
	if (usage.plan) lines.push(usage.plan);
	const used = percentText(usage.usedPercent);
	const left = percentText(Math.max(0, 100 - usage.usedPercent));
	const window = usage.period === 'weekly' ? 'Weekly' : usage.period === 'monthly' ? 'Monthly' : 'Included';
	lines.push(`${window}: ${used}% used, ${left}% left`);
	if (usage.resetsAt !== null) lines.push(`Resets ${formatReset(usage.resetsAt)}`);
	if (usage.prepaidCents !== null) lines.push(`Prepaid credit: ${dollars(usage.prepaidCents)}`);
	if (usage.onDemandCapCents !== null || usage.onDemandUsedCents !== null) {
		const cap = usage.onDemandCapCents ?? 0;
		const spent = usage.onDemandUsedCents ?? 0;
		lines.push(cap > 0 ? `On-demand: ${dollars(spent)} of ${dollars(cap)}` : 'On-demand usage is off.');
	}
	return lines;
}

export function usageRequestError(status: number, body: unknown): string {
	if (status === 401 || status === 403) return 'Sign in again for this account in Decaf settings.';
	const detail = errorText(body);
	if (detail) return detail;
	return `xAI returned ${status}.`;
}

function readUsedPercent(config: Record<string, unknown>, period: { kind: 'weekly' | 'monthly' | null; end: number | null } | null): number | null {
	if ('creditUsagePercent' in config) {
		const value = finite(config.creditUsagePercent);
		if (value === null || value < 0) return null;
		return value;
	}
	const limit = readCents(config.monthlyLimit);
	const spent = readCents(config.used);
	if (limit !== null && limit > 0 && spent !== null && spent >= 0) return spent / limit * 100;
	if (period?.kind && period.end !== null) return 0;
	return null;
}

function readPeriod(config: Record<string, unknown>): { kind: 'weekly' | 'monthly' | null; end: number | null } | null {
	const period = asRecord(config.currentPeriod);
	if (!period) return null;
	const start = readTime(period.start);
	const end = readTime(period.end);
	if (start === null || end === null || end <= start) return null;
	const type = typeof period.type === 'string' ? period.type : '';
	const kind = type === 'USAGE_PERIOD_TYPE_WEEKLY' ? 'weekly' : type === 'USAGE_PERIOD_TYPE_MONTHLY' ? 'monthly' : null;
	return { kind, end };
}

function planName(settings: unknown): string | null {
	const record = asRecord(settings);
	const display = text(record?.subscription_tier_display) ?? text(record?.subscription_tier);
	return display;
}

function readCents(value: unknown): number | null {
	if (value === undefined) return null;
	if (typeof value === 'number' && Number.isFinite(value)) return value;
	const record = asRecord(value);
	if (!record) return null;
	if (!('val' in record)) return 0;
	const amount = finite(record.val);
	return amount;
}

function readTime(value: unknown): number | null {
	if (typeof value !== 'string' || !value.trim()) return null;
	const when = Date.parse(value);
	return Number.isFinite(when) ? when : null;
}

function percentText(value: number): string {
	const rounded = Math.round(value * 10) / 10;
	return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

function dollars(cents: number): string {
	return `$${(cents / 100).toFixed(2)}`;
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
