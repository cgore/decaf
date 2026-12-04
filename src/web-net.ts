// Fetches a DuckDuckGo search or one public page. The chat note is not written.

import { lookup } from 'dns/promises';
import { requestUrl } from 'obsidian';
import { isPdfBytes, PDF_SAVE_LIMIT } from './pdf-text';
import { formatSearchResults, pageText, parseDuckDuckGo, publicUrl, refusePrivateHost, searchUrl } from './web';

export async function runWebSearch(query: string | null): Promise<string> {
	if (query === null) return 'query must be a string';
	const text = query.trim();
	if (!text) return 'query is empty';
	const blocked = await refusePrivateHost('api.duckduckgo.com', resolveHost);
	if (blocked) return blocked;
	try {
		const response = await requestUrl({
			url: searchUrl(text),
			method: 'GET',
			throw: false,
			headers: { Accept: 'application/json' },
		});
		if (response.status < 200 || response.status > 299) return `web search failed: ${response.status}`;
		return formatSearchResults(parseDuckDuckGo(response.text));
	} catch (error) {
		const message = error instanceof Error ? error.message : '';
		if (message.startsWith('web search failed')) return message;
		return 'web search failed';
	}
}

export async function runWebFetch(value: string | null): Promise<string> {
	if (value === null) return 'url must be a string';
	const parsed = publicUrl(value);
	if (!parsed.ok) return parsed.error;
	const blocked = await refusePrivateHost(parsed.hostname, resolveHost);
	if (blocked) return blocked;
	try {
		const response = await requestUrl({
			url: parsed.url,
			method: 'GET',
			throw: false,
		});
		if (response.status < 200 || response.status > 299) return `web request failed: ${response.status}`;
		if (notText(response.headers)) return 'That page is not text.';
		return pageText(response.text, parsed.url);
	} catch {
		return 'web request failed';
	}
}

export async function fetchPublicPdf(value: string): Promise<Uint8Array | string> {
	const parsed = publicUrl(value);
	if (!parsed.ok) return parsed.error;
	const blocked = await refusePrivateHost(parsed.hostname, resolveHost);
	if (blocked) return blocked;
	try {
		const response = await requestUrl({
			url: parsed.url,
			method: 'GET',
			throw: false,
			headers: { Accept: 'application/pdf,*/*' },
		});
		if (response.status < 200 || response.status > 299) return `The server returned ${response.status}.`;
		const bytes = new Uint8Array(response.arrayBuffer);
		if (bytes.byteLength > PDF_SAVE_LIMIT) return 'That PDF is too large to save.';
		if (!isPdfBytes(bytes)) return 'That address did not return a PDF.';
		return bytes;
	} catch {
		return 'Could not reach that server.';
	}
}

async function resolveHost(hostname: string): Promise<string[]> {
	const records = await lookup(hostname, { all: true, order: 'verbatim' });
	return records.map((record) => record.address);
}

function notText(headers: Record<string, string>): boolean {
	const type = Object.entries(headers).find(([key]) => key.toLowerCase() === 'content-type')?.[1]?.toLowerCase() ?? '';
	if (!type) return false;
	if (type.startsWith('text/') || type.includes('json') || type.includes('xml') || type.includes('javascript') || type.includes('html')) return false;
	return type.startsWith('image/') || type.startsWith('audio/') || type.startsWith('video/') || type.includes('octet-stream') || type.includes('pdf');
}
