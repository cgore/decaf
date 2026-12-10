// Extra roots live in a chat's frontmatter under `decaf-roots`.
// A list of wikilinks names root notes. An older chat keeps a map of
// root id, then machine name, then that machine's folder.
// Other frontmatter lines are left as they are.

import path from 'path';

export interface RootEntry {
	machines: string[];
	paths: Record<string, string>;
}

export interface RootMap {
	ids: string[];
	byId: Record<string, RootEntry>;
}

export interface ReadRoots {
	map: RootMap;
	links: string[] | null;
	error: string | null;
}

const ROOTS_KEY = 'decaf-roots';
const UNREADABLE = 'decaf-roots could not be read.';

export function emptyRootMap(): RootMap {
	return { ids: [], byId: {} };
}

export function readRoots(markdown: string): ReadRoots {
	const body = frontmatterBody(markdown);
	if (body === null) return emptyRead();
	const lines = body.split('\n');
	const start = lines.findIndex((line) => /^decaf-roots\s*:/.test(line));
	if (start < 0) return emptyRead();
	const inline = lines[start]?.replace(/^decaf-roots\s*:/, '').trim() ?? '';
	if (inline === '{}') return emptyRead();
	if (inline === '[]') return { map: emptyRootMap(), links: [], error: null };
	if (inline) return unreadable();
	const block: string[] = [];
	for (let i = start + 1; i < lines.length; i += 1) {
		const line = lines[i] ?? '';
		if (line.trim() === '') {
			let next = i + 1;
			while (next < lines.length && (lines[next] ?? '').trim() === '') next += 1;
			const following = lines[next];
			if (following === undefined || !/^\s/.test(following)) break;
			continue;
		}
		if (!/^\s/.test(line)) break;
		block.push(line);
	}
	const links = parseLinkBlock(block);
	if (links === null) return unreadable();
	if (links !== 'map') return { map: emptyRootMap(), links, error: null };
	const parsed = parseBlock(block);
	if (!parsed) return unreadable();
	return { map: parsed, links: null, error: null };
}

export function writeRoots(markdown: string, map: RootMap): string {
	return applyRootsBlock(markdown, renderBlock(map));
}

export function writeRootLinks(markdown: string, links: readonly string[]): string {
	return applyRootsBlock(markdown, renderLinks(links));
}

function emptyRead(): ReadRoots {
	return { map: emptyRootMap(), links: null, error: null };
}

function unreadable(): ReadRoots {
	return { map: emptyRootMap(), links: null, error: UNREADABLE };
}

function applyRootsBlock(markdown: string, block: string): string {
	const newline = markdown.includes('\r\n') ? '\r\n' : '\n';
	const source = markdown.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
	const match = /^---\n([\s\S]*?)\n---/.exec(source);
	if (!match || match.index !== 0 || match[1] === undefined) {
		if (!block) return markdown.charCodeAt(0) === 0xfeff ? markdown.slice(1) : markdown;
		const next = `---\n${block}\n---\n${source}`;
		return newline === '\r\n' ? next.replace(/\n/g, '\r\n') : next;
	}
	const stripped = stripRoots(match[1]).replace(/\n+$/u, '');
	const body = block ? insertBlock(stripped, block) : stripped;
	const next = `---\n${body}\n---${source.slice(match.index + match[0].length)}`;
	return newline === '\r\n' ? next.replace(/\n/g, '\r\n') : next;
}

export function setMachinePath(map: RootMap, id: string, machine: string, folder: string): RootMap {
	const next = cloneMap(map);
	const entry = next.byId[id] ?? { machines: [], paths: {} };
	if (!next.byId[id]) next.ids.push(id);
	if (!entry.machines.includes(machine)) entry.machines.push(machine);
	entry.paths[machine] = folder;
	next.byId[id] = entry;
	return next;
}

export function clearMachine(map: RootMap, id: string, machine: string): RootMap {
	const entry = map.byId[id];
	if (!entry) return cloneMap(map);
	const next = cloneMap(map);
	const kept = next.byId[id];
	if (!kept) return next;
	kept.machines = kept.machines.filter((item) => item !== machine);
	delete kept.paths[machine];
	return next;
}

