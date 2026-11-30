// A Decaf chat is a Markdown note.
// Frontmatter `decaf: chat` marks it. `decaf-account` is the connection id.
// An older note may still say `account`. Reading accepts that until it is rewritten.
// Optional `model`, `context`, and `effort` choose that note's model.
// Turns are `#### You` and `#### Decaf` headings, so a message can use
// `#`, `##`, and `###` to group a long chat. A heading may carry the local
// time in an HTML comment: `#### You <!-- 2026-11-29 15:04 -->`.
// Text before the first turn is preamble.
// A message may contain those same headings. They are marked so they stay in the message.

export interface ChatMessage {
	role: 'user' | 'assistant';
	content: string;
	sentAt: string | null;
}

export interface ParsedChat {
	preamble: string;
	messages: ChatMessage[];
}

const ROLE_HEADING = /^#### (You|Decaf)(?:[ \t]+<!--[ \t]*(\d{4}-\d{2}-\d{2} \d{2}:\d{2})[ \t]*-->)?[ \t]*$/;

export function newChatDocument(accountId?: string | null): string {
	const document = '---\ndecaf: chat\n---\n';
	if (!accountId) return document;
	return setChatAccount(document, accountId);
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
	return frontmatterValue(markdown, 'decaf-account') ?? frontmatterValue(markdown, 'account');
}

export function setChatAccount(markdown: string, accountId: string): string {
	return removeFrontmatterKey(setFrontmatterValue(markdown, 'decaf-account', accountId), 'account');
}

export function setChatChoice(markdown: string, choice: { model: string; context: number | null; effort: string | null }): string {
	let next = setFrontmatterValue(markdown, 'model', choice.model);
	if (choice.context) next = setFrontmatterValue(next, 'context', String(choice.context));
	if (choice.effort) next = setFrontmatterValue(next, 'effort', choice.effort);
	return next;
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
	let current: { role: ChatMessage['role']; sentAt: string | null; lines: string[] } | null = null;
	let fence: string | null = null;

	const push = () => {
		if (!current) return;
		messages.push({ role: current.role, sentAt: current.sentAt, content: trimBlock(current.lines) });
		current = null;
	};

	const keep = (line: string) => {
		(current ? current.lines : preamble).push(current ? revealTurnLine(line) : line);
	};

	for (const line of lines) {
		if (fence) {
			keep(line);
			if (closesFence(line, fence)) fence = null;
			continue;
		}
		const opened = openingFence(line);
		if (opened) {
			fence = opened;
			keep(line);
			continue;
		}
		const turned = roleOf(line);
		if (turned) {
			push();
			current = { role: turned.role, sentAt: turned.sentAt, lines: [] };
			continue;
		}
		keep(line);
	}
	push();

	return { preamble: trimBlock(preamble), messages };
}

const REASONING_START = '<!-- decaf-reasoning:start -->';
const REASONING_END = '<!-- decaf-reasoning:end -->';

export function withReasoning(reasoning: string | null, answer: string): string {
	const body = answer.trim();
	const think = (reasoning?.trim() ?? '').split(REASONING_END).join('decaf-reasoning:end');
	if (!think) return body;
	const block = `${REASONING_START}\n${think}\n${REASONING_END}`;
	return body ? `${block}\n\n${body}` : block;
}

export function splitReasoning(content: string): { reasoning: string | null; answer: string } {
	const start = content.indexOf(REASONING_START);
	if (start < 0) return { reasoning: null, answer: content };
	const from = start + REASONING_START.length;
	const end = content.indexOf(REASONING_END, from);
	if (end < 0) return { reasoning: null, answer: content };
	const reasoning = content.slice(from, end).trim();
	const answer = `${content.slice(0, start)}${content.slice(end + REASONING_END.length)}`.trim();
	return { reasoning: reasoning.length > 0 ? reasoning : null, answer };
}

export function spokenForModel(role: ChatMessage['role'], content: string): string {
	if (role !== 'assistant') return content;
	return splitReasoning(content).answer;
}

