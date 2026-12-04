// Asks the account for one image. A private image address is refused.

import { lookup } from 'dns/promises';
import { requestUrl } from 'obsidian';
import { decodeBase64, imageErrorMessage, imageGenerationRequest, IMAGE_GEN_LIMIT, parseImageGeneration, sniffImage, type ImageAccount } from './image-gen';
import { publicUrl, refusePrivateHost } from './web';

export interface GeneratedImage {
	bytes: Uint8Array;
	mime: string;
	extension: string;
	model: string;
}

export async function requestGeneratedImage(account: ImageAccount, prompt: string): Promise<GeneratedImage | { error: string }> {
	const request = imageGenerationRequest(account, prompt);
	if ('error' in request) return request;
	let response;
	try {
		const headers: Record<string, string> = { 'Content-Type': 'application/json' };
		if (account.apiKey.trim()) headers.Authorization = `Bearer ${account.apiKey.trim()}`;
		response = await requestUrl({
			url: request.url,
			method: 'POST',
			throw: false,
			headers,
			body: JSON.stringify(request.body),
		});
	} catch {
		return { error: 'Could not reach the image service.' };
	}
	let json: unknown = null;
	try {
		json = JSON.parse(response.text);
	} catch {
		json = null;
	}
	if (response.status < 200 || response.status >= 300) return { error: imageErrorMessage(response.status, json) };
	const parsed = parseImageGeneration(json);
	if ('error' in parsed) return parsed;
	const bytes = 'base64' in parsed ? decodeBase64(parsed.base64) : await downloadImage(parsed.url);
	if (!bytes) return { error: 'This account did not return an image.' };
	if (typeof bytes === 'string') return { error: bytes };
	if (bytes.byteLength > IMAGE_GEN_LIMIT) return { error: 'That image is too large to save.' };
	const kind = sniffImage(bytes);
	if (!kind) return { error: 'This account did not return an image.' };
	return { bytes, mime: kind.mime, extension: kind.extension, model: request.model };
}

async function downloadImage(value: string): Promise<Uint8Array | string | null> {
	const parsed = publicUrl(value);
	if (!parsed.ok) return parsed.error;
	const blocked = await refusePrivateHost(parsed.hostname, resolveHost);
	if (blocked) return blocked;
	try {
		const response = await requestUrl({ url: parsed.url, method: 'GET', throw: false });
		if (response.status < 200 || response.status >= 300) return `The server returned ${response.status}.`;
		const bytes = new Uint8Array(response.arrayBuffer);
		return bytes.byteLength > 0 ? bytes : null;
	} catch {
		return 'Could not reach that server.';
	}
}

async function resolveHost(hostname: string): Promise<string[]> {
	const records = await lookup(hostname, { all: true, order: 'verbatim' });
	return records.map((record) => record.address);
}
