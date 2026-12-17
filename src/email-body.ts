// The email note stays Markdown. Save and send turn it into an HTML part and a plain part.
// An image embed of a vault png, jpeg, gif, or webp is inlined. Another embed is an attachment.

export interface EmailImage {
	contentId: string;
	target: string;
	alt: string;
	width: string | null;
}

export interface EmailEmbed {
	target: string;
	filename: string;
}

export interface EmailRender {
	html: string;
	text: string;
	images: EmailImage[];
	embeds: EmailEmbed[];
}

const INLINE_IMAGE = new Set(['png', 'jpg', 'jpeg', 'gif', 'webp']);

export function renderEmailBody(markdown: string): EmailRender {
	const ctx: RenderCtx = { images: [], embeds: [] };
	const rendered = renderBlocks(markdown, ctx);
	return { html: rendered.html, text: rendered.text, images: ctx.images, embeds: ctx.embeds };
}

function renderBlocks(markdown: string, ctx: RenderCtx): { html: string; text: string } {
	const source = markdown.replace(/\r\n/g, '\n').replace(/^\uFEFF/, '');
	const lines = source.split('\n');
	const html: string[] = [];
	const text: string[] = [];
	let index = 0;
	while (index < lines.length) {
		const line = lines[index] ?? '';
		if (line.trim() === '') {
			index += 1;
			continue;
		}
		if (line.startsWith('```')) {
			const block = readFence(lines, index);
			html.push(`<pre><code>${escapeHtml(block.text)}</code></pre>`);
			text.push(block.text);
			index = block.next;
			continue;
		}
		const heading = /^(#{1,6})[ \t]+(.*)$/.exec(line);
		if (heading) {
			const level = heading[1]?.length ?? 1;
			const inline = renderInline(heading[2] ?? '', ctx);
			html.push(`<h${level}>${inline.html}</h${level}>`);
			text.push(inline.text);
			index += 1;
			continue;
		}
		if (/^>[ \t]?/.test(line)) {
			const block = readWhile(lines, index, (item) => /^>[ \t]?/.test(item));
			const inner = block.lines.map((item) => item.replace(/^>[ \t]?/, '')).join('\n');
			const rendered = renderBlocks(inner, ctx);
			html.push(`<blockquote>${rendered.html}</blockquote>`);
			text.push(rendered.text.split('\n').map((item) => (item.length > 0 ? `> ${item}` : '>')).join('\n'));
			index = block.next;
			continue;
		}
		if (isListLine(line)) {
			const ordered = /^\s*\d+\.[ \t]/.test(line);
			const block = readWhile(lines, index, (item) => isListLine(item) && /^\s*\d+\.[ \t]/.test(item) === ordered);
			const tag = ordered ? 'ol' : 'ul';
			const items = block.lines.map((item, itemIndex) => {
				const inline = renderInline(item.replace(/^\s*(?:[-*]|\d+\.)[ \t]+/, ''), ctx);
				const marker = ordered ? `${itemIndex + 1}. ` : '- ';
				return { html: `<li>${inline.html}</li>`, text: `${marker}${inline.text}` };
			});
			html.push(`<${tag}>${items.map((item) => item.html).join('')}</${tag}>`);
			text.push(items.map((item) => item.text).join('\n'));
			index = block.next;
			continue;
		}
		const block = readWhile(lines, index, (item) => item.trim() !== '' && !item.startsWith('```') && !/^(#{1,6})[ \t]/.test(item) && !/^>[ \t]?/.test(item) && !isListLine(item));
		const inline = renderInline(block.lines.join(' '), ctx);
		html.push(`<p>${inline.html}</p>`);
		text.push(inline.text);
		index = block.next;
	}
	return { html: html.join('\n'), text: text.join('\n\n') };
}

interface RenderCtx {
	images: EmailImage[];
	embeds: EmailEmbed[];
}

function readFence(lines: readonly string[], index: number): { text: string; next: number } {
	const body: string[] = [];
	let cursor = index + 1;
	while (cursor < lines.length && !(lines[cursor] ?? '').startsWith('```')) {
		body.push(lines[cursor] ?? '');
		cursor += 1;
	}
	if (cursor < lines.length) cursor += 1;
	return { text: body.join('\n'), next: cursor };
}

function readWhile(lines: readonly string[], index: number, take: (line: string) => boolean): { lines: string[]; next: number } {
	const taken: string[] = [];
	let cursor = index;
	while (cursor < lines.length && take(lines[cursor] ?? '')) {
		taken.push(lines[cursor] ?? '');
		cursor += 1;
	}
	return { lines: taken, next: cursor };
}

function isListLine(line: string): boolean {
	return /^\s*(?:[-*]|\d+\.)[ \t]+\S/.test(line);
}

function renderInline(input: string, ctx: RenderCtx): { html: string; text: string } {
	let html = '';
	let text = '';
	let index = 0;
	while (index < input.length) {
		const token = matchInline(input, index, ctx);
		if (token) {
			html += token.html;
			text += token.text;
			index += token.length;
			continue;
		}
		const ch = input[index] ?? '';
		html += escapeHtml(ch);
		text += ch;
		index += 1;
	}
	return { html, text };
}

interface Token {
	length: number;
	html: string;
	text: string;
}

function matchInline(input: string, index: number, ctx: RenderCtx): Token | null {
	const rest = input.slice(index);
	const code = /^`([^`\n]+)`/.exec(rest);
	if (code) {
		const inner = code[1] ?? '';
		return { length: code[0].length, html: `<code>${escapeHtml(inner)}</code>`, text: inner };
	}
	const embed = /^!\[\[([^\]|#]+?)((?:\|[^\]]+)*)\]\]/.exec(rest);
	if (embed) return embedToken(embed[0], embed[1] ?? '', embed[2] ?? '', ctx);
	const web = /^!\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)/.exec(rest);
	if (web) {
		const alt = web[1] ?? '';
		const url = web[2] ?? '';
		const name = alt || url;
		return { length: web[0].length, html: `<img src="${escapeHtml(url)}" alt="${escapeHtml(alt)}">`, text: `[image: ${name}]` };
	}
	const wiki = /^\[\[([^\]|#]+)(?:\|([^\]]+))?\]\]/.exec(rest);
	if (wiki) {
		const target = wiki[1]?.trim() ?? '';
		const alias = wiki[2]?.trim() || target.split('/').pop() || target;
		return { length: wiki[0].length, html: escapeHtml(alias), text: alias };
	}
	const link = /^\[([^\]]+)\]\(([^)\s]+)\)/.exec(rest);
	if (link) {
		const label = link[1] ?? '';
		const url = link[2] ?? '';
		const safe = /^(https?:|mailto:)/i.test(url);
		const html = safe ? `<a href="${escapeHtml(url)}">${escapeHtml(label)}</a>` : `${escapeHtml(label)} (${escapeHtml(url)})`;
		return { length: link[0].length, html, text: `${label} (${url})` };
	}
	const wrapped = matchWrap(rest, ctx, index > 0 && /\w/.test(input[index - 1] ?? ''));
	if (wrapped) return wrapped;
	return null;
}

function embedToken(raw: string, target: string, extra: string, ctx: RenderCtx): Token {
	const parts = extra.split('|').map((item) => item.trim()).filter((item) => item.length > 0);
	let alt = '';
	let width: string | null = null;
	for (const part of parts) {
		if (/^\d+$/.test(part) || /^\d+x\d+$/.test(part)) width = part.split('x')[0] ?? part;
		else if (!alt) alt = part;
	}
	const filename = target.split('/').pop() || target;
	const extension = filename.includes('.') ? filename.split('.').pop()?.toLowerCase() ?? '' : '';
	if (INLINE_IMAGE.has(extension)) {
		const contentId = `img${ctx.images.length + 1}@decaf`;
		const label = alt || filename;
		ctx.images.push({ contentId, target: target.trim(), alt: label, width });
		const widthAttr = width ? ` width="${width}"` : '';
		return {
			length: raw.length,
			html: `<img src="cid:${contentId}" alt="${escapeHtml(label)}"${widthAttr}>`,
			text: `[image: ${filename}]`,
		};
	}
	ctx.embeds.push({ target: target.trim(), filename });
	return { length: raw.length, html: escapeHtml(filename), text: filename };
}

function matchWrap(rest: string, ctx: RenderCtx, insideWord: boolean): Token | null {
	const markers: { marker: string; open: string; close: string }[] = [
		{ marker: '***', open: '<strong><em>', close: '</em></strong>' },
		{ marker: '___', open: '<strong><em>', close: '</em></strong>' },
		{ marker: '**', open: '<strong>', close: '</strong>' },
		{ marker: '__', open: '<strong>', close: '</strong>' },
		{ marker: '~~', open: '<s>', close: '</s>' },
		{ marker: '*', open: '<em>', close: '</em>' },
		{ marker: '_', open: '<em>', close: '</em>' },
	];
	for (const item of markers) {
		if (!rest.startsWith(item.marker)) continue;
		if ((item.marker === '_' || item.marker === '__' || item.marker === '___') && insideWord) continue;
		const end = rest.indexOf(item.marker, item.marker.length);
		if (end <= item.marker.length) continue;
		const inner = rest.slice(item.marker.length, end);
		if (!inner.trim() || inner.includes('`')) continue;
		const rendered = renderInline(inner, ctx);
		return { length: end + item.marker.length, html: `${item.open}${rendered.html}${item.close}`, text: rendered.text };
	}
	return null;
}

export function escapeHtml(value: string): string {
	return value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
