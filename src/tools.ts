// Tool names and argument parsing. Execution stays in vault-tools.ts.

export interface ParsedArgs {
	ok: true;
	value: Record<string, unknown>;
}

export interface ArgError {
	ok: false;
	error: string;
}

export const DECAF_TOOLS = [
	{
		type: 'function',
		function: {
			name: 'read_note',
			description: 'Read one vault note, or a text file in one extra root. The card does not include note bodies. Call this before answering about a note. A read stops at 100000 characters. Pass heading to read that section.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault path such as Folder/Note.md, a wikilink, or a path inside root.' },
					root: { type: 'string', description: 'Extra root id from the card. Omit to read a vault note.' },
					heading: { type: 'string', description: 'Heading of the section to return.' },
				},
				required: ['path'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'search',
			description: 'Search one root for text. Omit root to search Markdown notes in the vault, skipping .obsidian. Pass a root id to search that folder. Returns paths and a short excerpt.',
			parameters: {
				type: 'object',
				properties: {
					query: { type: 'string', description: 'Text to find.' },
					root: { type: 'string', description: 'Extra root id. Omit to search the vault.' },
				},
				required: ['query'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'links',
			description: 'List the notes a vault note links to, using Obsidian\'s link index.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault note path or wikilink.' },
				},
				required: ['path'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'backlinks',
			description: 'List vault notes that link to this note, using Obsidian\'s link index.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault note path or wikilink.' },
				},
				required: ['path'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'propose_edit',
			description: 'Ask the user to replace one exact passage in a vault note. This does not change the note. old_string must appear once. Do not use this on the chat note.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault note path or wikilink.' },
					old_string: { type: 'string', description: 'The exact passage to replace. Include enough surrounding text to match once.' },
					new_string: { type: 'string', description: 'The replacement. An empty string deletes the passage.' },
				},
				required: ['path', 'old_string', 'new_string'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'read_skill',
			description: 'Read one skill by the name in the card and follow that text for this turn. The card does not include the skill body. A Decaf skill ships with the plugin. A vault skill is a note the user wrote.',
			parameters: {
				type: 'object',
				properties: {
					name: { type: 'string', description: 'The skill name, such as find-notes.' },
				},
				required: ['name'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'web_search',
			description: 'Search the web. Returns a title, a URL, and a snippet for each hit. Nothing is written into the chat note.',
			parameters: {
				type: 'object',
				properties: {
					query: { type: 'string', description: 'Text to search for.' },
				},
				required: ['query'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'web_fetch',
			description: 'Fetch one http or https page and return its text. HTML is reduced to text. A private address is refused. Nothing is written into the chat note.',
			parameters: {
				type: 'object',
				properties: {
					url: { type: 'string', description: 'http or https address.' },
				},
				required: ['url'],
			},
		},
	},
];

export function parseArgs(raw: string): ParsedArgs | ArgError {
	try {
		const value = JSON.parse(raw) as unknown;
		if (!value || typeof value !== 'object' || Array.isArray(value)) return { ok: false, error: 'Tool arguments must be an object.' };
		return { ok: true, value: value as Record<string, unknown> };
	} catch {
		return { ok: false, error: 'Tool arguments were not valid JSON.' };
	}
}

export function argString(args: Record<string, unknown>, key: string): string | null {
	const value = args[key];
	if (typeof value !== 'string') return null;
	return value;
}

export function toolReminder(): string {
	const names = DECAF_TOOLS.map((tool) => tool.function.name).join(', ');
	return `Tools you can call on this turn: ${names}. web_search searches the web. web_fetch reads one public http or https page. search only searches the vault. An earlier reply that says one of these tools is missing is out of date.`;
}

export function toolStatus(name: string, rawArgs: string): string {
	const parsed = parseArgs(rawArgs);
	const args = parsed.ok ? parsed.value : {};
	const notePath = typeof args.path === 'string' ? args.path : '';
	const root = typeof args.root === 'string' ? args.root : '';
	if (name === 'read_note') return notePath ? `Reading ${notePath}…` : 'Reading a note…';
	if (name === 'search') return `Searching ${root || 'the vault'}…`;
	if (name === 'links') return 'Looking up links…';
	if (name === 'backlinks') return 'Looking up backlinks…';
	if (name === 'propose_edit') return notePath ? `Preparing an edit of ${notePath}…` : 'Preparing an edit…';
	if (name === 'read_skill') {
		const skillName = typeof args.name === 'string' ? args.name.trim() : '';
		return skillName ? `Reading the ${skillName} skill…` : 'Reading a skill…';
	}
	if (name === 'web_search') return 'Searching the web…';
	if (name === 'web_fetch') {
		const address = typeof args.url === 'string' ? args.url.trim() : '';
		return address ? `Fetching ${address}…` : 'Fetching a page…';
	}
	return 'Decaf is writing…';
}
