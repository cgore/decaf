// Builds and reads an image-generation response. The network call lives in image-net.ts.
// An xAI account uses grok-imagine-image-2.0. The file is saved only after Accept.

import path from 'path';
import { cleanNotePath, CONFIG_PATH_ERROR, pathInConfigDir } from './note-text';

export const XAI_IMAGE_MODEL = 'grok-imagine-image-2.0';
export const IMAGE_GEN_LIMIT = 15 * 1024 * 1024;
const PROMPT_LIMIT = 4000;

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp']);

export interface ImageAccount {
	baseUrl: string;
	apiKey: string;
	provider: 'xai' | 'lmstudio' | 'compatible';
	auth: 'oauth' | 'key' | 'none';
}

export interface ImageRequest {
	url: string;
	model: string;
	body: { model: string; prompt: string; n: number; response_format: 'b64_json' };
}

export function imageGenerationRequest(account: ImageAccount, prompt: string): ImageRequest | { error: string } {
	const text = prompt.trim();
	if (!text) return { error: 'Pass a prompt.' };
	if (text.length > PROMPT_LIMIT) return { error: 'That prompt is too long.' };
	const base = account.baseUrl.trim().replace(/\/+$/, '');
	if (!base || !/^https?:\/\//i.test(base)) return { error: 'Set a base URL for this account.' };
	if (account.auth !== 'none' && !account.apiKey.trim()) return { error: 'This account has no credentials for image generation.' };
	const model = account.provider === 'xai' ? XAI_IMAGE_MODEL : '';
	if (!model) return { error: 'This account does not generate images. An xAI account uses grok-imagine-image-2.0.' };
	return {
		url: `${base}/images/generations`,
		model,
		body: { model, prompt: text, n: 1, response_format: 'b64_json' },
	};
}

export function imageErrorMessage(status: number, json: unknown): string {
	if (status === 404 || status === 405) return 'This server does not generate images.';
	const detail = errorDetail(json);
	if (detail) return `Image generation failed: ${detail}`;
	return status ? `Image generation failed (${status}).` : 'Image generation failed.';
}

export function parseImageGeneration(json: unknown): { base64: string } | { url: string } | { error: string } {
	const record = asRecord(json);
	const data = record?.data;
	const first = Array.isArray(data) ? asRecord(data[0]) : null;
	if (!first) return { error: imageErrorMessage(0, json) };
	const b64 = stringField(first.b64_json);
	if (b64) return { base64: b64 };
	const url = stringField(first.url);
	if (url) return { url };
	return { error: 'This account did not return an image.' };
}

export function decodeBase64(value: string): Uint8Array | null {
	const cleaned = value.replace(/\s/g, '');
	if (!cleaned || cleaned.length > IMAGE_GEN_LIMIT * 2 || /[^A-Za-z0-9+/=]/.test(cleaned)) return null;
	const bytes = Buffer.from(cleaned, 'base64');
	if (bytes.length === 0 || bytes.length > IMAGE_GEN_LIMIT) return null;
	return new Uint8Array(bytes);
}

export function sniffImage(bytes: Uint8Array): { extension: string; mime: string } | null {
	if (bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return { extension: 'png', mime: 'image/png' };
	if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { extension: 'jpg', mime: 'image/jpeg' };
	if (bytes.length >= 6 && bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46) return { extension: 'gif', mime: 'image/gif' };
	if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50) {
		return { extension: 'webp', mime: 'image/webp' };
	}
	return null;
}

export function imageSavePath(raw: string, extension: string, configDir: string): { path: string } | { error: string } {
	const cleaned = cleanNotePath(raw).replace(/\/+$/, '');
	if (!cleaned) return { error: 'Name the vault path.' };
	if (path.win32.isAbsolute(cleaned) || path.posix.isAbsolute(cleaned)) return { error: 'Name a path inside the vault.' };
	const parts = cleaned.split('/').filter((part) => part.length > 0);
	if (parts.length === 0 || parts.some((part) => part === '.' || part === '..')) return { error: 'That path is outside the vault.' };
	if (pathInConfigDir(parts.join('/'), configDir)) return { error: CONFIG_PATH_ERROR };
	const ext = extension.toLowerCase() === 'jpeg' ? 'jpg' : extension.toLowerCase();
	if (!IMAGE_EXTENSIONS.has(ext)) return { error: 'That image format cannot be saved.' };
	const name = parts[parts.length - 1] ?? '';
	const dot = name.lastIndexOf('.');
	const suffix = dot >= 0 ? name.slice(dot + 1).toLowerCase() : '';
	if (!suffix) parts[parts.length - 1] = `${name}.${ext}`;
	else if (!IMAGE_EXTENSIONS.has(suffix)) return { error: 'The vault path needs an image extension.' };
	else if (suffix !== ext && !(suffix === 'jpeg' && ext === 'jpg') && !(suffix === 'jpg' && ext === 'jpeg')) parts[parts.length - 1] = `${name.slice(0, dot)}.${ext}`;
	return { path: parts.join('/') };
}

export function defaultImagePath(stamp: string, extension: string): string {
	const safe = stamp.replace(/[^\d -]/g, '').replace(/\s+/g, ' ').trim() || 'image';
	const ext = extension.toLowerCase() === 'jpeg' ? 'jpg' : extension.toLowerCase();
	return `Decaf/Decaf Image ${safe}.${ext}`;
}

function errorDetail(json: unknown): string {
	const record = asRecord(json);
	const error = record ? asRecord(record.error) ?? record : null;
	const message = error ? stringField(error.message) || stringField(error.error) : '';
	const trimmed = message.trim();
	return trimmed.length > 200 ? `${trimmed.slice(0, 200)}…` : trimmed;
}

function asRecord(value: unknown): Record<string, unknown> | null {
	return value && typeof value === 'object' ? value as Record<string, unknown> : null;
}

function stringField(value: unknown): string {
	return typeof value === 'string' ? value.trim() : '';
}
