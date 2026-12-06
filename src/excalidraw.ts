// Scene text for Excalidraw drawings. Nothing here talks to Obsidian or the plugin.

import path from 'path';
import { cleanNotePath, CONFIG_PATH_ERROR, pathInConfigDir } from './note-text';

export const SCENE_LIMIT = 40;
export const DRAWING_LIMIT = 40;
export const TEXT_READ_LIMIT = 40;
export const FRAME_READ_LIMIT = 40;

const TEXT_STEP = 80;
const SHAPE_WIDTH = 240;
const SHAPE_HEIGHT = 120;
const SHAPE_GAP = 40;
const TEXT_CHAR_LIMIT = 2000;
const READ_LINE_LIMIT = 200;
const COUNT_ORDER = ['text', 'rectangle', 'ellipse', 'diamond', 'line', 'arrow', 'frame'];

const TYPE_ALIAS: Record<string, SceneElement['type']> = {
	text: 'text',
	rect: 'rect',
	rectangle: 'rect',
	ellipse: 'ellipse',
	diamond: 'diamond',
	line: 'line',
	arrow: 'arrow',
};

export const EXPORT_SAVE_ERROR = 'Excalidraw returned an export Decaf cannot save.';

export interface SceneElement {
	type: 'text' | 'rect' | 'ellipse' | 'diamond' | 'line' | 'arrow';
	text: string;
	x: number;
	y: number;
	width: number;
	height: number;
	box: boolean;
	points: [number, number][];
}

export interface ExcalidrawCreate {
	path: string;
	elements: SceneElement[];
}

export interface ExcalidrawAdd {
	path: string;
	elements: SceneElement[];
}

export interface ExcalidrawExport {
	path: string;
	source: string;
	format: 'png' | 'svg';
	scale: number;
}

export function parseScene(value: unknown): { elements: SceneElement[] } | { error: string } {
	if (value === undefined || value === null) return { elements: [] };
	if (!Array.isArray(value)) return { error: 'Pass elements as a list.' };
	if (value.length > SCENE_LIMIT) return { error: `Pass at most ${SCENE_LIMIT} elements.` };
	const elements: SceneElement[] = [];
	let cursor = 0;
	for (let index = 0; index < value.length; index += 1) {
		const placed = placeElement(value[index], index + 1, cursor);
		if ('error' in placed) return placed;
		elements.push(placed.element);
		cursor = placed.cursor;
	}
	return { elements };
}

export function describeScene(elements: readonly SceneElement[]): string {
	if (elements.length === 0) return '';
	return elements.map((element, index) => `${index + 1}. ${describeElement(element)}`).join('\n');
}

export function summarizeDrawing(value: readonly unknown[]): string {
	const counts = new Map<string, number>();
	const texts: string[] = [];
	const frames: string[] = [];
	let total = 0;
	for (const item of value) {
		const record = asRecord(item);
		if (!record || record.isDeleted === true) continue;
		total += 1;
		const name = typeName(record.type);
		counts.set(name, (counts.get(name) ?? 0) + 1);
		if (name === 'text') {
			const text = elementText(record);
			if (text) texts.push(text);
		}
		if (name === 'frame') {
			const frame = typeof record.name === 'string' ? record.name.trim() : '';
			if (frame) frames.push(frame);
		}
	}
	const lines = [countLine(counts, total)];
	appendCapped(lines, 'Text:', texts, TEXT_READ_LIMIT, 'text element', 'text elements');
	appendCapped(lines, 'Frames:', frames, FRAME_READ_LIMIT, 'frame', 'frames');
	return lines.join('\n');
}

export function formatDrawingList(paths: readonly string[], folder: string): string {
	const shown = paths.slice(0, DRAWING_LIMIT);
	if (shown.length === 0) return folder ? `No Excalidraw drawings in ${folder}.` : 'No Excalidraw drawings.';
	const head = folder ? `Drawings in ${folder}:` : 'Drawings:';
	const extra = paths.length - shown.length;
	const more = extra > 0 ? `\n${extra} more ${extra === 1 ? 'drawing is' : 'drawings are'} not listed.` : '';
	return `${head}\n${shown.map((item) => `- ${item}`).join('\n')}${more}`;
}