export function removeRoot(map: RootMap, id: string): RootMap {
	const next = cloneMap(map);
	next.ids = next.ids.filter((item) => item !== id);
	delete next.byId[id];
	return next;
}

export function rootIdFor(name: string, existing: readonly string[]): string {
	const slug = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
	if (slug) return slug;
	if (!existing.includes('root')) return 'root';
	for (let n = 2; n < 1000; n += 1) {
		const id = `root-${n}`;
		if (!existing.includes(id)) return id;
	}
	return `root-${existing.length + 1}`;
}

export function rootPathProblem(input: string, vaultRoot: string): string | null {
	const trimmed = input.trim();
	if (!trimmed) return 'Enter a folder path.';
	if (/^[A-Za-z]:[\\/]?$/.test(trimmed) || trimmed === '/' || /^\\+$/.test(trimmed)) return 'The path is a drive root.';
	if (!path.isAbsolute(trimmed)) return 'The path must be absolute.';
	const full = path.resolve(trimmed);
	if (isDriveRoot(full)) return 'The path is a drive root.';
	if (vaultRoot.trim() && isInsideOrEqual(full, path.resolve(vaultRoot))) return 'That folder is inside the vault.';
	return null;
}

function parseLinkBlock(lines: string[]): string[] | 'map' | null {
	const items = lines.map((line) => line.trim()).filter((line) => line.length > 0);
	if (items.length === 0) return 'map';
	const links: string[] = [];
	for (const item of items) {
		const link = linkTarget(item);
		if (link === null) return links.length > 0 ? null : 'map';
		links.push(link);
	}
	return links;
}