// A blank line outside a fence ends a block that will not change. The tail stays open.
export function stableStreamCut(source: string): number {
	let fence: string | null = null;
	let lineStart = 0;
	let cut = 0;
	const length = source.length;
	while (lineStart < length) {
		let lineEnd = source.indexOf('\n', lineStart);
		if (lineEnd < 0) lineEnd = length;
		const line = source.slice(lineStart, lineEnd).replace(/\r$/, '');
		if (fence) {
			if (closesFence(line, fence)) fence = null;
		} else {
			const opened = openingFence(line);
			if (opened) fence = opened;
		}
		const next = lineEnd < length ? lineEnd + 1 : length;
		if (!fence && line.trim() === '' && next < length) cut = next;
		if (lineEnd >= length) break;
		lineStart = next;
	}
	return cut;
}

export function closeOpenFence(source: string): string {
	const newline = source.includes('\r\n') ? '\r\n' : '\n';
	let fence: string | null = null;
	for (const line of source.split(/\r?\n/)) {
		if (fence) {
			if (closesFence(line, fence)) fence = null;
			continue;
		}
		const opened = openingFence(line);
		if (opened) fence = opened;
	}
	if (!fence) return source;
	return `${source.replace(/(?:\r?\n)+$/u, '')}${newline}${fence}`;
}

export function appendMessage(markdown: string, role: ChatMessage['role'], content: string, sentAt: Date = new Date()): string {
	const heading = role === 'user' ? '#### You' : '#### Decaf';
	const newline = markdown.includes('\r\n') ? '\r\n' : '\n';
	const base = markdown.replace(/(?:\r?\n)+$/u, '');
	const body = protectTurnHeadings(content.trim());
	return `${base}${newline}${newline}${heading} <!-- ${messageStamp(sentAt)} -->${newline}${newline}${body}${newline}`;
}

// Today's turns show the clock. Older turns keep the date so a long note stays placeable.
export function formatMessageTime(sentAt: string | null, now: Date): string | null {
	if (!sentAt || !/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(sentAt)) return null;
	const today = messageStamp(now).slice(0, 10);
	return sentAt.startsWith(today) ? sentAt.slice(11) : sentAt;
}

export function messageStamp(now: Date): string {
	const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
	return `${date} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

export function chatBaseName(now: Date): string {
	const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
	const time = `${pad(now.getHours())}${pad(now.getMinutes())}`;
	return `Decaf Chat ${date} ${time}`;
}

function pad(value: number): string {
	return String(value).padStart(2, '0');
}

export function removeFrontmatterKey(markdown: string, key: string): string {
	const source = withoutBom(markdown).replace(/\r\n/g, '\n');
	const newline = withoutBom(markdown).includes('\r\n') ? '\r\n' : '\n';
	const match = /^---\n([\s\S]*?)\n---/.exec(source);
	const matched = match?.[0];
	const block = match?.[1];
	if (!match || match.index !== 0 || block === undefined || matched === undefined) return markdown;
	const keyRe = new RegExp(`^\\s*${escapeRegExp(key)}:[^\\n]*\\n?`, 'm');
	if (!keyRe.test(block)) return markdown;
	const cleaned = block.replace(keyRe, '').replace(/\n+$/u, '');
	const next = `---\n${cleaned}\n---${source.slice(match.index + matched.length)}`;
	return newline === '\r\n' ? next.replace(/\n/g, '\r\n') : next;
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

// Reading view hides this comment. Parsing removes it, so the message text stays the pasted Markdown.
const LITERAL_TURN = /[ \t]*<!--[ \t]*not a turn[ \t]*-->[ \t]*$/;

function protectTurnHeadings(body: string): string {
	const newline = body.includes('\r\n') ? '\r\n' : '\n';
	return body.split(/\r?\n/).map((line) => (roleOf(line) ? `${line} <!-- not a turn -->` : line)).join(newline);
}

function revealTurnLine(line: string): string {
	const stripped = line.replace(LITERAL_TURN, '');
	return stripped !== line && roleOf(stripped) ? stripped : line;
}

function roleOf(line: string): { role: ChatMessage['role']; sentAt: string | null } | null {
	const match = ROLE_HEADING.exec(line);
	const name = match?.[1];
	if (name !== 'You' && name !== 'Decaf') return null;
	return { role: name === 'You' ? 'user' : 'assistant', sentAt: match?.[2] ?? null };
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
