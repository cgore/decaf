// Web search and page text. The network call lives in web-net.ts.

export const WEB_SEARCH_LIMIT = 8;
export const WEB_FETCH_LIMIT = 100_000;

export interface WebHit {
	title: string;
	url: string;
	snippet: string;
}

export interface PublicUrl {
	ok: true;
	url: string;
	hostname: string;
}

export interface UrlError {
	ok: false;
	error: string;
}

export function searchUrl(query: string): string {
	return `https://api.duckduckgo.com/?format=json&no_html=1&skip_disambig=1&q=${encodeURIComponent(query)}`;
}

export function parseDuckDuckGo(raw: string): WebHit[] {
	let data: unknown;
	try {
		data = JSON.parse(raw);
	} catch (error) {
		const message = error instanceof Error ? error.message : 'invalid JSON';
		throw new Error(`web search failed: ${message}`, { cause: error });
	}
	const record = asRecord(data);
	if (!record) throw new Error('web search failed');
	const hits: WebHit[] = [];
	const abstract = stringField(record.AbstractText);
	const abstractUrl = stringField(record.AbstractURL);
	if (abstract && abstractUrl) {
		const heading = stringField(record.Heading);
		hits.push({ title: shortTitle(heading || abstract), url: abstractUrl, snippet: abstract });
	}
	collectTopics(record.RelatedTopics, hits);
	collectTopics(record.Results, hits);
	return uniqueHits(hits);
}

export function formatSearchResults(results: WebHit[]): string {
	if (results.length === 0) return 'No results';
	return results.map((hit, index) => {
		const lines = [`${index + 1}. ${hit.title}`, hit.url];
		if (hit.snippet) lines.push(hit.snippet);
		return lines.join('\n');
	}).join('\n\n');
}

export function pageText(body: string, pageUrl = ''): string {
	let text = body.length > WEB_FETCH_LIMIT * 4 ? body.slice(0, WEB_FETCH_LIMIT * 4) : body;
	text = looksLikeHtml(text) ? htmlText(text, pageUrl) : text.trim();
	if (!text) return 'Empty page';
	if (text.length > WEB_FETCH_LIMIT) return `${text.slice(0, WEB_FETCH_LIMIT)}\n[truncated]`;
	return text;
}

export function publicUrl(value: string): PublicUrl | UrlError {
	const trimmed = value.trim();
	if (!trimmed) return { ok: false, error: 'url is empty' };
	if (/[ \t\n\r]/.test(trimmed)) return { ok: false, error: 'url must be http or https' };
	let url: URL;
	try {
		url = new URL(trimmed);
	} catch {
		return { ok: false, error: 'url must be http or https' };
	}
	if (url.username || url.password || (url.protocol !== 'http:' && url.protocol !== 'https:') || !url.hostname) {
		return { ok: false, error: 'url must be http or https' };
	}
	const hostname = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
	if (blockedHostname(hostname) || (isIpLiteral(hostname) && isPrivateAddress(hostname))) {
		return { ok: false, error: 'That address is not a public page.' };
	}
	return { ok: true, url: url.toString(), hostname };
}

export async function refusePrivateHost(hostname: string, resolve: (host: string) => Promise<string[]>): Promise<string | null> {
	if (blockedHostname(hostname) || (isIpLiteral(hostname) && isPrivateAddress(hostname))) return 'That address is not a public page.';
	if (isIpLiteral(hostname)) return null;
	let addresses: string[];
	try {
		addresses = await resolve(hostname);
	} catch {
		return 'The address could not be resolved.';
	}
	if (addresses.length === 0 || addresses.some((address) => isPrivateAddress(address))) return 'That address is not a public page.';
	return null;
}

export function isPrivateAddress(address: string): boolean {
	const mapped = mappedV4(address);
	const v4 = ipv4Parts(mapped ?? address);
	if (v4) return privateV4(v4);
	if (!address.includes(':')) return true;
	const full = expandV6(address);
	if (!full) return true;
	if (full.startsWith('00000000000000000000ffff')) {
		const tail = full.slice(24);
		const parts = [0, 2, 4, 6].map((start) => Number.parseInt(tail.slice(start, start + 2), 16));
		return privateV4(parts);
	}
	const first = Number.parseInt(full.slice(0, 4), 16);
	if (full === '00000000000000000000000000000000' || full === '00000000000000000000000000000001') return true;
	if ((first & 0xfe00) === 0xfc00) return true;
	if ((first & 0xffc0) === 0xfe80) return true;
	if ((first & 0xff00) === 0xff00) return true;
	return false;
}

function asRecord(value: unknown): Record<string, unknown> | null {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
	return value as Record<string, unknown>;
}

function stringField(value: unknown): string {
	return typeof value === 'string' ? value.trim() : '';
}

function shortTitle(text: string): string {
	const cut = text.indexOf(' - ');
	const title = cut >= 0 ? text.slice(0, cut) : text;
	return title.length > 120 ? title.slice(0, 120) : title;
}

