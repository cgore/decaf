// Rewrites links that point at one heading. Nothing here talks to Obsidian.

import { linkHeading, linkPath } from './vault-query';

const WIKI = /(!?)\[\[([^\]]+)\]\]/g;
const MARKDOWN = /(\[[^\]]*\]\()([^)\s]+)(\))/g;

export interface LinkStyle {
	markdown: boolean;
	format: 'shortest' | 'relative' | 'absolute';
}

export function relativeNotePath(fromPath: string, toPath: string): string {
	const fromDir = fromPath.includes('/') ? fromPath.slice(0, fromPath.lastIndexOf('/')) : '';
	const fromParts = fromDir ? fromDir.split('/') : [];
	const toParts = toPath.split('/');
	let shared = 0;
	while (shared < fromParts.length && shared < toParts.length && fromParts[shared] === toParts[shared]) shared += 1;
	const up = fromParts.slice(shared).map(() => '..');
	const down = toParts.slice(shared);
	return [...up, ...down].join('/') || toParts[toParts.length - 1] || toPath;
}

export function movedHeadingLink(sourcePath: string, destPath: string, heading: string, style: LinkStyle): string {
	const name = destPath.split('/').pop()?.replace(/\.md$/i, '') ?? destPath;
	const full = destPath.replace(/\.md$/i, '');
	if (style.markdown) {
		const url = style.format === 'absolute' ? destPath : relativeNotePath(sourcePath, destPath);
		return `[${name}](${url}#${encodeURIComponent(heading)})`;
	}
	const target = style.format === 'relative'
		? relativeNotePath(sourcePath, destPath).replace(/\.md$/i, '')
		: style.format === 'shortest' ? name : full;
	return `[[${target}#${heading}]]`;
}

export function movedWikiTarget(destPath: string, heading: string): string {
	return `${destPath.replace(/\.md$/i, '')}#${heading}`;
}

export function movedMarkdownUrl(sourcePath: string, destPath: string, heading: string): string {
	return `${relativeNotePath(sourcePath, destPath)}#${encodeURIComponent(heading)}`;
}

export function rewriteMovedHeading(markdown: string, heading: string, pointsAt: (linkPath: string) => boolean, wikiTarget: string, markdownUrl: string): string {
	return mapProse(markdown, (prose) => rewriteMovedMarkdown(rewriteMovedWikilinks(prose, heading, pointsAt, wikiTarget), heading, pointsAt, markdownUrl));
}

function rewriteMovedWikilinks(text: string, heading: string, pointsAt: (linkPath: string) => boolean, wikiTarget: string): string {
	return text.replace(WIKI, (full, bang: string, inner: string) => {
		const pipe = inner.indexOf('|');
		const target = pipe < 0 ? inner : inner.slice(0, pipe);
		const alias = pipe < 0 ? '' : inner.slice(pipe);
		if (!linkHeading(target, heading) || !pointsAt(decodeLink(linkPath(target)))) return full;
		return `${bang}[[${wikiTarget}${alias}]]`;
	});
}

function rewriteMovedMarkdown(text: string, heading: string, pointsAt: (linkPath: string) => boolean, markdownUrl: string): string {
	return text.replace(MARKDOWN, (full, start: string, destination: string, end: string) => {
		if (!linkHeading(destination, heading) || !pointsAt(decodeLink(linkPath(destination)))) return full;
		return `${start}${markdownUrl}${end}`;
	});
}

export function rewriteHeadingLinks(markdown: string, from: string, to: string, pointsAt: (linkPath: string) => boolean): string {
	return mapProse(markdown, (prose) => rewriteMarkdownLinks(rewriteWikilinks(prose, from, to, pointsAt), from, to, pointsAt));
}

function rewriteWikilinks(text: string, from: string, to: string, pointsAt: (linkPath: string) => boolean): string {
	return text.replace(WIKI, (full, bang: string, inner: string) => {
		const pipe = inner.indexOf('|');
		const target = pipe < 0 ? inner : inner.slice(0, pipe);
		const alias = pipe < 0 ? '' : inner.slice(pipe);
		if (!linkHeading(target, from) || !pointsAt(decodeLink(linkPath(target)))) return full;
		return `${bang}[[${withHeading(target, to)}${alias}]]`;
	});
}

function rewriteMarkdownLinks(text: string, from: string, to: string, pointsAt: (linkPath: string) => boolean): string {
	return text.replace(MARKDOWN, (full, start: string, destination: string, end: string) => {
		if (!linkHeading(destination, from) || !pointsAt(decodeLink(linkPath(destination)))) return full;
		return `${start}${withHeading(destination, encodeURIComponent(to))}${end}`;
	});
}

function withHeading(target: string, title: string): string {
	const hash = target.indexOf('#');
	if (hash < 0) return target;
	const pathPart = target.slice(0, hash);
	const sub = target.slice(hash + 1);
	const extra = sub.indexOf('#');
	const rest = extra < 0 ? '' : sub.slice(extra);
	return `${pathPart}#${title}${rest}`;
}

function decodeLink(value: string): string {
	const text = value.trim();
	try {
		return decodeURIComponent(text);
	} catch {
		return text;
	}
}

function mapProse(markdown: string, rewrite: (text: string) => string): string {
	const fence = /```[\s\S]*?```|~~~[\s\S]*?~~~/g;
	let out = '';
	let last = 0;
	for (const match of markdown.matchAll(fence)) {
		const index = match.index ?? 0;
		out += rewriteInline(markdown.slice(last, index), rewrite);
		out += match[0];
		last = index + match[0].length;
	}
	return out + rewriteInline(markdown.slice(last), rewrite);
}

function rewriteInline(text: string, rewrite: (text: string) => string): string {
	const inline = /`[^`\n]+`/g;
	let out = '';
	let last = 0;
	for (const match of text.matchAll(inline)) {
		const index = match.index ?? 0;
		out += rewrite(text.slice(last, index));
		out += match[0];
		last = index + match[0].length;
	}
	return out + rewrite(text.slice(last));
}
