// A Decaf chat is a Markdown note.
// Frontmatter `decaf: chat` marks it. `decaf-account` is the connection id.
// An older note may still say `account`. Reading accepts that until it is rewritten.
// Optional `model`, `context`, and `effort` choose that note's model.
// Optional `decaf-approve` is `smart` or `always`. Absent means ask.
// Turns are `#### You` and `#### Decaf` headings, so a message can use
// `#`, `##`, and `###` to group a long chat. A heading may carry the local
// time in an HTML comment: `#### You <!-- 2026-11-29 15:04 -->`.
// A Decaf turn records that run on the following lines, one comment each.
// Optional counts are decaf-prompt, decaf-cached, decaf-completion, decaf-reasoning-tokens, and decaf-calls.
// The prompt is the last model call. Cached and reasoning tokens are omitted when the server did not send them.
// The call count is omitted when it was not recorded. A prompt without one adds every model call in that reply.
// The block ends at the first blank line, and the reply begins there.
// Text before the first turn is preamble.
// A message may contain those same headings. They are marked so they stay in the message.

import { contextDetail, contextLabel, parseContext, summarizeChoice } from './models';
import { usageCount, type ChatUsage } from './usage';

export interface ChatRun {
	account: string | null;
	model: string | null;
	context: number | null;
	effort: string | null;
	usage?: ChatUsage | null;
}

export interface ChatMessage {
	role: 'user' | 'assistant';
	content: string;
	sentAt: string | null;
	run: ChatRun | null;
}

export interface ParsedChat {
	preamble: string;
	messages: ChatMessage[];
}

const ROLE_HEADING = /^#### (You|Decaf)(?:[ \t]+<!--[ \t]*(\d{4}-\d{2}-\d{2} \d{2}:\d{2})[ \t]*-->)?[ \t]*$/;

export function newChatDocument(accountId?: string | null, approval: ApprovalMode = 'ask'): string {
	let document = '---\ndecaf: chat\n---\n';
	if (accountId) document = setChatAccount(document, accountId);
	return setChatApproval(document, approval);
}