export function drawingTarget(raw: string, configDir: string): { path: string } | { error: string } {
	const relative = vaultRelative(raw, configDir, 'Name a drawing.');
	if ('error' in relative) return relative;
	const parts = relative.path.split('/');
	const last = parts[parts.length - 1] ?? '';
	const filename = stripDrawingExtension(last).trim();
	if (!filename) return { error: 'Name a drawing.' };
	if (filename.startsWith('.')) return { error: 'Name a visible path inside the vault.' };
	parts[parts.length - 1] = `${filename}.excalidraw.md`;
	return { path: parts.join('/') };
}

export function exportTarget(raw: string, format: 'png' | 'svg', configDir: string): { path: string } | { error: string } {
	const relative = vaultRelative(raw, configDir, 'Name the vault path.');
	if ('error' in relative) return relative;
	const suffix = format === 'png' ? '.png' : '.svg';
	if (!relative.path.toLowerCase().endsWith(suffix)) return { error: `The vault path must end in ${suffix}.` };
	const name = relative.path.split('/').pop() ?? '';
	if (name.startsWith('.')) return { error: 'Name a visible path inside the vault.' };
	return { path: relative.path };
}

export function vaultRelative(raw: string, configDir: string, empty: string): { path: string } | { error: string } {
	const cleaned = cleanNotePath(raw);
	if (!cleaned) return { error: empty };
	if (path.win32.isAbsolute(cleaned) || path.posix.isAbsolute(cleaned)) return { error: 'Name a path inside the vault.' };
	const parts = cleaned.split('/').filter((part) => part.length > 0);
	if (parts.length === 0 || parts.some((part) => part === '.' || part === '..')) return { error: 'That path is outside the vault.' };
	const relative = parts.join('/');
	if (pathInConfigDir(relative, configDir)) return { error: CONFIG_PATH_ERROR };
	return { path: relative };
}

export function exportFormat(value: unknown): 'png' | 'svg' | { error: string } {
	if (typeof value !== 'string') return { error: 'Pass format png or svg.' };
	const text = value.trim().toLowerCase();
	if (text === 'png' || text === 'svg') return text;
	return { error: 'Pass format png or svg.' };
}

export function exportScale(value: unknown): number | { error: string } {
	if (value === undefined || value === null || value === '') return 1;
	if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0 || value > 4) {
		return { error: 'Scale is a number greater than 0 and at most 4.' };
	}
	return value;
}

export function pngBytes(value: unknown): Uint8Array | { error: string } {
	if (value instanceof Uint8Array) return value.byteLength > 0 ? value : { error: EXPORT_SAVE_ERROR };
	if (value instanceof ArrayBuffer) {
		if (value.byteLength === 0) return { error: EXPORT_SAVE_ERROR };
		return new Uint8Array(value);
	}
	if (Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === 'number' && Number.isInteger(item) && item >= 0 && item <= 255)) {
		return Uint8Array.from(value);
	}
	if (typeof value === 'string') return pngFromDataUrl(value);
	return { error: EXPORT_SAVE_ERROR };
}

export function svgMarkup(value: unknown): string | { error: string } {
	if (typeof value === 'string') return svgText(value);
	const html = outerHtml(value);
	if (html === null) return { error: EXPORT_SAVE_ERROR };
	return svgText(html);
}

function placeElement(value: unknown, index: number, cursor: number): { element: SceneElement; cursor: number } | { error: string } {
	const record = asRecord(value);
	if (!record) return { error: `Element ${index} is not an object.` };
	const type = elementType(record.type);
	if (!type) return { error: `Element ${index} type is text, rect, ellipse, diamond, line, or arrow.` };
	const x = optionalFinite(record.x, 'x', index);
	if (typeof x !== 'number' && x !== null) return x;
	const y = optionalFinite(record.y, 'y', index);
	if (typeof y !== 'number' && y !== null) return y;
	if (type === 'text') return placeText(record, index, x, y, cursor);
	if (type === 'line' || type === 'arrow') return placeLine(record, type, index, x, y, cursor);
	return placeShape(record, type, index, x, y, cursor);
}

