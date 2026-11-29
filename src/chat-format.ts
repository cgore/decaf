// A Decaf chat is a Markdown note.
// Frontmatter `decaf: chat` marks it. `account` is the connection id.
// Optional `model` overrides that account's model.
// Turns are `## You` and `## Decaf` headings. Text before the first turn is preamble.

export interface ChatMessage {
	role: 'user' | 'assistant';
	content: string;
}

export interface ParsedChat {
	preamble: string;
	messages: ChatMessage[];
}

const ROLE_HEADING = /^## (You|Decaf)[ \t]*$/;

export function newChatDocument(accountId?: string | null): string {
	const document = '---\ndecaf: chat\n---\n';
	if (!accountId) return document;
	return setFrontmatterValue(document, 'account', accountId);
}

export function isDecafChatMarkdown(markdown: string): boolean {
	const frontmatter = frontmatterBlock(markdown);
	if (frontmatter === null) return false;
	return /^\s*decaf:\s*["']?chat["']?\s*$/m.test(frontmatter);
}

export function frontmatterModel(markdown: string): string | null {
	return frontmatterValue(markdown, 'model');
}

export function frontmatterAccount(markdown: string): string | null {
	return frontmatterValue(markdown, 'account');
}

export function frontmatterValue(markdown: string, key: string): string | null {
	const frontmatter = frontmatterBlock(markdown);
	if (frontmatter === null) return null;
	const match = new RegExp(`^\\s*${escapeRegExp(key)}:\\s*(.+?)\\s*$`, 'm').exec(frontmatter);
	const raw = match?.[1]?.trim();
	if (!raw) return null;
	const quoted = /^(['"])(.*)\1$/.exec(raw);
	const value = (quoted?.[2] ?? raw).trim();
	return value.length > 0 ? value : null;
}

export function setFrontmatterValue(markdown: string, key: string, value: string): string {
	const source = withoutBom(markdown).replace(/\r\n/g, '\n');
	const newline = withoutBom(markdown).includes('\r\n') ? '\r\n' : '\n';
	const line = `${key}: ${yamlScalar(value)}`;
	const match = /^---\n([\s\S]*?)\n---/.exec(source);
	const matched = match?.[0];
	const block = match?.[1];
	const next = !match || match.index !== 0 || block === undefined || matched === undefined
		? `---\n${line}\n---\n${source}`
		: `---\n${upsertFrontmatterLine(block, key, line)}\n---${source.slice(match.index + matched.length)}`;
	return newline === '\r\n' ? next.replace(/\n/g, '\r\n') : next;
}

export function parseChat(markdown: string): ParsedChat {
	const body = stripFrontmatter(withoutBom(markdown));
	const lines = body.split(/\r?\n/);
	const preamble: string[] = [];
	const messages: ChatMessage[] = [];
	let current: { role: ChatMessage['role']; lines: string[] } | null = null;
	let fence: string | null = null;

	const push = () => {
		if (!current) return;
		messages.push({ role: current.role, content: trimBlock(current.lines) });
		current = null;
	};

	for (const line of lines) {
		if (fence) {
			(current ? current.lines : preamble).push(line);
			if (closesFence(line, fence)) fence = null;
			continue;
		}
		const opened = openingFence(line);
		if (opened) {
			fence = opened;
			(current ? current.lines : preamble).push(line);
			continue;
		}
		const role = roleOf(line);
		if (role) {
			push();
			current = { role, lines: [] };
			continue;
		}
		(current ? current.lines : preamble).push(line);
	}
	push();

	return { preamble: trimBlock(preamble), messages };
}

export function appendMessage(markdown: string, role: ChatMessage['role'], content: string): string {
	const heading = role === 'user' ? '## You' : '## Decaf';
	const newline = markdown.includes('\r\n') ? '\r\n' : '\n';
	const base = markdown.replace(/(?:\r?\n)+$/u, '');
	const body = content.trim();
	return `${base}${newline}${newline}${heading}${newline}${newline}${body}${newline}`;
}

export function chatBaseName(now: Date): string {
	const pad = (value: number) => String(value).padStart(2, '0');
	const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
	const time = `${pad(now.getHours())}${pad(now.getMinutes())}`;
	return `Decaf Chat ${date} ${time}`;
}

function upsertFrontmatterLine(block: string, key: string, line: string): string {
	const keyRe = new RegExp(`^\\s*${escapeRegExp(key)}:\\s*.*$`, 'm');
	if (keyRe.test(block)) return block.replace(keyRe, line);
	const decaf = /^(\s*decaf:\s*.*)$/m.exec(block);
	if (decaf && decaf.index !== undefined && decaf[1]) {
		const at = decaf.index + decaf[1].length;
		return `${block.slice(0, at)}\n${line}${block.slice(at)}`;
	}
	const trimmed = block.replace(/\n+$/u, '');
	return trimmed.length > 0 ? `${trimmed}\n${line}` : line;
}

function yamlScalar(value: string): string {
	if (/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(value)) return value;
	return JSON.stringify(value);
}

function escapeRegExp(value: string): string {
	return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function withoutBom(markdown: string): string {
	return markdown.charCodeAt(0) === 0xfeff ? markdown.slice(1) : markdown;
}

function frontmatterBlock(markdown: string): string | null {
	const match = /^---\r?\n([\s\S]*?)\r?\n---/.exec(withoutBom(markdown));
	return match?.[1] ?? null;
}

function stripFrontmatter(markdown: string): string {
	const match = /^---\r?\n[\s\S]*?\r?\n---\r?\n?/.exec(markdown);
	if (!match) return markdown;
	return markdown.slice(match[0].length);
}

function roleOf(line: string): ChatMessage['role'] | null {
	const match = ROLE_HEADING.exec(line);
	if (match?.[1] === 'You') return 'user';
	if (match?.[1] === 'Decaf') return 'assistant';
	return null;
}

function openingFence(line: string): string | null {
	const match = /^ {0,3}(`{3,}|~{3,})/.exec(line);
	return match?.[1] ?? null;
}

function closesFence(line: string, fence: string): boolean {
	const match = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(line);
	const marker = match?.[1];
	if (!marker) return false;
	return marker[0] === fence[0] && marker.length >= fence.length;
}

function trimBlock(lines: string[]): string {
	let start = 0;
	let end = lines.length;
	while (start < end && (lines[start] ?? '').trim() === '') start += 1;
	while (end > start && (lines[end - 1] ?? '').trim() === '') end -= 1;
	return lines.slice(start, end).join('\n');
}
