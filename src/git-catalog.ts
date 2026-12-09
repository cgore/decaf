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
	{
		type: 'function',
		function: {
			name: 'git_show',
			description: 'Read one commit in a Git repository. The text stops at 100000 characters.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					commit: { type: 'string', description: 'The commit to read. Omit for HEAD. A range is refused.' },
					paths: { type: 'array', items: { type: 'string' }, description: 'Only the changes in these paths.' },
				},
				required: [],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_blame',
			description: 'Read the blame for one file in a Git repository. The text stops at 100000 characters.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					file: { type: 'string', description: 'One path inside the repository.' },
					commit: { type: 'string', description: 'Blame as of this commit. Omit for the work tree.' },
				},
				required: ['file'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_ls_files',
			description: 'List files Git tracks in one repository. Pass others to include untracked files that are not ignored. The list stops at 40.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					paths: { type: 'array', items: { type: 'string' }, description: 'Only files under these paths.' },
					others: { type: 'boolean', description: 'Include untracked files that are not ignored. Omit to list tracked files.' },
				},
				required: [],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_reflog',
			description: 'Read the reflog of one Git repository. The list stops at 40 unless max is set, and max cannot pass 100.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					max: { type: 'number', description: 'How many reflog lines to return. Omit for 40. At most 100.' },
				},
				required: [],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_grep',
			description: 'Search one Git repository with git grep. The match is a fixed string and ignores case. Ignored files stay out. The list stops at 40 lines unless max is set, and max cannot pass 100.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					query: { type: 'string', description: 'The fixed string to find. The match ignores case.' },
					paths: { type: 'array', items: { type: 'string' }, description: 'Only search these paths.' },
					max: { type: 'number', description: 'How many lines to return. Omit for 40. At most 100.' },
				},
				required: ['query'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_add',
			description: 'Preview staging paths, or every change. Accept stages them. Undo does not unstage.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					paths: { type: 'array', items: { type: 'string' }, description: 'Paths to stage. Omit when you pass all.' },
					all: { type: 'boolean', description: 'Stage every change, including deletions. Omit when you pass paths.' },
				},
				required: [],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_unstage',
			description: 'Preview unstaging paths, or everything staged. The work tree files stay. Undo does not stage them again.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					paths: { type: 'array', items: { type: 'string' }, description: 'Paths to unstage. Omit when you pass all.' },
					all: { type: 'boolean', description: 'Unstage everything. Omit when you pass paths.' },
				},
				required: [],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_commit',
			description: 'Preview a commit of what is already staged. Pass amend to replace the last commit, including a message-only amend. Undo does not undo the commit.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					message: { type: 'string', description: 'The commit message. At most 10000 characters.' },
					paths: { type: 'array', items: { type: 'string' }, description: 'Commit only these staged paths.' },
					amend: { type: 'boolean', description: 'Replace the last commit. Omit to create a new commit.' },
				},
				required: ['message'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_restore',
			description: 'Preview discarding uncommitted changes in named files. Accept discards them. Undo does not bring them back.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					paths: { type: 'array', items: { type: 'string' }, description: 'Files whose uncommitted changes to discard.' },
					source: { type: 'string', description: 'Restore these files from this commit. Omit to use the index.' },
				},
				required: ['paths'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_branch',
			description: 'List local branches in one Git repository. Pass remote to include remote-tracking branches. Each list stops at 40.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					remote: { type: 'boolean', description: 'Also list remote-tracking branches. Omit to list local branches.' },
				},
				required: [],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_branch_create',
			description: 'Preview creating one branch. Accept creates it. Undo does not delete it.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					name: { type: 'string', description: 'The new branch name.' },
					start: { type: 'string', description: 'The commit the branch starts at. Omit for HEAD.' },
				},
				required: ['name'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_switch',
			description: 'Preview switching to one branch, or creating it and switching. Accept runs git switch. Undo does not switch back.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					branch: { type: 'string', description: 'The branch to switch to.' },
					create: { type: 'boolean', description: 'Create the branch and switch to it. Omit to switch to a branch that already exists.' },
					start: { type: 'string', description: 'The commit a new branch starts at. Pass this only with create.' },
				},
				required: ['branch'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_branch_delete',
			description: 'Preview deleting one local branch. Pass force to delete it even when it is not merged. Undo does not restore it.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					name: { type: 'string', description: 'The local branch to delete.' },
					force: { type: 'boolean', description: 'Delete the branch even when it is not merged. Omit to refuse an unmerged branch.' },
				},
				required: ['name'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_remote',
			description: 'List remotes in one Git repository. A password in a URL is not shown.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
				},
				required: [],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_remote_add',
			description: 'Preview adding one remote. Accept adds it. Undo does not remove it.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					name: { type: 'string', description: 'The remote name.' },
					url: { type: 'string', description: 'The remote URL. A password in the URL is refused.' },
				},
				required: ['name', 'url'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_remote_remove',
			description: 'Preview removing one remote. This does not delete branches. Undo does not add it back.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					name: { type: 'string', description: 'The remote to remove.' },
				},
				required: ['name'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_fetch',
			description: 'Preview fetching from one remote. This downloads. It does not merge and it does not publish.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					remote: { type: 'string', description: 'The remote to fetch. Omit to use the upstream remote, or origin.' },
					refspec: { type: 'string', description: 'One refspec to fetch. Omit for the remote\'s default branches. A refspec cannot start with + or contain a colon.' },
				},
				required: [],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_pull',
			description: 'Preview pulling into the current branch. A conflict stops the command. Decaf does not open a merge tool.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					remote: { type: 'string', description: 'The remote to pull. Omit to use the upstream remote, or origin.' },
					branch: { type: 'string', description: 'The branch to pull. Omit to use the current upstream.' },
					rebase: { type: 'boolean', description: 'Rebase local commits on top of the remote. Omit to merge.' },
					ff_only: { type: 'boolean', description: 'Only fast-forward. Omit to fast-forward only. Pass false to allow a merge commit. Do not pass false with rebase.' },
				},
				required: [],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_push',
			description: 'Preview publishing a branch. Pass force to force-push with --force-with-lease. Accept waits even when the chat is Always.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					remote: { type: 'string', description: 'The remote to publish to. Omit to use the upstream remote, or origin.' },
					branch: { type: 'string', description: 'The branch to publish. Omit to use the current branch. A detached HEAD has to name one.' },
					force: { type: 'boolean', description: 'Force-push with --force-with-lease. Omit to publish without force.' },
				},
				required: [],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_stash_list',
			description: 'List stashes in one Git repository. The list stops at 40.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
				},
				required: [],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_stash_push',
			description: 'Preview stashing changes. Accept stashes them and keeps the stash until it is popped or dropped.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					message: { type: 'string', description: 'A stash message. At most 10000 characters. Omit to let Git write one.' },
					paths: { type: 'array', items: { type: 'string' }, description: 'Stash only these paths. Omit to stash the whole work tree.' },
					include_untracked: { type: 'boolean', description: 'Also stash untracked files. Ignored files stay. Omit to leave untracked files.' },
				},
				required: [],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_stash_apply',
			description: 'Preview applying one stash. The stash stays. A conflict stops the command.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					stash: { type: 'string', description: 'The stash to apply, written as stash@{n}. Omit for stash@{0}.' },
				},
				required: [],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_stash_pop',
			description: 'Preview popping one stash. A clean pop drops it. A conflict keeps it.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					stash: { type: 'string', description: 'The stash to pop, written as stash@{n}. Omit for stash@{0}.' },
				},
				required: [],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_stash_drop',
			description: 'Preview dropping one stash. Accept discards it. Undo does not bring it back.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					stash: { type: 'string', description: 'The stash to drop, written as stash@{n}. Omit for stash@{0}.' },
				},
				required: [],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_tag_list',
			description: 'List tags in one Git repository. The list stops at 40.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					prefix: { type: 'string', description: 'Keep tags that start with this text. Omit to list every tag. A prefix cannot contain *, ?, or [.' },
				},
				required: [],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_tag_create',
			description: 'Preview creating one tag. Decaf does not sign it. Undo does not delete it.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					name: { type: 'string', description: 'The tag name.' },
					commit: { type: 'string', description: 'The commit to tag. Omit for HEAD.' },
					message: { type: 'string', description: 'An annotation. Omit for a lightweight tag. At most 10000 characters.' },
				},
				required: ['name'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_tag_delete',
			description: 'Preview deleting one local tag. This does not publish the deletion.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					name: { type: 'string', description: 'The local tag to delete.' },
				},
				required: ['name'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_merge',
			description: 'Preview merging one branch. A conflict stops the merge. Decaf does not open a merge tool.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					branch: { type: 'string', description: 'The branch to merge into the current branch.' },
					ff_only: { type: 'boolean', description: 'Refuse the merge unless it can fast-forward. Omit to allow a merge commit. Do not pass this with squash.' },
					squash: { type: 'boolean', description: 'Stage the merge and do not commit. Call git_commit after Accept. Do not pass this with ff_only.' },
				},
				required: ['branch'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_rebase',
			description: 'Preview rebasing onto one upstream. A conflict stops the rebase. Decaf does not open an editor.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					upstream: { type: 'string', description: 'The upstream to rebase onto.' },
					branch: { type: 'string', description: 'The branch to rebase. Omit to rebase the current branch.' },
					onto: { type: 'string', description: 'Replay onto this commit instead of the upstream. Omit to replay onto the upstream.' },
				},
				required: ['upstream'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_rebase_continue',
			description: 'Preview continuing a rebase after conflicts are resolved. Decaf does not open an editor.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
				},
				required: [],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_rebase_abort',
			description: 'Preview aborting a rebase. Accept returns the branch to the commit where the rebase started.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
				},
				required: [],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_cherry_pick',
			description: 'Preview cherry-picking one commit. A conflict stops it. Decaf does not open a merge tool.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					commit: { type: 'string', description: 'The one commit to cherry-pick. A range is refused.' },
				},
				required: ['commit'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_revert_abort',
			description: 'Preview aborting a revert that is in progress.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
				},
				required: [],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_revert',
			description: 'Preview a new commit that undoes one commit. The old commit stays. A conflict stops the revert.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					commit: { type: 'string', description: 'The one commit to revert. A range is refused.' },
				},
				required: ['commit'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_cherry_pick_abort',
			description: 'Preview aborting a cherry-pick that is in progress.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
				},
				required: [],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_rebase_skip',
			description: 'Preview skipping the current rebase commit. Accept drops that commit from the rebase. Undo does not put it back.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
				},
				required: [],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_merge_abort',
			description: 'Preview aborting a merge that is in progress. Accept returns the work tree to the state before the merge.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
				},
				required: [],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_reset',
			description: 'Preview moving the branch to one commit. Hard also discards uncommitted changes. Accept waits even when the chat is Always. Undo does not undo the reset.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					to: { type: 'string', description: 'The commit to move the branch to.' },
					mode: { type: 'string', description: 'soft, mixed, or hard.' },
				},
				required: ['to', 'mode'],
			},
		},
	},
	{
		type: 'function',
		function: {
			name: 'git_clean',
			description: 'Preview deleting untracked files. Accept deletes the listed paths. Undo does not bring them back.',
			parameters: {
				type: 'object',
				properties: {
					...LOCATOR,
					paths: { type: 'array', items: { type: 'string' }, description: 'Only clean these paths. Omit to clean the whole work tree.' },
					directories: { type: 'boolean', description: 'Also delete untracked directories. Omit to leave them.' },
					ignored: { type: 'boolean', description: 'Also delete ignored files. Omit to leave them.' },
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
	if (name === 'git_show') return 'Reading one git commit…';
	if (name === 'git_blame') return 'Reading git blame…';
	if (name === 'git_ls_files') return 'Listing git files…';
	if (name === 'git_reflog') return 'Reading the git reflog…';
	if (name === 'git_grep') return 'Searching with git grep…';
	if (name === 'git_add') return 'Preparing to stage…';
	if (name === 'git_unstage') return 'Preparing to unstage…';
	if (name === 'git_commit') return 'Preparing a commit…';
	if (name === 'git_restore') return 'Preparing to discard changes…';
	if (name === 'git_branch') return 'Listing git branches…';
	if (name === 'git_branch_create') return 'Preparing to create a branch…';
	if (name === 'git_switch') return 'Preparing to switch branches…';
	if (name === 'git_branch_delete') return 'Preparing to delete a branch…';
	if (name === 'git_remote') return 'Listing git remotes…';
	if (name === 'git_remote_add') return 'Preparing to add a remote…';
	if (name === 'git_remote_remove') return 'Preparing to remove a remote…';
	if (name === 'git_fetch') return 'Preparing to fetch…';
	if (name === 'git_pull') return 'Preparing to pull…';
	if (name === 'git_push') return 'Preparing to push…';
	if (name === 'git_stash_list') return 'Listing git stashes…';
	if (name === 'git_stash_push') return 'Preparing to stash…';
	if (name === 'git_stash_apply') return 'Preparing to apply a stash…';
	if (name === 'git_stash_pop') return 'Preparing to pop a stash…';
	if (name === 'git_stash_drop') return 'Preparing to drop a stash…';
	if (name === 'git_tag_list') return 'Listing git tags…';
	if (name === 'git_tag_create') return 'Preparing to create a tag…';
	if (name === 'git_tag_delete') return 'Preparing to delete a tag…';
	if (name === 'git_merge') return 'Preparing to merge…';
	if (name === 'git_merge_abort') return 'Preparing to abort a merge…';
	if (name === 'git_rebase') return 'Preparing to rebase…';
	if (name === 'git_rebase_continue') return 'Preparing to continue a rebase…';
	if (name === 'git_rebase_abort') return 'Preparing to abort a rebase…';
	if (name === 'git_rebase_skip') return 'Preparing to skip a rebase commit…';
	if (name === 'git_cherry_pick') return 'Preparing to cherry-pick…';
	if (name === 'git_cherry_pick_abort') return 'Preparing to abort a cherry-pick…';
	if (name === 'git_revert') return 'Preparing to revert…';
	if (name === 'git_revert_abort') return 'Preparing to abort a revert…';
	if (name === 'git_reset') return 'Preparing to reset…';
	if (name === 'git_clean') return 'Preparing to clean…';
	return null;
}
