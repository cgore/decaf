// Git tool names and card text. No Obsidian import, so the unit tests can load it.

const LOCATOR = {
	root: { type: 'string', description: 'A root name, or vault. Omit when you pass path. Omit both for the running vault.' },
	path: { type: 'string', description: 'A folder on this computer. Omit when you pass root. Omit both for the running vault.' },
};

export const GIT_TOOLS = [
	{
		type: 'function',
		function: {
			name: 'git_init',
			description: 'Initialize a Git repository in a folder that is not one yet. Accept creates .git. Undo does not remove it.',
			parameters: { type: 'object', properties: { ...LOCATOR }, required: [] },
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_status',
			description: 'Read the branch and the changed files in one Git repository. The list stops at 40 files.',
			parameters: { type: 'object', properties: { ...LOCATOR }, required: [] },
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_diff',
			description: 'Read a diff in one Git repository. Pass staged, a commit, or paths. Pass stat for the summary. The text stops at 100000 characters.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					staged: { type: 'boolean', description: 'Diff the index. Omit to diff the work tree. Do not pass this with commit.' },
					commit: { type: 'string', description: 'Diff this commit. Omit to diff the work tree. Do not pass this with staged.' },
					paths: { type: 'array', items: { type: 'string' }, description: 'Paths inside the repository. Omit to diff the whole tree.' },
					stat: { type: 'boolean', description: 'Return the summary instead of the patch.' },
				},
				required: [],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_log',
			description: 'Read recent commits in one Git repository. The list stops at 40 unless max is set, and max cannot pass 100.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					max: { type: 'number', description: 'How many commits to return. Omit for 40. At most 100.' },
					commit: { type: 'string', description: 'Start at this commit. Omit to start at HEAD.' },
					paths: { type: 'array', items: { type: 'string' }, description: 'Only commits that touch these paths.' },
				},
				required: [],
			},
		},
	},
];

const GIT_NAMES = new Set(GIT_TOOLS.map((tool) => tool.function.name));

export function isGitTool(name: string): boolean {
	return GIT_NAMES.has(name);
}

export function gitToolStatus(name: string): string | null {
	if (name === 'git_init') return 'Preparing to initialize Git…';
	if (name === 'git_status') return 'Reading git status…';
	if (name === 'git_diff') return 'Reading a git diff…';
	if (name === 'git_log') return 'Reading the git log…';
	return null;
}
