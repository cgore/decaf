// Vault image reads for view_image. The bytes stay out of the chat note.
// A tool result can carry one image, and the next request attaches it.

import type { ApiContentPart } from './completion';

export const IMAGE_MAX_BYTES = 10 * 1024 * 1024;

const IMAGE_TYPES: Record<string, string> = {
	png: 'image/png',
	jpg: 'image/jpeg',
	jpeg: 'image/jpeg',
	gif: 'image/gif',
	webp: 'image/webp',
	svg: 'image/svg+xml',
	bmp: 'image/bmp',
};

export interface ToolImage {
	path: string;
	mime: string;
	base64: string;
}

export interface ToolResult {
	text: string;
	images?: ToolImage[];
}

export type ToolOutput = string | ToolResult;

export function imageMime(extension: string): string | null {
	return IMAGE_TYPES[extension.trim().toLowerCase()] ?? null;
}

export function imageRefusal(extension: string, bytes: number): string | null {
	if (!imageMime(extension)) return 'That file is not an image. Pass png, jpg, gif, webp, svg, or bmp.';
	if (bytes > IMAGE_MAX_BYTES) return 'That image is over 10 MB.';
	if (bytes <= 0) return 'That image is empty.';
	return null;
}

export function bytesToBase64(bytes: Uint8Array): string {
	return Buffer.from(bytes).toString('base64');
}

export function toolText(output: ToolOutput): string {
	return typeof output === 'string' ? output : output.text;
}

export function toolImages(output: ToolOutput): ToolImage[] {
	if (typeof output === 'string' || !output.images) return [];
	return output.images.filter((image) => image.base64.length > 0 && image.mime.length > 0);
}

export function imageParts(images: readonly ToolImage[]): ApiContentPart[] {
	const parts: ApiContentPart[] = [];
	for (const image of images) {
		parts.push({ type: 'text', text: `Image ${image.path}.` });
		parts.push({ type: 'image_url', image_url: { url: `data:${image.mime};base64,${image.base64}` } });
	}
	return parts;
}
