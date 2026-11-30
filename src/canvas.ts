// A canvas outline. The file is JSON. Nothing here talks to Obsidian.

export const CANVAS_LIMIT = 40;

interface CanvasNode {
	id?: string;
	type?: string;
	text?: string;
	file?: string;
	subpath?: string;
	url?: string;
	label?: string;
}

interface CanvasEdge {
	fromNode?: string;
	toNode?: string;
	label?: string;
}

export function formatCanvas(text: string, limit = CANVAS_LIMIT): string {
	let data: unknown;
	try {
		data = JSON.parse(text);
	} catch {
		return 'That canvas could not be read.';
	}
	if (!data || typeof data !== 'object') return 'That canvas could not be read.';
	const record = data as { nodes?: unknown; edges?: unknown };
	const nodes = Array.isArray(record.nodes) ? record.nodes.filter(isNode) : [];
	const edges = Array.isArray(record.edges) ? record.edges.filter(isEdge) : [];
	if (nodes.length === 0) return 'This canvas has no nodes.';
	const labels = new Map<string, string>();
	for (const node of nodes) labels.set(node.id ?? '', nodeLabel(node));
	const shown = nodes.slice(0, limit);
	const lines = ['Nodes:', ...shown.map((node) => `- ${nodeLabel(node)}`)];
	if (nodes.length > shown.length) lines.push(`${nodes.length - shown.length} more nodes are not listed.`);
	if (edges.length > 0) {
		lines.push('Edges:');
		const edgeShown = edges.slice(0, limit);
		for (const edge of edgeShown) {
			const from = labels.get(edge.fromNode ?? '') || edge.fromNode || 'node';
			const to = labels.get(edge.toNode ?? '') || edge.toNode || 'node';
			const label = edge.label?.trim() ? ` (${edge.label.trim()})` : '';
			lines.push(`- ${from} -> ${to}${label}`);
		}
		if (edges.length > edgeShown.length) lines.push(`${edges.length - edgeShown.length} more edges are not listed.`);
	}
	return lines.join('\n');
}

function isNode(value: unknown): value is CanvasNode {
	return Boolean(value) && typeof value === 'object';
}

function isEdge(value: unknown): value is CanvasEdge {
	return Boolean(value) && typeof value === 'object';
}

function nodeLabel(node: CanvasNode): string {
	if (node.type === 'file' && node.file) return node.subpath ? `${node.file}${node.subpath.startsWith('#') ? node.subpath : `#${node.subpath}`}` : node.file;
	if (node.type === 'link' && node.url) return node.url;
	if (node.type === 'group') return node.label?.trim() || 'group';
	const text = (node.text ?? node.label ?? '').replace(/\s+/g, ' ').trim();
	if (!text) return node.type || 'node';
	return text.length > 80 ? `${text.slice(0, 80)}…` : text;
}