function placeText(record: Record<string, unknown>, index: number, x: number | null, y: number | null, cursor: number): { element: SceneElement; cursor: number } | { error: string } {
	if (typeof record.text !== 'string' || !record.text.trim()) return { error: `Element ${index} needs text.` };
	const text = record.text.trim();
	if (text.length > TEXT_CHAR_LIMIT) return { error: `Element ${index} text is too long.` };
	if (record.box !== undefined && typeof record.box !== 'boolean') return { error: `Element ${index} box is true or false.` };
	const width = optionalSize(record.width, 'width', index);
	if (typeof width !== 'number') return width;
	const height = optionalSize(record.height, 'height', index);
	if (typeof height !== 'number') return height;
	const placed = takeY(y, cursor, TEXT_STEP);
	return {
		element: { type: 'text', text, x: x ?? 0, y: placed.y, width, height, box: record.box === true, points: [] },
		cursor: placed.cursor,
	};
}

function placeShape(
	record: Record<string, unknown>,
	type: 'rect' | 'ellipse' | 'diamond',
	index: number,
	x: number | null,
	y: number | null,
	cursor: number,
): { element: SceneElement; cursor: number } | { error: string } {
	const width = optionalPositive(record.width, 'width', index, SHAPE_WIDTH);
	if (typeof width !== 'number') return width;
	const height = optionalPositive(record.height, 'height', index, SHAPE_HEIGHT);
	if (typeof height !== 'number') return height;
	const placed = takeY(y, cursor, height + SHAPE_GAP);
	return {
		element: { type, text: '', x: x ?? 0, y: placed.y, width, height, box: false, points: [] },
		cursor: placed.cursor,
	};
}

function placeLine(
	record: Record<string, unknown>,
	type: 'line' | 'arrow',
	index: number,
	x: number | null,
	y: number | null,
	cursor: number,
): { element: SceneElement; cursor: number } | { error: string } {
	const points = readPoints(record.points, index);
	if (points && 'error' in points) return points;
	const originX = x ?? 0;
	const originY = y ?? cursor;
	const placed = points ?? [[originX, originY], [originX + SHAPE_WIDTH, originY]] as [number, number][];
	const bottom = placed.reduce((max, pair) => Math.max(max, pair[1]), originY);
	return {
		element: { type, text: '', x: placed[0]?.[0] ?? originX, y: placed[0]?.[1] ?? originY, width: 0, height: 0, box: false, points: placed },
		cursor: Math.max(cursor, bottom + SHAPE_GAP),
	};
}

function readPoints(value: unknown, index: number): [number, number][] | { error: string } | null {
	if (value === undefined) return null;
	if (!Array.isArray(value) || value.length < 2) return { error: `Element ${index} needs at least two points.` };
	const points: [number, number][] = [];
	for (const pair of value) {
		if (!Array.isArray(pair) || pair.length < 2) return { error: `Element ${index} has a point that is not a pair.` };
		const x = finiteNumber(pair[0]);
		const y = finiteNumber(pair[1]);
		if (x === null || y === null) return { error: `Element ${index} has a point that is not a finite number.` };
		points.push([x, y]);
	}
	return points;
}

function takeY(explicit: number | null, cursor: number, step: number): { y: number; cursor: number } {
	const y = explicit === null ? cursor : explicit;
	return { y, cursor: Math.max(cursor, y + step) };
}

function optionalFinite(value: unknown, label: string, index: number): number | null | { error: string } {
	if (value === undefined) return null;
	const number = finiteNumber(value);
	if (number === null) return { error: `Element ${index} needs a finite ${label}.` };
	return number;
}

function optionalSize(value: unknown, label: string, index: number): number | { error: string } {
	if (value === undefined) return 0;
	const number = finiteNumber(value);
	if (number === null || number <= 0) return { error: `Element ${index} needs a ${label} greater than 0.` };
	return number;
}

function optionalPositive(value: unknown, label: string, index: number, fallback: number): number | { error: string } {
	if (value === undefined) return fallback;
	const number = finiteNumber(value);
	if (number === null || number <= 0) return { error: `Element ${index} needs a ${label} greater than 0.` };
	return number;
}

function finiteNumber(value: unknown): number | null {
	if (typeof value !== 'number' || !Number.isFinite(value)) return null;
	return value;
}

