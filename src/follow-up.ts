// What Ctrl+Enter does with the composer. While a reply is being written, a
// note waits in the queue. An empty composer sends the first queued note now.

export type FollowUpAction = 'ignore' | 'send' | 'queue' | 'read-now';

export function followUpAction(writing: boolean, draft: string, queued: number): FollowUpAction {
	const text = draft.trim().length > 0;
	const waiting = queued > 0;
	if (!writing) return text || waiting ? 'send' : 'ignore';
	if (text) return 'queue';
	if (waiting) return 'read-now';
	return 'ignore';
}

export function joinFollowUps(items: readonly string[]): string {
	return items.map((item) => item.trim()).filter((item) => item.length > 0).join('\n\n');
}

export function queuePreview(text: string, limit = 160): string {
	const line = text.replace(/\s+/g, ' ').trim();
	if (line.length <= limit) return line;
	const keep = Math.max(1, limit - 1);
	return `${line.slice(0, keep)}…`;
}