function linkTarget(text: string): string | null {
	if (!text.startsWith('-')) return null;
	let rest = text.slice(1).trim();
	if (rest.startsWith("'") && rest.endsWith("'") && rest.length >= 2) rest = rest.slice(1, -1).replace(/''/g, "'");
	else if (rest.startsWith('"') && rest.endsWith('"') && rest.length >= 2) rest = rest.slice(1, -1);
	const match = /^\[\[([^\]|#]+?)(?:#[^\]|]*)?(?:\|[^\]]*)?\]\]$/.exec(rest.trim());
	const target = match?.[1]?.trim() ?? '';
	return target ? target : null;
}

function renderLinks(links: readonly string[]): string {
	if (links.length === 0) return '';
	const lines = [`${ROOTS_KEY}:`];
	for (const link of links) {
		const target = link.trim().replace(/\\/g, '/');
		lines.push(`  - ${quoteValue(`[[${target}]]`)}`);
	}
	return lines.join('\n');
}

function parseBlock(lines: string[]): RootMap | null {
	const map = emptyRootMap();
	let idIndent = -1;
	let current: string | null = null;
	for (const line of lines) {
		const indent = leading(line);
		const text = line.trim();
		const split = splitKey(text);
		if (!split) return null;
		if (split.value === null) {
			if (current !== null && indent > idIndent) return null;
			if (map.byId[split.key]) return null;
			idIndent = indent;
			current = split.key;
			map.ids.push(split.key);
			map.byId[split.key] = { machines: [], paths: {} };
			continue;
		}
		if (current === null || indent <= idIndent) return null;
		const entry = map.byId[current];
		if (!entry) return null;
		if (!entry.machines.includes(split.key)) entry.machines.push(split.key);
		entry.paths[split.key] = split.value;
	}
	return map;
}

function splitKey(text: string): { key: string; value: string | null } | null {
	const colon = separator(text);
	if (colon <= 0) return null;
	const key = unquote(text.slice(0, colon).trim());
	if (!key) return null;
	const raw = text.slice(colon + 1).trim();
	if (!raw) return { key, value: null };
	const value = unquote(raw);
	if (value === null) return null;
	return { key, value };
}

function separator(text: string): number {
	let i = 0;
	const quote = text[0];
	if (quote === "'" || quote === '"') {
		i = 1;
		while (i < text.length) {
			if (quote === "'" && text[i] === "'" && text[i + 1] === "'") {
				i += 2;
				continue;
			}
			if (quote === '"' && text[i] === '\\') {
				i += 2;
				continue;
			}
			if (text[i] === quote) {
				i += 1;
				break;
			}
			i += 1;
		}
	}
	return text.indexOf(':', i);
}

function unquote(raw: string): string | null {
	if (raw.startsWith("'") && raw.endsWith("'") && raw.length >= 2) return raw.slice(1, -1).replace(/''/g, "'");
	if (raw.startsWith('"') && raw.endsWith('"') && raw.length >= 2) {
		try {
			const parsed = JSON.parse(raw) as unknown;
			return typeof parsed === 'string' ? parsed : null;
		} catch {
			return null;
		}
	}
	if (raw === '|' || raw === '>' || raw.startsWith('|') || raw.startsWith('>')) return null;
	return raw;
}

function renderBlock(map: RootMap): string {
	if (map.ids.length === 0) return '';
	const lines = [ROOTS_KEY + ':'];
	for (const id of map.ids) {
		const entry = map.byId[id];
		if (!entry) continue;
		lines.push(`  ${quoteKey(id)}:`);
		for (const machine of entry.machines) {
			const folder = entry.paths[machine];
			if (folder === undefined) continue;
			lines.push(`    ${quoteKey(machine)}: ${quoteValue(folder)}`);
		}
	}
	return lines.join('\n');
}

function quoteKey(key: string): string {
	if (/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(key)) return key;
	return quoteValue(key);
}

function quoteValue(value: string): string {
	return `'${value.replace(/'/g, "''")}'`;
}

function stripRoots(body: string): string {
	const lines = body.split('\n');
	const start = lines.findIndex((line) => /^decaf-roots\s*:/.test(line));
	if (start < 0) return body;
	let end = start + 1;
	while (end < lines.length) {
		const line = lines[end] ?? '';
		if (line.trim() === '') {
			let next = end + 1;
			while (next < lines.length && (lines[next] ?? '').trim() === '') next += 1;
			const following = lines[next];
			if (following === undefined || !/^\s/.test(following)) break;
			end = next;
			continue;
		}
		if (!/^\s/.test(line)) break;
		end += 1;
	}
	const kept = [...lines.slice(0, start), ...lines.slice(end)];
	return kept.join('\n').replace(/\n{3,}/g, '\n\n');
}

function insertBlock(body: string, block: string): string {
	const lines = body.length > 0 ? body.split('\n') : [];
	const decaf = lines.findIndex((line) => /^\s*decaf\s*:/.test(line));
	if (decaf >= 0) {
		lines.splice(decaf + 1, 0, block);
		return lines.join('\n');
	}
	if (lines.length === 0) return block;
	return `${lines.join('\n').replace(/\n+$/u, '')}\n${block}`;
}

function frontmatterBody(markdown: string): string | null {
	const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(markdown.replace(/^\uFEFF/, ''));
	return match?.[1]?.replace(/\r\n/g, '\n') ?? null;
}

function leading(line: string): number {
	const match = /^\s*/.exec(line);
	return match?.[0].length ?? 0;
}

function cloneMap(map: RootMap): RootMap {
	const byId: Record<string, RootEntry> = {};
	for (const id of map.ids) {
		const entry = map.byId[id];
		if (!entry) continue;
		byId[id] = { machines: [...entry.machines], paths: { ...entry.paths } };
	}
	return { ids: [...map.ids], byId };
}

function isDriveRoot(full: string): boolean {
	const parsed = path.parse(full);
	return parsed.root === full || /^[A-Za-z]:[\\/]?$/.test(full);
}

function isInsideOrEqual(folder: string, vault: string): boolean {
	const left = folder.toLowerCase();
	const right = vault.toLowerCase();
	if (left === right) return true;
	const prefix = right.endsWith(path.sep) ? right : right + path.sep;
	return left.startsWith(prefix.toLowerCase());
}