export function isDecafChatMarkdown(markdown: string): boolean {
	const frontmatter = frontmatterBlock(markdown);
	if (frontmatter === null) return false;
	return /^\s*decaf:\s*["']?chat["']?\s*$/m.test(frontmatter);
}

export function chatPageKeepsFile(extension: string, chat: boolean): boolean {
	return extension === 'md' && chat;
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

export type ApprovalMode = 'ask' | 'smart' | 'always';

export function frontmatterApproval(markdown: string): ApprovalMode {
	const value = frontmatterValue(markdown, 'decaf-approve')?.toLowerCase();
	if (value === 'smart' || value === 'always') return value;
	return 'ask';
}

export function setChatApproval(markdown: string, mode: ApprovalMode): string {
	if (mode === 'ask') return removeFrontmatterKey(markdown, 'decaf-approve');
	return setFrontmatterValue(markdown, 'decaf-approve', mode);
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
		const body = trimBlock(current.lines);
		const taken = current.role === 'assistant' ? takeRun(body) : { run: null, content: body };
		messages.push({ role: current.role, sentAt: current.sentAt, content: taken.content, run: taken.run });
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

export function appendMessage(markdown: string, role: ChatMessage['role'], content: string, sentAt: Date = new Date(), run: ChatRun | null = null): string {
	const heading = role === 'user' ? '#### You' : '#### Decaf';
	const newline = markdown.includes('\r\n') ? '\r\n' : '\n';
	const base = markdown.replace(/(?:\r?\n)+$/u, '');
	const body = protectTurnHeadings(content.trim());
	const recorded = role === 'assistant' ? formatRun(run, newline) : '';
	return `${base}${newline}${newline}${heading} <!-- ${messageStamp(sentAt)} -->${recorded}${newline}${newline}${body}${newline}`;
}

// The window shows these beside the clock. The account label is the name, or the id when the account is gone.
export function runMarks(run: ChatRun, accountLabel: string): { text: string; title: string }[] {
	const marks: { text: string; title: string }[] = [];
	if (run.account && accountLabel) marks.push({ text: accountLabel, title: run.account });
	if (run.model) {
		const summary = summarizeChoice({ model: run.model, context: run.context, effort: run.effort });
		if (summary.name) marks.push({ text: summary.name, title: run.model });
		if (summary.context) marks.push({ text: summary.context, title: summary.contextTitle ?? '' });
		if (summary.effort) marks.push({ text: summary.effort, title: run.effort ?? '' });
		return marks;
	}
	if (run.context) marks.push({ text: contextLabel(run.context), title: contextDetail(run.context) });
	if (run.effort) marks.push({ text: run.effort, title: run.effort });
	return marks;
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

const RUN_LINE = /^[ \t]*<!--[ \t]*decaf-([a-z0-9-]+):[ \t]+(.*?)[ \t]*-->[ \t]*$/;

function formatRun(run: ChatRun | null, newline: string): string {
	if (!run) return '';
	const usage = run.usage ?? null;
	const lines = [
		runLine('account', run.account),
		runLine('model', run.model),
		runLine('context', run.context ? String(run.context) : null),
		runLine('effort', run.effort),
		usage ? runLine('prompt', String(usage.prompt)) : null,
		usage && usage.cached !== null ? runLine('cached', String(usage.cached)) : null,
		usage ? runLine('completion', String(usage.completion)) : null,
		usage && usage.reasoning !== null ? runLine('reasoning-tokens', String(usage.reasoning)) : null,
		usage?.calls ? runLine('calls', String(usage.calls)) : null,
	].filter((line): line is string => line !== null);
	if (lines.length === 0) return '';
	return `${newline}${lines.join(newline)}`;
}

function runLine(key: string, value: string | null): string | null {
	if (!value) return null;
	const scalar = writeRunValue(value);
	if (!scalar) return null;
	return `<!-- decaf-${key}: ${scalar} -->`;
}

function writeRunValue(value: string): string | null {
	const trimmed = value.trim();
	if (!trimmed || trimmed.includes('-->') || /[\r\n]/.test(trimmed)) return null;
	if (/^[^\s"]+$/.test(trimmed)) return trimmed;
	const quoted = JSON.stringify(trimmed);
	if (quoted.includes('-->')) return null;
	return quoted;
}

// Run comments sit against the heading. A blank line ends them, so a reply that starts with the same comment stays in the reply.
function takeRun(content: string): { run: ChatRun | null; content: string } {
	if (!content) return { run: null, content };
	const lines = content.split('\n');
	const run: ChatRun = { account: null, model: null, context: null, effort: null };
	let index = 0;
	while (index < lines.length) {
		const line = lines[index] ?? '';
		if (line.trim() === '') break;
		const parsed = parseRunLine(line);
		if (!parsed) break;
		applyRun(run, parsed);
		index += 1;
	}
	if (index === 0) return { run: null, content };
	while (index < lines.length && (lines[index] ?? '').trim() === '') index += 1;
	return { run: runOrNull(run), content: lines.slice(index).join('\n') };
}

function parseRunLine(line: string): { key: string; value: string } | null {
	const match = RUN_LINE.exec(line);
	const key = match?.[1];
	if (!key) return null;
	return { key, value: readRunValue(match?.[2] ?? '') ?? '' };
}

function readRunValue(raw: string): string | null {
	const trimmed = raw.trim();
	if (!trimmed) return null;
	if (trimmed.startsWith('"')) {
		try {
			const parsed = JSON.parse(trimmed) as unknown;
			if (typeof parsed !== 'string') return null;
			const value = parsed.trim();
			return value.length > 0 ? value : null;
		} catch {
			return null;
		}
	}
	return trimmed;
}

function applyRun(run: ChatRun, parsed: { key: string; value: string }): void {
	if (!parsed.value) return;
	if (parsed.key === 'account') run.account = parsed.value;
	else if (parsed.key === 'model') run.model = parsed.value;
	else if (parsed.key === 'context') run.context = parseContext(parsed.value);
	else if (parsed.key === 'effort') run.effort = parsed.value;
	else applyUsage(run, parsed.key, parsed.value);
}

function applyUsage(run: ChatRun, key: string, value: string): void {
	const count = usageCount(value);
	if (count === null) return;
	if (key !== 'prompt' && key !== 'cached' && key !== 'completion' && key !== 'reasoning-tokens' && key !== 'calls') return;
	const usage = run.usage ?? { prompt: 0, cached: null, completion: 0, reasoning: null };
	if (key === 'prompt') usage.prompt = count;
	else if (key === 'cached') usage.cached = count;
	else if (key === 'completion') usage.completion = count;
	else if (key === 'calls') usage.calls = count;
	else usage.reasoning = count;
	run.usage = usage;
}

function runOrNull(run: ChatRun): ChatRun | null {
	if (!run.usage) delete run.usage;
	if (!run.account && !run.model && !run.context && !run.effort && !run.usage) return null;
	return run;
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