function elementType(value: unknown): SceneElement['type'] | null {
	if (typeof value !== 'string') return null;
	return TYPE_ALIAS[value.trim().toLowerCase()] ?? null;
}

function describeElement(element: SceneElement): string {
	if (element.type === 'text') {
		const box = element.box ? ' in a box' : '';
		return `text "${flatten(element.text)}"${box} at ${element.x}, ${element.y}`;
	}
	if (element.type === 'line' || element.type === 'arrow') {
		const start = element.points[0];
		const end = element.points[element.points.length - 1];
		if (!start || !end) return element.type;
		return `${element.type} from ${start[0]}, ${start[1]} to ${end[0]}, ${end[1]}`;
	}
	const name = element.type === 'rect' ? 'rectangle' : element.type;
	return `${name} ${element.width} by ${element.height} at ${element.x}, ${element.y}`;
}

function countLine(counts: Map<string, number>, total: number): string {
	if (total === 0) return '0 elements.';
	const parts: string[] = [];
	const named = new Set<string>();
	for (const name of COUNT_ORDER) {
		const count = counts.get(name);
		if (!count) continue;
		named.add(name);
		parts.push(`${count} ${name}`);
	}
	const rest = [...counts.keys()].filter((name) => !named.has(name)).sort();
	for (const name of rest) {
		const count = counts.get(name);
		if (count) parts.push(`${count} ${name}`);
	}
	return `${total} ${total === 1 ? 'element' : 'elements'}: ${parts.join(', ')}`;
}

function appendCapped(lines: string[], title: string, items: readonly string[], limit: number, singular: string, plural: string): void {
	if (items.length === 0) return;
	const shown = items.slice(0, limit);
	lines.push(title, ...shown.map((item) => `- ${clip(item)}`));
	const extra = items.length - shown.length;
	if (extra > 0) lines.push(`${extra} more ${extra === 1 ? singular : plural} ${extra === 1 ? 'is' : 'are'} not listed.`);
}

function elementText(record: Record<string, unknown>): string {
	for (const key of ['rawText', 'originalText', 'text']) {
		const value = record[key];
		if (typeof value === 'string' && value.trim()) return value.trim();
	}
	return '';
}

function typeName(value: unknown): string {
	if (typeof value !== 'string') return 'other';
	const name = value.trim().toLowerCase();
	if (!/^[a-z0-9_-]{1,32}$/.test(name)) return 'other';
	return name;
}

function clip(text: string): string {
	const flat = flatten(text);
	return flat.length > READ_LINE_LIMIT ? `${flat.slice(0, READ_LINE_LIMIT)}…` : flat;
}

function flatten(text: string): string {
	return text.replace(/\s+/g, ' ').replaceAll('"', "'").trim();
}

function stripDrawingExtension(name: string): string {
	const lower = name.toLowerCase();
	if (lower.endsWith('.excalidraw.md')) return name.slice(0, -'.excalidraw.md'.length);
	if (lower.endsWith('.excalidraw')) return name.slice(0, -'.excalidraw'.length);
	if (lower.endsWith('.md')) return name.slice(0, -3);
	return name;
}

function pngFromDataUrl(value: string): Uint8Array | { error: string } {
	const prefix = 'data:image/png;base64,';
	if (!value.startsWith(prefix)) return { error: EXPORT_SAVE_ERROR };
	try {
		const binary = atob(value.slice(prefix.length));
		if (!binary) return { error: EXPORT_SAVE_ERROR };
		const bytes = new Uint8Array(binary.length);
		for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
		return bytes;
	} catch {
		return { error: EXPORT_SAVE_ERROR };
	}
}

function svgText(value: string): string | { error: string } {
	const text = value.trim();
	if (text.startsWith('<svg') && text.includes('</svg>')) return text;
	return { error: EXPORT_SAVE_ERROR };
}

function outerHtml(value: unknown): string | null {
	if (!value || typeof value !== 'object') return null;
	if (!Object.prototype.hasOwnProperty.call(value, 'outerHTML')) return null;
	const html = (value as { outerHTML?: unknown }).outerHTML;
	return typeof html === 'string' ? html : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
	return value as Record<string, unknown>;
}