function collectTopics(value: unknown, hits: WebHit[]): void {
	if (!Array.isArray(value)) return;
	for (const item of value) {
		const record = asRecord(item);
		if (!record) continue;
		if (Array.isArray(record.Topics)) {
			collectTopics(record.Topics, hits);
			continue;
		}
		const text = stringField(record.Text);
		const url = stringField(record.FirstURL);
		if (text && url) hits.push({ title: shortTitle(text), url, snippet: text });
	}
}

function uniqueHits(hits: WebHit[]): WebHit[] {
	const seen = new Set<string>();
	const out: WebHit[] = [];
	for (const hit of hits) {
		if (seen.has(hit.url) || out.length >= WEB_SEARCH_LIMIT) continue;
		seen.add(hit.url);
		out.push(hit);
	}
	return out;
}

function looksLikeHtml(text: string): boolean {
	return /^\s*</.test(text) || /<(?:!doctype|html|head|body|div|p|br|span|a|li|h[1-6])\b/i.test(text);
}

function absoluteHref(href: string, pageUrl: string): string {
	if (!href || !pageUrl) return href;
	try {
		const url = new URL(href, pageUrl);
		if (url.protocol !== 'http:' && url.protocol !== 'https:') return href;
		return url.toString();
	} catch {
		return href;
	}
}

function htmlText(text: string, pageUrl = ''): string {
	let source = text.replace(/<!--[\s\S]*?-->/g, '');
	for (const tag of ['script', 'style', 'noscript']) {
		source = source.replace(new RegExp(`<${tag}\\b[\\s\\S]*?</${tag}>`, 'gi'), '');
	}
	source = source.replace(/<a\b[^>]*\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))[^>]*>([\s\S]*?)<\/a>/gi, (_match, doubleQuoted: string, singleQuoted: string, bare: string, inner: string) => {
		const href = absoluteHref(decodeEntities((doubleQuoted || singleQuoted || bare || '').trim()), pageUrl);
		const label = inner.replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
		if (!href) return label;
		if (!label || label === href) return href;
		return `${label} (${href})`;
	});
	source = source.replace(/<(?:br|hr)\b[^>]*>/gi, '\n');
	source = source.replace(/<\/?(?:p|div|li|tr|ul|ol|pre|table|title|header|footer|section|article|blockquote|h[1-6])\b[^>]*>/gi, '\n');
	source = source.replace(/<[^>]*>/g, '');
	source = decodeEntities(source);
	source = source.replace(/[ \t\r\f]+/g, ' ');
	source = source.replace(/ *\n */g, '\n');
	source = source.replace(/\n{3,}/g, '\n\n');
	return source.trim();
}

function decodeEntities(text: string): string {
	let source = text.replace(/&#(\d+);/g, (_match, digits: string) => codePoint(Number.parseInt(digits, 10)) ?? _match);
	source = source.replace(/&#x([0-9a-f]+);/gi, (_match, digits: string) => codePoint(Number.parseInt(digits, 16)) ?? _match);
	const named: Array<[string, string]> = [['&lt;', '<'], ['&gt;', '>'], ['&quot;', '"'], ['&apos;', "'"], ['&nbsp;', ' '], ['&amp;', '&']];
	for (const [from, to] of named) source = source.replaceAll(from, to);
	return source;
}

function codePoint(value: number): string | null {
	if (value < 1 || value > 0x10ffff || (value >= 0xd800 && value <= 0xdfff)) return null;
	return String.fromCodePoint(value);
}

function blockedHostname(hostname: string): boolean {
	const name = hostname.toLowerCase().replace(/\.$/, '');
	return name === 'localhost' || name.endsWith('.localhost') || name === 'metadata.google.internal';
}

function isIpLiteral(hostname: string): boolean {
	return ipv4Parts(hostname) !== null || hostname.includes(':');
}

function ipv4Parts(address: string): number[] | null {
	const parts = address.split('.');
	if (parts.length !== 4) return null;
	const numbers = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : -1));
	if (numbers.some((value) => value < 0 || value > 255)) return null;
	return numbers;
}

function privateV4(parts: number[]): boolean {
	const a = parts[0] ?? 0;
	const b = parts[1] ?? 0;
	if (a === 0 || a === 10 || a === 127) return true;
	if (a === 100 && b >= 64 && b <= 127) return true;
	if (a === 169 && b === 254) return true;
	if (a === 172 && b >= 16 && b <= 31) return true;
	if (a === 192 && b === 168) return true;
	return a >= 224;
}

function mappedV4(address: string): string | null {
	const match = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(address);
	return match?.[1] ?? null;
}

function expandV6(address: string): string | null {
	if (address.includes('.')) return null;
	const halves = address.toLowerCase().split('::');
	if (halves.length > 2) return null;
	const left = halves[0] ? halves[0].split(':') : [];
	const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];
	if (halves.length === 1 && left.length !== 8) return null;
	const missing = 8 - left.length - right.length;
	if (missing < 0) return null;
	const groups = [...left, ...Array<string>(missing).fill('0'), ...right];
	if (groups.length !== 8 || groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))) return null;
	return groups.map((group) => group.padStart(4, '0')).join('');
}
