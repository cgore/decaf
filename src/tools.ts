// Tool names and argument parsing. Execution stays in vault-tools.ts.

import { GIT_TOOLS, gitToolStatus } from './git-catalog';
import { SERVICE_TOOLS, serviceToolStatus } from './service-catalog';

export interface ParsedArgs {
	ok: true;
	value: Record<string, unknown>;
}

export interface ArgError {
	ok: false;
	error: string;
}

export interface DecafTool {
	type: string;
	function: {
		name: string;
		description: string;
		parameters: object;
	};
}

export const DECAF_TOOLS: DecafTool[] = [
	{
		type: 'function',
		function: {
			name: 'read_note',
			description: 'Read one vault note, a text file in one extra root, or a PDF in either place. The card does not include note bodies. Call this before answering about a note or a PDF. A read stops at 100000 characters. Pass heading to read that section of a note, or an outline entry in a PDF. The section includes child headings unless include_children is false. Pass page to read one PDF page.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault path such as Folder/Note.md, a wikilink, a PDF path, or a path inside root.' },
					root: { type: 'string', description: 'Extra root id from the card. Omit to read a vault file.' },
					heading: { type: 'string', description: 'Heading of the section to return, or a PDF outline entry.' },
					include_children: { type: 'boolean', description: 'When reading a heading, include the child headings under it. Omit to include them. Pass false to stop at the first child heading.' },
					page: { type: 'number', description: 'One PDF page, starting at 1.' },
				},
				required: ['path'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'search',
			description: 'Search one root for text. Omit root to search Markdown notes and PDFs in the vault, skipping the configuration folder. Pass folder to search that vault folder and the notes under it. Pass a root id to search an extra root. Returns paths and a short excerpt, up to 20 matches. A PDF hit uses the page number. PDF search reads the first 30 pages of a file.',
			parameters: {
				type: 'object',
				properties: {
					query: { type: 'string', description: 'Text to find.' },
					root: { type: 'string', description: 'Extra root id. Omit to search the vault.' },
					folder: { type: 'string', description: 'Vault folder, such as People. Omit to search the whole vault. Omit root when you pass folder.' },
				},
				required: ['query'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'grep_search',
			description: 'Find every line in vault notes that contains one passage. The match ignores case. Pass folder to stay in that folder and the notes under it. The result stops at 20 lines unless max_results is set, and it never passes 100. This does not search PDFs.',
			parameters: {
				type: 'object',
				properties: {
					pattern: { type: 'string', description: 'Text to find on a line.' },
					folder: { type: 'string', description: 'Vault folder, such as People. Omit to search the whole vault.' },
					max_results: { type: 'number', description: 'How many lines to return. The default is 20 and the maximum is 100.' },
				},
				required: ['pattern'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'enabled_plugins',
			description: 'List the community plugins and core plugins that are already enabled, by id and name. This does not start a plugin.',
			parameters: { type: 'object', properties: {} },
		},
	},
	{
		type: 'function',
		function: {
			name: 'plugins',
			description: 'List installed community plugins and core plugins, including ones that are off, by id and name. Pass filter core or community. Pass versions to include the community plugin version. This does not change a plugin.',
			parameters: {
				type: 'object',
				properties: {
					filter: { type: 'string', description: 'core or community. Omit to list both.' },
					versions: { type: 'boolean', description: 'Include the version for each community plugin.' },
				},
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'plugin',
			description: 'Read one installed plugin by id. A core plugin reports its name and whether it is enabled. A community plugin also reports its version, author, and description.',
			parameters: {
				type: 'object',
				properties: {
					id: { type: 'string', description: 'Plugin id, such as dataview or daily-notes.' },
				},
				required: ['id'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'plugin_install',
			description: 'Preview installing a community plugin from the community plugin directory. Pass enable to turn it on after install. The user accepts before anything is downloaded. Undo does not remove the plugin.',
			parameters: {
				type: 'object',
				properties: {
					id: { type: 'string', description: 'Community plugin id, such as dataview.' },
					enable: { type: 'boolean', description: 'Turn the plugin on after install. Omit to leave it off.' },
				},
				required: ['id'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'plugin_uninstall',
			description: 'Preview uninstalling an installed community plugin. The user accepts before its folder is removed. Undo does not bring it back. Decaf will not uninstall itself.',
			parameters: {
				type: 'object',
				properties: {
					id: { type: 'string', description: 'Community plugin id.' },
				},
				required: ['id'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'plugin_enable',
			description: 'Preview enabling an installed plugin. Pass filter core or community when the id needs it. The user accepts before the plugin turns on.',
			parameters: {
				type: 'object',
				properties: {
					id: { type: 'string', description: 'Plugin id.' },
					filter: { type: 'string', description: 'core or community. Omit to use the installed plugin of that id.' },
				},
				required: ['id'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'plugin_disable',
			description: 'Preview disabling an installed plugin. Pass filter core or community when the id needs it. The user accepts before the plugin turns off. Decaf will not disable itself.',
			parameters: {
				type: 'object',
				properties: {
					id: { type: 'string', description: 'Plugin id.' },
					filter: { type: 'string', description: 'core or community. Omit to use the installed plugin of that id.' },
				},
				required: ['id'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'plugin_reload',
			description: 'Preview reloading an enabled plugin. The user accepts before it reloads. Decaf will not reload itself.',
			parameters: {
				type: 'object',
				properties: {
					id: { type: 'string', description: 'Plugin id.' },
				},
				required: ['id'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'plugins_restrict',
			description: 'Read restricted mode, or preview turning it on or off. Omit on and off to check it. Accept reloads Obsidian. Restricted mode stops community plugins until it is turned off.',
			parameters: {
				type: 'object',
				properties: {
					on: { type: 'boolean', description: 'Turn restricted mode on.' },
					off: { type: 'boolean', description: 'Turn restricted mode off.' },
				},
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'reveal_file',
			description: 'Show one vault file in the file explorer. The file stays unchanged. The chat keeps focus.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault path of the file to show.' },
				},
				required: ['path'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'move_heading',
			description: 'Preview moving one heading and the text under it into a new note. The source note keeps a link. Links that pointed at the heading point at the new note. The user accepts before notes change. An open note is updated through the editor. A closed note is saved directly, and undo does not cover that save.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault path of the note that contains the heading.' },
					heading: { type: 'string', description: 'The heading to move.' },
					to: { type: 'string', description: 'Vault path of the new note.' },
				},
				required: ['path', 'heading', 'to'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'rename_heading',
			description: 'Preview renaming one heading in a note, and the links that point at that heading. The user accepts before notes change. An open note is updated through the editor. A closed note is saved directly, and undo does not cover that save.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault path of the note that contains the heading.' },
					from: { type: 'string', description: 'The heading text to rename.' },
					to: { type: 'string', description: 'The new heading text.' },
				},
				required: ['path', 'from', 'to'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'folder_tree',
			description: 'List every folder and note below one vault folder. The result stops at 40 items. This does not read note bodies.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault folder, such as People.' },
				},
				required: ['path'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'list_files',
			description: 'List the files and folders directly inside one vault folder. Omit path, or pass /, for the vault root. Each line is a file or a folder, and a file includes its size. The result stops at 40 items. This does not read file contents.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault folder, such as People. Omit this, or pass /, for the vault root.' },
				},
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'orphan_notes',
			description: 'List markdown notes that nothing links to. Decaf chats are left out. The result stops at 40 paths. This does not read note bodies.',
			parameters: { type: 'object', properties: {} },
		},
	},
	{
		type: 'function',
		function: {
			name: 'folder_links',
			description: 'List unique destination paths linked from the notes directly in one vault folder. Pass nested to include the folders under it. The result stops at 40 paths. This does not read note bodies.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault folder, such as People.' },
					nested: { type: 'boolean', description: 'Include notes in the folders under this one. Omit to stay with the notes directly in the folder.' },
				},
				required: ['path'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'get_note_metadata',
			description: 'Read the details of one note without its body. Returns the size, created and modified times, the word count of the body, the heading count, frontmatter, tags, aliases, and outgoing links. Each list stops at 40.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault path of the note.' },
				},
				required: ['path'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'note_headings',
			description: 'List the headings in one note from the metadata cache. Each line is the heading. The result stops at 40 headings. This does not read the note body.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault path of the note.' },
				},
				required: ['path'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'note_tasks',
			description: 'List the tasks in one note from the metadata cache. Each row is open or done, the line number, and the task text. The result stops at 40 tasks. This does not change the note.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault path of the note.' },
				},
				required: ['path'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'set_task',
			description: 'Preview marking one task done or open. Pass the line number from note_tasks. The user accepts before the note changes. Accept leaves a closed note closed. Accept and Open opens it.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault path of the note.' },
					line: { type: 'number', description: '1-based line number from note_tasks.' },
					done: { type: 'boolean', description: 'True marks the task done. False marks it open.' },
				},
				required: ['path', 'line', 'done'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'read_base',
			description: 'Read one Bases file as its filters, formulas, properties, summaries, and views, then the file text. Each section stops at 40 lines. The file text stops at 100000 characters. This does not change the file.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault path of a .base file.' },
				},
				required: ['path'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'read_canvas',
			description: 'Read one canvas as its nodes and the edges between them. Each node is its text or file path. The result stops at 40 nodes. This does not change the file.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault path of a .canvas file.' },
				},
				required: ['path'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'bookmarks',
			description: 'List bookmark paths from the core Bookmarks plugin when it is already enabled. When Bookmarks is off, say so. This does not change bookmarks.',
			parameters: { type: 'object', properties: {} },
		},
	},
	{
		type: 'function',
		function: {
			name: 'set_bookmark',
			description: 'Ask the user to add or remove a bookmark. This does not change bookmarks until Accept. The preview shows the path. When Bookmarks is off, say so.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault file or folder that exists.' },
					remove: { type: 'boolean', description: 'Remove the bookmark. Omit to add it.' },
				},
				required: ['path'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'get_open_notes',
			description: 'List the notes open in editor tabs, and mark the active one. Decaf chats are left out. This does not read note bodies.',
			parameters: { type: 'object', properties: {} },
		},
	},
	{
		type: 'function',
		function: {
			name: 'recent_notes',
			description: 'List recent vault paths and leave the bodies out. Three lists, up to 20 each: notes the workspace opened, notes changed recently, and notes created recently.',
			parameters: { type: 'object', properties: {} },
		},
	},
	{
		type: 'function',
		function: {
			name: 'heading_links',
			description: 'List notes that link to one heading in a vault note. Each line is the source path and the heading text, up to 40. This does not change a note.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault note path or wikilink.' },
					heading: { type: 'string', description: 'Heading text, such as Plan.' },
				},
				required: ['path', 'heading'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'unresolved_links',
			description: 'List wikilinks and embeds in the vault that point at no file. Each line is the source path and the missing name, up to 40. This does not change a note.',
			parameters: { type: 'object', properties: {} },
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
			description: 'Ask the user to replace one or more exact passages in one vault note. This does not change the note. Each old_string must appear once. A later passage may use text an earlier passage writes. Pass old_string and new_string for one passage. Pass hunks for several passages in that same note, up to 20. When hunks is set, old_string and new_string are ignored. Accept applies every passage, including when an earlier edit already changed the note. Do not use this on the chat note.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault note path or wikilink.' },
					old_string: { type: 'string', description: 'The exact passage to replace. Include enough surrounding text to match once. Omit this when hunks is set.' },
					new_string: { type: 'string', description: 'The replacement. An empty string deletes the passage. Omit this when hunks is set.' },
					hunks: {
						type: 'array',
						description: 'Several passages in this same note. Each item has old_string and new_string. At most 20.',
						items: {
							type: 'object',
							properties: {
								old_string: { type: 'string', description: 'The exact passage to replace. It must match once.' },
								new_string: { type: 'string', description: 'The replacement. An empty string deletes the passage.' },
							},
							required: ['old_string', 'new_string'],
						},
					},
				},
				required: ['path'],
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
			description: 'Fetch one http or https page and return its text. HTML is reduced to text, and a link keeps its address. A relative link becomes a full address. A private address is refused. A deny rule refuses the site. An allow rule fetches it. Anything else waits for the user to allow it. Nothing is written into the chat note.',
			parameters: {
				type: 'object',
				properties: {
					url: { type: 'string', description: 'http or https address.' },
				},
				required: ['url'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'run_command',
			description: 'Run one program and its arguments on this computer. It starts in the vault, or in an extra root when root is set. There is no shell. A pipe, a chain, or a redirect is refused. A shell builtin does not run. The environment keeps the path and a few system variables. A program can still open a file by its path. A deny rule refuses it. An allow rule runs it. A read-only command such as git status runs without asking. Anything else waits for the user to allow it. Formatting a disk, wiping free space, or deleting a drive root is refused, and an allow rule does not override that. The output stops at 100000 characters. Nothing is written into the chat note.',
			parameters: {
				type: 'object',
				properties: {
					command: { type: 'string', description: 'One program and its arguments, such as git status. There is no shell.' },
					root: { type: 'string', description: 'Extra root id whose folder is the working directory. Omit for the vault.' },
				},
				required: ['command'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'save_pdf',
			description: 'Preview saving one public PDF into the vault. Pass the file address and a vault path that ends in .pdf. The user accepts before the file exists. A private address is refused. The PDF is not saved when you call the tool.',
			parameters: {
				type: 'object',
				properties: {
					url: { type: 'string', description: 'http or https address of the PDF.' },
					path: { type: 'string', description: 'Vault path ending in .pdf, such as Family/Form.pdf.' },
				},
				required: ['url', 'path'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'set_property',
			description: 'Ask the user to set, clear, or change frontmatter on a vault note. Pass changes to set several properties in one preview. Pass add and remove to change a list. Pass kind number, checkbox, or date to write that kind of value. Omit kind to write text. This does not change the note. The body and the other properties stay. A tag change belongs on set_tags. Do not use this on the chat note.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault note path or wikilink.' },
					name: { type: 'string', description: 'Property name, such as status. Omit when changes is set.' },
					value: { type: 'string', description: 'The new value. Omit when clear is true or when adding list items.' },
					clear: { type: 'boolean', description: 'Remove the property. Omit for false.' },
					add: { type: 'array', items: { type: 'string' }, description: 'List items to add. A scalar becomes a list that keeps its old value.' },
					remove: { type: 'array', items: { type: 'string' }, description: 'List items to remove.' },
					kind: { type: 'string', description: 'text, number, checkbox, or date. Omit for text.' },
					changes: {
						type: 'array',
						description: 'Several properties on this same note. Each item has a name and a value, clear, or add and remove. At most 20.',
						items: {
							type: 'object',
							properties: {
								name: { type: 'string', description: 'Property name.' },
								value: { type: 'string', description: 'The new value.' },
								clear: { type: 'boolean', description: 'Remove the property.' },
								add: { type: 'array', items: { type: 'string' }, description: 'List items to add.' },
								remove: { type: 'array', items: { type: 'string' }, description: 'List items to remove.' },
								kind: { type: 'string', description: 'text, number, checkbox, or date. Omit for text.' },
							},
							required: ['name'],
						},
					},
				},
				required: ['path'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'ask_user_choice',
			description: 'Ask the user one question with a list of choices and wait for the answer. A typed answer is allowed unless allow_custom is false. The question is shown in the chat and is not written into the chat note.',
			parameters: {
				type: 'object',
				properties: {
					question: { type: 'string', description: 'The question to ask.' },
					choices: { type: 'array', items: { type: 'string' }, description: 'The choices, up to 12.' },
					allow_custom: { type: 'boolean', description: 'Allow a typed answer. Omit for true.' },
				},
				required: ['question', 'choices'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'ask_user',
			description: 'Ask the user one question and wait for the answer. The question is shown in the chat and is not written into the chat note. Use this when you need an answer before you continue.',
			parameters: {
				type: 'object',
				properties: {
					question: { type: 'string', description: 'The question to ask.' },
				},
				required: ['question'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'generate_image',
			description: 'Generate one image on this account. An xAI account uses grok-imagine-image-2.0. Another account says it cannot. Accept saves the file into the vault. The image is attached for you to see and is not written into the chat note yet.',
			parameters: {
				type: 'object',
				properties: {
					prompt: { type: 'string', description: 'What the image should show.' },
					path: { type: 'string', description: 'Optional vault path. Omit it to save under Decaf/.' },
				},
				required: ['prompt'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'view_image',
			description: 'Read one vault image so you can see it. Pass png, jpg, gif, webp, svg, or bmp, up to 10 MB. The image is attached to the next request and is not written into the chat note.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault path of the image, including its extension.' },
				},
				required: ['path'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'delete_note',
			description: 'Ask the user to move a vault file to the trash. Accept follows the Deleted files setting. Undo does not bring it back. Do not use this on the chat note.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault path of the file to trash.' },
				},
				required: ['path'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'move_note',
			description: 'Ask the user to move or rename a vault file. The preview shows the old path, the new path, and how many notes link to it. Accept uses the file manager so links update. Undo does not move the file back. Do not use this on the chat note.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault path of the file to move. from is also accepted.' },
					to: { type: 'string', description: 'New vault path. A name with no extension keeps the current extension.' },
				},
				required: ['path', 'to'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'insert_text',
			description: 'Ask the user to insert text before one line of a vault note. Line numbers start at 1. A line one past the end adds the text there. This does not change the note. Do not use this on the chat note.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault note path or wikilink.' },
					line: { type: 'number', description: 'The line to insert before, starting at 1.' },
					text: { type: 'string', description: 'The text to insert. A line break starts another line.' },
				},
				required: ['path', 'line', 'text'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'append_note',
			description: 'Ask the user to add text at the end of a vault note, or under a named heading. This does not change the note. Do not use this on the chat note.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault note path or wikilink.' },
					text: { type: 'string', description: 'The text to add.' },
					heading: { type: 'string', description: 'Heading to add the text under. Omit to add it at the end of the note.' },
				},
				required: ['path', 'text'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'create_base',
			description: 'Ask the user to create one Bases file in the vault. The path ends in .base. A path with no extension gains .base. Pass the full YAML. This does not create the file. Pass place left, right, or tab to say where Accept and Open opens it. Accept leaves the new base closed. Do not use this for a file that already exists.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault path, such as People/Coordinators.base.' },
					content: { type: 'string', description: 'The full YAML of the new base.' },
					place: { type: 'string', description: 'Where Accept and Open opens the base: left, right, or tab. Omit for a new tab.' },
				},
				required: ['path', 'content'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'edit_base',
			description: 'Ask the user to replace one exact passage in a Bases file. This does not change the file. old_string must appear once. Accept leaves a closed base closed. Accept and Open opens it.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault path of a .base file.' },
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
			name: 'create_note',
			description: 'Ask the user to create one Markdown note in the vault. This does not create the file. A path that does not end in .md gains .md. A Bases file uses create_base. Pass place left, right, or tab to say where Accept and Open opens it. Accept leaves the new note closed. Do not use this for a note that already exists.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault path or wikilink, such as Education/Continuum.md.' },
					content: { type: 'string', description: 'The full Markdown of the new note.' },
					place: { type: 'string', description: 'Where Accept and Open opens the note: left, right, or tab. Omit for a new tab.' },
				},
				required: ['path', 'content'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'create_project',
			description: 'Ask the user to accept a new Decaf project. Pass name, and content for the note body when you have one. The user accepts before the note exists. A new project leaves account, model, and approval unset.',
			parameters: {
				type: 'object',
				properties: {
					name: { type: 'string', description: 'Project name.' },
					content: { type: 'string', description: 'Optional note body. Omit to start with # Decaf, then Brief, Decisions, and To-dos.' },
				},
				required: ['name'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'adopt_project',
			description: 'Ask the user to accept making an existing note a Decaf project. Pass path. The body stays. A note already marked for Decaf is refused.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault path or wikilink of the note.' },
				},
				required: ['path'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'set_chat_project',
			description: 'Ask the user to accept filing a chat in a project, or clearing that link. Pass path for the chat, or omit it for this chat. Pass project as the project note, or none to leave the project. Pass move true to move the chat into the project folder when that project is a folder note.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Chat note. Omit for this chat.' },
					project: { type: 'string', description: 'Project note, or none.' },
					move: { type: 'boolean', description: 'Move the chat into the project folder when that folder exists.' },
				},
				required: ['project'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'write_file',
			description: 'Ask the user to accept writing one text file in a folder root or an extra vault. Pass root and a path inside that root. A missing file takes text. An existing file takes hunks, and each passage must appear once. This does not commit. Accept writes the file. Undo does not remove it. The running vault uses create_note and propose_edit. A code root uses write_code.',
			parameters: {
				type: 'object',
				properties: {
					root: { type: 'string', description: 'Root id from the card. This is not the running vault.' },
					path: { type: 'string', description: 'File path inside the root. A name may omit an extension.' },
					text: { type: 'string', description: 'The full text of a file that does not exist yet.' },
					hunks: {
						type: 'array',
						description: 'Passages in a file that already exists. Each item has old_string and new_string. At most 20.',
						items: {
							type: 'object',
							properties: {
								old_string: { type: 'string', description: 'The exact passage to replace. It must match once.' },
								new_string: { type: 'string', description: 'The replacement. An empty string deletes the passage.' },
							},
							required: ['old_string', 'new_string'],
						},
					},
				},
				required: ['root', 'path'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'write_code',
			description: 'Ask the user to accept writing one text file in a code root. Pass root and a path inside that root. A missing file takes text. An existing file takes hunks, and each passage must appear once. This writes source and does not commit. It does not rewrite imports. Call code_diagnose to check and code_format to format one file. Accept writes the file. Undo does not remove it. A folder root or an extra vault uses write_file.',
			parameters: {
				type: 'object',
				properties: {
					root: { type: 'string', description: 'Code root id from the card.' },
					path: { type: 'string', description: 'File path inside the root. A name may omit an extension.' },
					text: { type: 'string', description: 'The full text of a file that does not exist yet.' },
					hunks: {
						type: 'array',
						description: 'Passages in a file that already exists. Each item has old_string and new_string. At most 20.',
						items: {
							type: 'object',
							properties: {
								old_string: { type: 'string', description: 'The exact passage to replace. It must match once.' },
								new_string: { type: 'string', description: 'The replacement. An empty string deletes the passage.' },
							},
							required: ['old_string', 'new_string'],
						},
					},
				},
				required: ['root', 'path'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'code_project',
			description: 'Read one code root and report its manifest and the build, check, format, and test commands. Pass root. This does not run the commands. A folder root, an extra vault, and the running vault are refused.',
			parameters: {
				type: 'object',
				properties: {
					root: { type: 'string', description: 'Code root id from the card.' },
				},
				required: ['root'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'code_diagnose',
			description: 'Run the check command for one code root and return each problem as file, line, and message. Pass root. Pass path to keep problems in that file or folder. This can write a compiler cache. It does not change source, it does not commit, and it does not ask. A folder root, an extra vault, and the running vault are refused.',
			parameters: {
				type: 'object',
				properties: {
					root: { type: 'string', description: 'Code root id from the card.' },
					path: { type: 'string', description: 'File or folder inside the root. Omit to check the project.' },
				},
				required: ['root'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'code_format',
			description: 'Ask the user to accept formatting one source file in a code root. Pass root and path. The formatter runs first and the preview is its text. Accept writes the file. Undo does not remove it, and this does not commit. A folder root, an extra vault, and the running vault are refused.',
			parameters: {
				type: 'object',
				properties: {
					root: { type: 'string', description: 'Code root id from the card.' },
					path: { type: 'string', description: 'File path inside the root.' },
				},
				required: ['root', 'path'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'code_test',
			description: 'Run the tests for one code root and return the failures. Pass root. Pass target for one test name or file. This follows Ask, Smart, or Always, because a test can change files. It does not commit. A folder root, an extra vault, and the running vault are refused.',
			parameters: {
				type: 'object',
				properties: {
					root: { type: 'string', description: 'Code root id from the card.' },
					target: { type: 'string', description: 'One test name or file. Omit to run the suite.' },
				},
				required: ['root'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'replace_property_value',
			description: 'Ask the user to replace one whole frontmatter value on every vault note that has it. A list changes only the matching item. This does not change a note until Accept. Tags stay on set_tags. Decaf chats are skipped. At most 200 notes. A Bases file keeps the old value.',
			parameters: {
				type: 'object',
				properties: {
					property: { type: 'string', description: 'Property name, such as status.' },
					from: { type: 'string', description: 'The value to replace, such as draft.' },
					to: { type: 'string', description: 'The new value, such as ready.' },
				},
				required: ['property', 'from', 'to'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'rename_property',
			description: 'Ask the user to rename one frontmatter property on every vault note that has it. This does not change a note until Accept. Tags stay on rename_tag. Decaf chats are skipped. At most 200 notes. A Bases file keeps the old name.',
			parameters: {
				type: 'object',
				properties: {
					from: { type: 'string', description: 'The property to rename, such as status.' },
					to: { type: 'string', description: 'The new property name.' },
				},
				required: ['from', 'to'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'rename_tag',
			description: 'Ask the user to rename a tag on every vault note that uses it, in one preview. Pass changes to rename several tags in that same preview. Each item has from, to, and optional nested. Child tags such as contact/work follow unless nested is false. To nest a tag under another, rename it to parent/name. A case change is kept. A rename onto a tag that already exists merges, and the preview says that Accept cannot be undone. An alias that is exactly the old tag, such as "#contact", is renamed too. A tag inside a code span stays. Decaf chats are skipped. At most 200 notes and 40 renames.',
			parameters: {
				type: 'object',
				properties: {
					from: { type: 'string', description: 'The tag to rename, such as contact. Omit when changes is set.' },
					to: { type: 'string', description: 'The new tag name. Omit when changes is set.' },
					nested: { type: 'boolean', description: 'Also rename child tags. Omit for true. Applies to changes that omit nested.' },
					changes: {
						type: 'array',
						description: 'Several renames in one preview. Each item has from, to, and optional nested. At most 40.',
						items: {
							type: 'object',
							properties: {
								from: { type: 'string', description: 'The tag to rename.' },
								to: { type: 'string', description: 'The new tag name. Use parent/name to nest it.' },
								nested: { type: 'boolean', description: 'Also rename child tags. Omit to use the top-level nested value.' },
							},
							required: ['from', 'to'],
						},
					},
				},
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'set_tags',
			description: 'Ask the user to add or remove tags in one preview. Pass path for one note, paths for several notes, or omit both and pass tag, tags, untagged, or folder to change every matching note. At most 200 notes. Added tags go in the frontmatter tags list. Removed tags leave the frontmatter and the body. A tag inside a code span stays. Pass nested true to also remove child tags such as contact/work. When matching notes, a parent tag includes children unless match_nested is false. Pass folder to stay in that folder and the notes under it. Pass exclude to drop a tag. A folder with no tag matches every note in it. Decaf chats are skipped. Accept on one note can open it. Accept on several notes leaves closed notes closed. Do not use this on the chat note.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'One vault note. Omit when paths or a tag query is set.' },
					paths: { type: 'array', items: { type: 'string' }, description: 'Several vault notes, changed together. Omit when path or a tag query is set.' },
					add: { type: 'array', items: { type: 'string' }, description: 'Tags to add.' },
					remove: { type: 'array', items: { type: 'string' }, description: 'Tags to remove.' },
					nested: { type: 'boolean', description: 'Also remove child tags. Omit for false.' },
					tag: { type: 'string', description: 'Change notes that use this tag. Omit when path or paths is set.' },
					tags: { type: 'array', items: { type: 'string' }, description: 'Change notes that use these tags. Use with match.' },
					match: { type: 'string', description: 'any or all. Omit for any.' },
					match_nested: { type: 'boolean', description: 'When matching notes, include child tags. Omit for true.' },
					exclude: { type: 'string', description: 'Drop notes that use this tag.' },
					untagged: { type: 'boolean', description: 'Change notes with no tags.' },
					folder: { type: 'string', description: 'Stay in this folder and the notes under it. Omit to use the whole vault.' },
				},
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'tag_page',
			description: 'Find or create the note for a tag. A tag page is a note whose alias is exactly that tag with a hash, such as "#contact/work". Pass tag or tags. An existing page is reported and left unchanged. Missing pages are one preview. The file name is the tag with slashes written as spaces. Pass folder to choose the parent. Omit folder for the vault root. Accept leaves the new notes closed. Accept and Open opens them. Undo does not remove them. At most 40 tags.',
			parameters: {
				type: 'object',
				properties: {
					tag: { type: 'string', description: 'One tag, such as contact or #contact/work.' },
					tags: { type: 'array', items: { type: 'string' }, description: 'Several tags, handled in one preview.' },
					folder: { type: 'string', description: 'Folder for a new page. Omit for the vault root.' },
				},
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'note_tags',
			description: 'List the tags on one vault note. Each tag is marked frontmatter or body. This does not change the note.',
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
			name: 'notes_with_tag',
			description: 'Find vault notes that use a tag. Returns each path and its frontmatter, up to 40 notes. A parent tag includes nested tags such as contact/work unless nested is false. Pass tags with match all when every tag is required, or match any when one is enough. Pass exclude to drop a tag. Pass untagged true to list notes with no tags. Decaf chats are skipped. This does not change a note.',
			parameters: {
				type: 'object',
				properties: {
					tag: { type: 'string', description: 'One tag, such as contact or #contact.' },
					tags: { type: 'array', items: { type: 'string' }, description: 'Several tags. Use with match.' },
					match: { type: 'string', description: 'any or all. Omit for any.' },
					nested: { type: 'boolean', description: 'Include child tags. Omit for true.' },
					exclude: { type: 'string', description: 'Drop notes that use this tag.' },
					untagged: { type: 'boolean', description: 'List notes with no tags.' },
				},
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'list_tags',
			description: 'List tags used in the vault and how many notes use each one. Pass prefix to keep that tag and its children, such as contact. Decaf chats are skipped. This does not change a note.',
			parameters: {
				type: 'object',
				properties: {
					prefix: { type: 'string', description: 'A tag, such as contact or #contact. Omit to list every tag.' },
				},
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'notes_with_property',
			description: 'Find vault notes by one frontmatter property. Returns each path and its frontmatter, up to 40 notes. The match ignores case. A list matches when one item equals the value. Pass folder to stay in that folder and the notes under it. Pass missing true to list notes that do not have the property. Decaf chats are skipped. This does not change a note.',
			parameters: {
				type: 'object',
				properties: {
					property: { type: 'string', description: 'Property name, such as status.' },
					value: { type: 'string', description: 'The value to match, such as open. Omit when missing is true.' },
					missing: { type: 'boolean', description: 'List notes that do not have the property. Omit for false.' },
					folder: { type: 'string', description: 'Vault folder. The notes under it are included. Omit to search the vault.' },
				},
				required: ['property'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'list_properties',
			description: 'List frontmatter property names in the vault and how many notes use each one. Pass prefix to keep names that start with it. Pass property to list the values of that one property and how many notes use each value. Decaf chats are skipped. This does not change a note.',
			parameters: {
				type: 'object',
				properties: {
					prefix: { type: 'string', description: 'Keep property names that start with this text, such as sta.' },
					property: { type: 'string', description: 'One property, such as status. Omit to list names.' },
				},
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'daily_note',
			description: "Return the path of today's daily note from the core Daily notes plugin. This does not create the note. When Daily notes is off, say so.",
			parameters: { type: 'object', properties: {} },
		},
	},
	{
		type: 'function',
		function: {
			name: 'create_daily_note',
			description: "Ask the user to create today's daily note when it is missing. This does not create the file. The preview shows the path. Accept leaves the new note closed. Accept and Open opens it in a new tab. When Daily notes is off, say so. Undo does not remove the new note.",
			parameters: { type: 'object', properties: {} },
		},
	},
	{
		type: 'function',
		function: {
			name: 'find_notes',
			description: 'Find vault notes by file name or frontmatter alias. Returns paths only, up to 40. This does not return note bodies.',
			parameters: {
				type: 'object',
				properties: {
					query: { type: 'string', description: 'Part of a file name or alias, such as Ada.' },
				},
				required: ['query'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'open_tab',
			description: 'Open a vault file that already exists. place is left, right, or tab. The chat keeps focus. This does not create a file.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault path or wikilink of a file that exists.' },
					place: { type: 'string', description: 'left, right, or tab. Omit for a new tab.' },
				},
				required: ['path'],
			},
		},
	},
	...GIT_TOOLS,
	...SERVICE_TOOLS,
];

export const EXCALIDRAW_TOOLS = [
	{
		type: 'function',
		function: {
			name: 'excalidraw_list',
			description: 'List Excalidraw drawings in the vault. Pass folder to stay in that folder and the drawings under it. The list stops at 40. This does not open a drawing. Excalidraw stays as it is.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault folder, such as Notes. Omit to list the whole vault.' },
				},
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'excalidraw_read',
			description: 'Read one Excalidraw drawing. The result counts the elements and lists text and frame names, up to 40 of each. The drawing stays unchanged.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault path or wikilink of an Excalidraw drawing.' },
				},
				required: ['path'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'excalidraw_create',
			description: 'Preview a new Excalidraw drawing. Pass path as the vault path. Pass elements to add text, rectangles, ellipses, diamonds, lines, and arrows. Omit elements for an empty drawing. The user accepts before the file exists. Accept leaves the drawing closed. Accept and Open opens it. Undo does not remove the file.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault path for the new drawing, such as Notes/Sketch.' },
					elements: {
						type: 'array',
						description: 'Up to 40 elements. text needs text. rect, ellipse, and diamond are shapes. line and arrow can pass points as pairs. x, y, width, and height are optional. Omit coordinates to place the element under the previous one. box true draws a box around text.',
						items: { type: 'object' },
					},
				},
				required: ['path'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'excalidraw_add',
			description: 'Preview elements added to an Excalidraw drawing that is already open. Pass path and elements. A closed drawing is left unchanged. The user accepts before the drawing changes.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault path or wikilink of an open Excalidraw drawing.' },
					elements: {
						type: 'array',
						description: 'Up to 40 elements, the same shapes as excalidraw_create.',
						items: { type: 'object' },
					},
				},
				required: ['path', 'elements'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'excalidraw_export',
			description: 'Preview a PNG or SVG of one Excalidraw drawing, saved into the vault. Pass path for the drawing, to for the new file, and format png or svg. Pass scale for a PNG, greater than 0 and at most 4. The user accepts before the file exists. Accept writes the file and opens it. Undo does not remove the file.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault path or wikilink of the drawing to export.' },
					to: { type: 'string', description: 'New vault path ending in .png or .svg.' },
					format: { type: 'string', description: 'png or svg.' },
					scale: { type: 'number', description: 'PNG scale. Omit for 1. Greater than 0 and at most 4.' },
				},
				required: ['path', 'to', 'format'],
			},
		},
	},
];

export const TEMPLATER_TOOLS = [
	{
		type: 'function',
		function: {
			name: 'templater_list',
			description: 'List Templater templates. The list includes notes in the templates folder, folder templates, file templates, startup templates, and template hotkeys. Each row gives the path, the kind, and where it applies. The list stops at 40. This does not run a template. Templater stays as it is.',
			parameters: {
				type: 'object',
				properties: {},
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'templater_read',
			description: 'Read one Templater template source by its path or its name. A name is resolved the way Templater resolves it: a missing .md is added, then the path is tried, then the templates folder. The result is the path and the source. This does not run the template.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Template path, wikilink, or bare name, such as Weekly Note Template.' },
				},
				required: ['path'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'templater_create',
			description: 'Preview a new note created from a Templater template. Pass template as a path or bare name, and path as the vault path of the new note. Templater keeps an existing file and writes the next name, such as Name, Name_0, or Name_1. The extension comes from the template. The user accepts before the file exists. Accept leaves the note closed. Accept and Open opens it. Undo does not remove the file. The template runs on Accept and can read other notes, create other notes, or ask a question.',
			parameters: {
				type: 'object',
				properties: {
					template: { type: 'string', description: 'Template path, wikilink, or bare name.' },
					path: { type: 'string', description: 'Vault path for the new note, such as Daily/2026-12-06.' },
				},
				required: ['template', 'path'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'templater_apply',
			description: 'Preview a Templater template appended to an existing note. The note stays first, the template output is appended after it, and frontmatter is merged. This is not an insert at the cursor. Pass template and path. The user accepts before the note changes. Accept leaves a closed note closed. Accept and Open opens it. The template runs on Accept and can read other notes, create other notes, or ask a question. Do not use this on the chat note.',
			parameters: {
				type: 'object',
				properties: {
					template: { type: 'string', description: 'Template path, wikilink, or bare name.' },
					path: { type: 'string', description: 'Vault path or wikilink of the note that receives the template.' },
				},
				required: ['template', 'path'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'templater_insert',
			description: 'Preview a Templater template inserted at the cursor of an open note. The rendered output replaces the current selection. Omit path to use the note beside this chat. A closed note is left unchanged. The user accepts before the note changes. The template runs on Accept and can read other notes, create other notes, or ask a question. Do not use this on the chat note.',
			parameters: {
				type: 'object',
				properties: {
					template: { type: 'string', description: 'Template path, wikilink, or bare name.' },
					path: { type: 'string', description: 'Vault path of an open note. Omit to use the note beside this chat.' },
				},
				required: ['template'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'templater_run_commands',
			description: 'Preview running the Templater commands already in a note. The result replaces that note. Pass path. The user accepts before the note changes. Accept leaves a closed note closed. Accept and Open opens it. The commands run on Accept and can read other notes, create other notes, or ask a question. Do not use this on the chat note.',
			parameters: {
				type: 'object',
				properties: {
					path: { type: 'string', description: 'Vault path or wikilink of the note whose commands run again.' },
				},
				required: ['path'],
			},
		},
	},
];

export function activeTools(excalidraw: boolean, templater = false) {
	const tools = [...DECAF_TOOLS];
	if (excalidraw) tools.push(...EXCALIDRAW_TOOLS);
	if (templater) tools.push(...TEMPLATER_TOOLS);
	return tools;
}

export function isExcalidrawTool(name: string): boolean {
	return EXCALIDRAW_TOOLS.some((tool) => tool.function.name === name);
}

export function isTemplaterTool(name: string): boolean {
	return TEMPLATER_TOOLS.some((tool) => tool.function.name === name);
}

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

export function argStrings(args: Record<string, unknown>, key: string): string[] | null {
	const value = args[key];
	if (value === undefined || value === null) return [];
	if (typeof value === 'string') return [value];
	if (Array.isArray(value) && value.every((item) => typeof item === 'string')) return value;
	return null;
}

export const CHOICE_LIMIT = 12;

export interface UserQuestion {
	question: string;
	choices: string[];
	allowCustom: boolean;
}

export function choiceQuestion(question: string, choices: readonly string[], allowCustom: boolean): UserQuestion | { error: string } {
	const text = question.trim();
	if (!text) return { error: 'Pass a question.' };
	if (text.length > 2000) return { error: 'That question is too long.' };
	const cleaned: string[] = [];
	for (const choice of choices) {
		const item = choice.trim();
		if (!item) continue;
		if (item.length > 200) return { error: 'A choice is too long.' };
		cleaned.push(item);
	}
	if (cleaned.length === 0) return { error: 'Pass at least one choice.' };
	if (cleaned.length > CHOICE_LIMIT) return { error: `Pass at most ${CHOICE_LIMIT} choices.` };
	return { question: text, choices: cleaned, allowCustom };
}

export function argFlag(args: Record<string, unknown>, key: string, fallback: boolean): boolean {
	const value = args[key];
	if (typeof value === 'boolean') return value;
	if (typeof value === 'string') {
		const text = value.trim().toLowerCase();
		if (text === 'true') return true;
		if (text === 'false') return false;
	}
	return fallback;
}

export function toolReminder(tools: readonly { function: { name: string } }[] = DECAF_TOOLS): string {
	const names = tools.map((tool) => tool.function.name).join(', ');
	return `Tools you can call on this turn: ${names}. ${gitReminder(tools)}${fileReminder(tools)}${codeReminder(tools)}web_search searches the web. web_fetch reads one public http or https page, keeps link addresses, and writes a relative link as a full address. A domain allow rule fetches without asking. A domain deny rule refuses the host. Any other public host asks first. run_command runs one program and its arguments, with no shell, after the same allow, deny, or ask check. A pipe, a chain, or a redirect is refused. save_pdf asks the user to accept saving a public PDF into the vault. Tool calls in one reply run together. Previews appear as tabs. The user can accept or reject any waiting preview. Accept all accepts every waiting preview in order and leaves a closed file closed. A failure stops there and leaves that preview and the ones still waiting. Reject all drops every waiting preview. search searches the vault, including PDFs, or one vault folder when folder is set. grep_search finds every matching line in vault notes. Pass folder to stay in one folder. The list stops at 20 lines unless max_results is set, and it never passes 100. read_note reads a PDF as well as a note. Pass page for one PDF page. Pass include_children false to stop a heading at the first child heading. unresolved_links lists wikilinks and embeds that point at no file. heading_links lists notes that link to one heading. recent_notes lists paths opened, changed, and created recently. get_open_notes lists the notes open in editor tabs and marks the active one. bookmarks lists bookmark paths when Bookmarks is enabled. read_canvas outlines one canvas. read_base reads one base, including its file text. create_base asks the user to accept a new base. edit_base asks the user to accept one replacement in a base. note_headings lists the headings in one note. get_note_metadata reads the size, times, word count, heading count, frontmatter, tags, aliases, and links of one note, and leaves the body out. note_tasks lists the tasks in one note. folder_links lists the paths linked from one folder. orphan_notes lists notes that nothing links to. folder_tree lists the notes and folders below a path. list_files lists the files and folders directly in one folder. Omit path for the vault root. rename_heading asks the user to accept renaming a heading and the links that point at it. move_heading asks the user to accept moving one heading into a new note. reveal_file shows a file in the file explorer and leaves it unchanged. enabled_plugins lists plugins that are already enabled. plugins lists installed plugins. plugin reads one plugin. plugin_install, plugin_uninstall, plugin_enable, plugin_disable, and plugin_reload ask the user to accept that change. Decaf will not disable, uninstall, or reload itself. plugins_restrict checks restricted mode, or previews turning it on or off. Accept reloads Obsidian. set_task asks the user to accept marking one task done or open. set_bookmark asks the user to accept adding or removing a bookmark. find_notes finds a note by its file name or alias. list_properties lists frontmatter property names, or the values of one property. notes_with_property finds notes by one frontmatter property and returns each path and its frontmatter. Pass folder to stay in one folder. Pass missing to list notes that do not have the property. daily_note returns today's daily note path and does not create it. create_daily_note asks the user to accept creating today's daily note when it is missing. list_tags lists vault tags. notes_with_tag finds notes that use a tag. note_tags lists the tags on one note. set_tags asks the user to accept adding or removing tags on one note, on several paths, or on every note that matches a tag. rename_tag asks the user to accept renaming one tag, or several tags when changes is set, across the vault. An alias that is exactly the tag is renamed too. tag_page reports a note whose alias is that tag, or asks the user to accept creating the missing pages. rename_property asks the user to accept renaming one frontmatter property across the vault. At most 200 notes. A Bases file keeps the old name. replace_property_value asks the user to accept replacing one whole property value across the vault. A list changes only the matching item. append_note asks the user to accept text added at the end of a note or under a heading. insert_text asks the user to accept text inserted before one line. move_note asks the user to accept moving a file. Links update, and undo does not move it back. delete_note asks the user to accept moving a file to the trash, following the Deleted files setting. Undo does not bring it back. view_image attaches one vault image for visual analysis. The image stays out of the chat note. generate_image asks an xAI account for one image with grok-imagine-image-2.0. Accept saves it into the vault. ask_user asks one question and waits for the answer. The question stays out of the chat note. ask_user_choice asks one question with up to 12 choices. A typed answer is allowed unless allow_custom is false. set_property asks the user to accept a frontmatter change. One call can set several properties, or add and remove list items. Pass kind number, checkbox, or date to write that kind of value. propose_edit replaces one passage, or several passages in that note when hunks is set. Accept applies every passage, including when an earlier edit already changed that note. create_note asks the user to accept a new vault note. create_project asks the user to accept a new project. adopt_project asks the user to accept making an existing note a project. set_chat_project asks the user to accept filing a chat in a project, or clearing that link. open_tab opens a file that already exists. ${serviceReminder(tools)}${excalidrawReminder(tools)}${templaterReminder(tools)}An earlier reply that says one of these tools is missing is out of date.`;
}

function serviceReminder(tools: readonly { function: { name: string } }[]): string {
	if (!tools.some((tool) => tool.function.name === 'mail_search')) return '';
	return 'mail_search and mail_read read a signed-in mailbox. mail_send and mail_draft wait for Accept. calendar_list, calendar_events, calendar_read, calendar_instances, and calendar_freebusy read enabled calendars. calendar_create_event, calendar_update_event, calendar_delete_event, calendar_move_event, calendar_create, calendar_update, calendar_delete, and calendar_share wait for Accept. ';
}

function excalidrawReminder(tools: readonly { function: { name: string } }[]): string {
	if (!tools.some((tool) => tool.function.name === 'excalidraw_list')) return '';
	return 'excalidraw_list lists Excalidraw drawings. excalidraw_read reads the text in one drawing. excalidraw_create asks the user to accept a new drawing. Accept leaves it closed. Accept and Open opens it. excalidraw_add asks the user to accept elements added to a drawing that is already open. A closed drawing stays unchanged. excalidraw_export asks the user to accept a PNG or SVG saved into the vault. Accept writes the file and opens it. ';
}

function gitReminder(tools: readonly { function: { name: string } }[]): string {
	if (!tools.some((tool) => tool.function.name === 'git_init')) return '';
	return 'git_init asks the user to accept creating a Git repository. git_status reads the branch and at most 40 changed files. git_diff reads a patch or a summary. git_log reads recent commits. git_show reads one commit. git_blame reads the blame for one file. git_ls_files lists tracked files, and others adds untracked files that are not ignored. git_reflog reads the reflog. git_grep searches one repository with a fixed string and ignores case. git_add asks the user to accept staging paths, or every change. git_unstage asks the user to accept unstaging paths, or everything staged. git_commit asks the user to accept a commit of what is already staged. git_restore asks the user to accept discarding uncommitted changes in named files. git_branch lists local branches, and remote adds remote-tracking branches. git_branch_create asks the user to accept creating one branch. git_switch asks the user to accept switching to one branch, or creating it and switching. git_branch_delete asks the user to accept deleting one local branch, and force deletes it even when it is not merged. git_remote lists remotes, and a password in a URL is not shown. git_remote_add asks the user to accept adding one remote. git_remote_remove asks the user to accept removing one remote. This does not delete branches. git_fetch asks the user to accept fetching from one remote. This downloads. It does not merge and it does not publish. git_pull asks the user to accept pulling into the current branch. A conflict stops the command. git_push asks the user to accept publishing a branch. Pass force to force-push with --force-with-lease. git_stash_list lists stashes, and the list stops at 40. git_stash_push asks the user to accept stashing changes. git_stash_apply asks the user to accept applying one stash. The stash stays. git_stash_pop asks the user to accept popping one stash. A clean pop drops it. A conflict keeps it. git_stash_drop asks the user to accept dropping one stash. Undo does not bring it back. git_tag_list lists tags, and the list stops at 40. git_tag_create asks the user to accept creating one tag. Decaf does not sign it. git_tag_delete asks the user to accept deleting one local tag. This does not publish the deletion. git_merge asks the user to accept merging one branch. A conflict stops the merge. git_merge_abort asks the user to accept aborting a merge that is in progress. git_rebase asks the user to accept rebasing onto one upstream. A conflict stops the rebase. git_rebase_continue asks the user to accept continuing a rebase after conflicts are resolved. Decaf does not open an editor. git_rebase_abort asks the user to accept aborting a rebase. git_rebase_skip asks the user to accept skipping the current rebase commit. Undo does not put it back. git_cherry_pick asks the user to accept cherry-picking one commit. A conflict stops it. git_cherry_pick_abort asks the user to accept aborting a cherry-pick that is in progress. git_revert asks the user to accept a new commit that undoes one commit. The old commit stays. A conflict stops the revert. git_revert_abort asks the user to accept aborting a revert that is in progress. git_reset asks the user to accept moving the branch to one commit. Hard also discards uncommitted changes. Undo does not undo the reset. git_clean asks the user to accept deleting untracked files. Undo does not bring them back. Pass root or path. A read returns text. A change waits for Accept. run_command still runs a raw program. ';
}

function fileReminder(tools: readonly { function: { name: string } }[]): string {
	if (!tools.some((tool) => tool.function.name === 'write_file')) return '';
	return 'write_file asks the user to accept writing one text file in a folder root or an extra vault. write_code asks the user to accept writing one text file in a code root. A new file takes text. An existing file takes hunks. Undo does not remove the file. The save does not commit. ';
}

function codeReminder(tools: readonly { function: { name: string } }[]): string {
	if (!tools.some((tool) => tool.function.name === 'code_project')) return '';
	return 'code_project reads a code root and reports its manifest and the build, check, format, and test commands. It does not run them. code_diagnose runs the check and returns file, line, and message. Pass path to keep one file. It can write a compiler cache. It does not change source, it does not commit, and it does not ask. code_format asks the user to accept formatting one source file. The preview is the formatter text. Accept writes the file. Undo does not remove it, and this does not commit. code_test runs the tests and returns the failures. Pass target for one test. It follows Ask, Smart, or Always, and it does not commit. ';
}

function templaterReminder(tools: readonly { function: { name: string } }[]): string {
	if (!tools.some((tool) => tool.function.name === 'templater_list')) return '';
	return 'templater_list lists Templater templates. templater_read reads one template and does not run it. templater_create asks the user to accept a new note from a template. Accept leaves it closed. Accept and Open opens it. Templater keeps an existing file and writes the next name. templater_apply asks the user to accept a template appended to a note. The note stays first and frontmatter is merged. templater_insert asks the user to accept a template inserted at the cursor of an open note. templater_run_commands asks the user to accept running the commands already in a note. The result replaces that note. A template runs on Accept and can read other notes, create other notes, or ask a question. ';
}

// One line for every tool still running. Each status already ends with an ellipsis.
export function joinStatuses(parts: string[]): string {
	const phrases = parts.map((part) => part.replace(/…$/, '').trim()).filter((part) => part.length > 0);
	if (phrases.length === 0) return '';
	if (phrases.length === 1) return `${phrases[0]}…`;
	const head = phrases[0] ?? '';
	const rest = phrases.slice(1).map((phrase) => phrase.charAt(0).toLowerCase() + phrase.slice(1));
	if (rest.length === 1) return `${head} and ${rest[0]}…`;
	const last = rest[rest.length - 1] ?? '';
	return `${head}, ${rest.slice(0, -1).join(', ')}, and ${last}…`;
}

export function toolStatus(name: string, rawArgs: string): string {
	const parsed = parseArgs(rawArgs);
	const args = parsed.ok ? parsed.value : {};
	const git = gitToolStatus(name);
	if (git) return git;
	const service = serviceToolStatus(name);
	if (service) return service;
	const notePath = typeof args.path === 'string' ? args.path : '';
	const root = typeof args.root === 'string' ? args.root : '';
	if (name === 'read_note') return notePath ? `Reading ${notePath}…` : 'Reading a note…';
	if (name === 'search') {
		const folder = typeof args.folder === 'string' ? args.folder.trim() : '';
		return `Searching ${folder || root || 'the vault'}…`;
	}
	if (name === 'grep_search') {
		const pattern = typeof args.pattern === 'string' ? args.pattern.trim() : '';
		return pattern ? `Searching notes for ${pattern}…` : 'Searching notes…';
	}
	if (name === 'read_canvas') return notePath ? `Reading canvas ${notePath}…` : 'Reading a canvas…';
	if (name === 'read_base') return notePath ? `Reading base ${notePath}…` : 'Reading a base…';
	if (name === 'create_base') return notePath ? `Preparing a new base ${notePath}…` : 'Preparing a new base…';
	if (name === 'edit_base') return notePath ? `Preparing an edit to ${notePath}…` : 'Preparing a base edit…';
	if (name === 'note_headings') return notePath ? `Listing headings in ${notePath}…` : 'Listing headings…';
	if (name === 'get_note_metadata') return notePath ? `Reading details of ${notePath}…` : 'Reading note details…';
	if (name === 'note_tasks') return notePath ? `Listing tasks in ${notePath}…` : 'Listing tasks…';
	if (name === 'folder_links') return notePath ? `Listing links from ${notePath}…` : 'Listing folder links…';
	if (name === 'orphan_notes') return 'Listing notes nothing links to…';
	if (name === 'folder_tree') return notePath ? `Listing ${notePath}…` : 'Listing a folder…';
	if (name === 'list_files') {
		const folder = notePath.trim();
		return !folder || folder === '/' || folder === '.' ? 'Listing the vault…' : `Listing ${folder}…`;
	}
	if (name === 'rename_heading') return notePath ? `Preparing a heading rename in ${notePath}…` : 'Preparing a heading rename…';
	if (name === 'move_heading') return notePath ? `Preparing to move a heading from ${notePath}…` : 'Preparing to move a heading…';
	if (name === 'reveal_file') return notePath ? `Showing ${notePath} in the file explorer…` : 'Showing a file in the file explorer…';
	if (name === 'enabled_plugins') return 'Listing enabled plugins…';
	if (name === 'plugins') return 'Listing installed plugins…';
	if (name === 'plugin') {
		const pluginId = typeof args.id === 'string' ? args.id.trim() : '';
		return pluginId ? `Reading plugin ${pluginId}…` : 'Reading a plugin…';
	}
	if (name === 'plugin_install' || name === 'plugin_uninstall' || name === 'plugin_enable' || name === 'plugin_disable' || name === 'plugin_reload') {
		const pluginId = typeof args.id === 'string' ? args.id.trim() : '';
		const verbs: Record<string, string> = {
			plugin_install: 'Preparing to install',
			plugin_uninstall: 'Preparing to uninstall',
			plugin_enable: 'Preparing to enable',
			plugin_disable: 'Preparing to disable',
			plugin_reload: 'Preparing to reload',
		};
		const verb = verbs[name] ?? 'Preparing';
		return pluginId ? `${verb} ${pluginId}…` : `${verb} a plugin…`;
	}
	if (name === 'plugins_restrict') return argFlag(args, 'on', false) || argFlag(args, 'off', false) ? 'Preparing restricted mode…' : 'Checking restricted mode…';
	if (name === 'set_task') return notePath ? `Preparing a task in ${notePath}…` : 'Preparing a task…';
	if (name === 'bookmarks') return 'Listing bookmarks…';
	if (name === 'set_bookmark') return notePath ? `Preparing a bookmark for ${notePath}…` : 'Preparing a bookmark…';
	if (name === 'recent_notes') return 'Listing recent notes…';
	if (name === 'get_open_notes') return 'Listing open notes…';
	if (name === 'heading_links') return 'Looking up heading links…';
	if (name === 'unresolved_links') return 'Listing unresolved links…';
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
	if (name === 'run_command') {
		const command = typeof args.command === 'string' ? args.command.trim() : '';
		return command ? `Running ${command}…` : 'Running a command…';
	}
	if (name === 'save_pdf') return notePath ? `Preparing to save ${notePath}…` : 'Preparing to save a PDF…';
	if (name === 'set_property') {
		const propertyName = typeof args.name === 'string' ? args.name.trim() : '';
		return propertyName ? `Preparing ${propertyName}…` : 'Preparing a property change…';
	}
	if (name === 'append_note') return notePath ? `Preparing to append to ${notePath}…` : 'Preparing to append…';
	if (name === 'insert_text') return notePath ? `Preparing to insert into ${notePath}…` : 'Preparing to insert text…';
	if (name === 'move_note') {
		const destination = typeof args.to === 'string' ? args.to.trim() : '';
		return notePath && destination ? `Preparing to move ${notePath} to ${destination}…` : 'Preparing to move a file…';
	}
	if (name === 'delete_note') return notePath ? `Preparing to trash ${notePath}…` : 'Preparing to trash a file…';
	if (name === 'view_image') return notePath ? `Looking at ${notePath}…` : 'Looking at an image…';
	if (name === 'generate_image') return 'Generating an image…';
	if (name === 'ask_user') return 'Waiting for an answer…';
	if (name === 'ask_user_choice') return 'Waiting for a choice…';
	if (name === 'create_note') return notePath ? `Preparing a new note ${notePath}…` : 'Preparing a new note…';
	if (name === 'create_project') return 'Preparing a new project…';
	if (name === 'adopt_project') return notePath ? `Preparing to make ${notePath} a project…` : 'Preparing a project…';
	if (name === 'set_chat_project') return 'Preparing to file a chat…';
	if (name === 'write_file') return notePath ? `Preparing to write ${notePath}…` : 'Preparing to write a file…';
	if (name === 'write_code') return notePath ? `Preparing to write ${notePath}…` : 'Preparing to write source…';
	if (name === 'code_project') return root ? `Reading the project in ${root}…` : 'Reading a code project…';
	if (name === 'code_diagnose') return notePath ? `Checking ${notePath}…` : root ? `Checking ${root}…` : 'Checking a code project…';
	if (name === 'code_format') return notePath ? `Preparing to format ${notePath}…` : 'Preparing to format a file…';
	if (name === 'code_test') {
		const target = typeof args.target === 'string' ? args.target.trim() : '';
		return target ? `Running ${target}…` : root ? `Running tests in ${root}…` : 'Running tests…';
	}
	if (name === 'replace_property_value') {
		const property = typeof args.property === 'string' ? args.property.trim() : '';
		return property ? `Preparing to change ${property}…` : 'Preparing a property value change…';
	}
	if (name === 'rename_property') {
		const from = typeof args.from === 'string' ? args.from.trim() : '';
		const to = typeof args.to === 'string' ? args.to.trim() : '';
		return from && to ? `Preparing to rename ${from} to ${to}…` : 'Preparing a property rename…';
	}
	if (name === 'rename_tag') {
		const from = typeof args.from === 'string' ? args.from.trim() : '';
		const to = typeof args.to === 'string' ? args.to.trim() : '';
		if (Array.isArray(args.changes) && args.changes.length > 1) return `Preparing to rename ${args.changes.length} tags…`;
		return from && to ? `Preparing to rename ${from} to ${to}…` : 'Preparing a tag rename…';
	}
	if (name === 'set_tags') {
		if (Array.isArray(args.paths) && args.paths.length > 1) return `Preparing tags on ${args.paths.length} notes…`;
		return notePath ? `Preparing tags on ${notePath}…` : 'Preparing a tag change…';
	}
	if (name === 'tag_page') {
		const tag = typeof args.tag === 'string' ? args.tag.trim() : '';
		if (Array.isArray(args.tags) && args.tags.length > 1) return 'Preparing tag pages…';
		return tag ? `Finding the page for ${tag}…` : 'Finding a tag page…';
	}
	if (name === 'note_tags') return notePath ? `Reading tags on ${notePath}…` : 'Reading tags…';
	if (name === 'notes_with_tag') return 'Finding notes by tag…';
	if (name === 'list_tags') {
		const prefix = typeof args.prefix === 'string' ? args.prefix.trim() : '';
		return prefix ? `Listing tags under ${prefix}…` : 'Listing tags…';
	}
	if (name === 'find_notes') return 'Finding notes by name…';
	if (name === 'daily_note') return "Finding today's daily note…";
	if (name === 'create_daily_note') return "Preparing today's daily note…";
	if (name === 'list_properties') {
		const property = typeof args.property === 'string' ? args.property.trim() : '';
		return property ? `Listing values of ${property}…` : 'Listing properties…';
	}
	if (name === 'notes_with_property') {
		const property = typeof args.property === 'string' ? args.property.trim() : '';
		return property ? `Finding notes with ${property}…` : 'Finding notes by property…';
	}
	if (name === 'open_tab') return notePath ? `Opening ${notePath}…` : 'Opening a tab…';
	if (name === 'excalidraw_list') {
		const folder = notePath.trim();
		return folder ? `Listing drawings in ${folder}…` : 'Listing drawings…';
	}
	if (name === 'excalidraw_read') return notePath ? `Reading drawing ${notePath}…` : 'Reading a drawing…';
	if (name === 'excalidraw_create') return notePath ? `Preparing drawing ${notePath}…` : 'Preparing a drawing…';
	if (name === 'excalidraw_add') return notePath ? `Preparing to add to ${notePath}…` : 'Preparing to add to a drawing…';
	if (name === 'excalidraw_export') return notePath ? `Preparing to export ${notePath}…` : 'Preparing an export…';
	if (name === 'templater_list') return 'Listing templates…';
	if (name === 'templater_read') {
		const template = typeof args.template === 'string' && args.template.trim() ? args.template.trim() : notePath;
		return template ? `Reading template ${template}…` : 'Reading a template…';
	}
	if (name === 'templater_create') return notePath ? `Preparing a note from a template at ${notePath}…` : 'Preparing a note from a template…';
	if (name === 'templater_apply') return notePath ? `Preparing to apply a template to ${notePath}…` : 'Preparing to apply a template…';
	if (name === 'templater_insert') return notePath ? `Preparing to insert a template into ${notePath}…` : 'Preparing to insert a template…';
	if (name === 'templater_run_commands') return notePath ? `Preparing to run commands in ${notePath}…` : 'Preparing to run template commands…';
	return 'Decaf is writing…';
}
