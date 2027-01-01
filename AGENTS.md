# Decaf

Decaf is a desktop Obsidian plugin. It sits beside the note you have open and helps with that vault. It lives inside Obsidian and talks to the model itself. Claude Code, Codex, and Grok stay outside this plugin.

Harmless, at `D:\Programming\Emacs\harmless`, is the Emacs coding harness. Leave it alone. Decaf is a separate project: a native assistant for Obsidian, and the work is the vault.

This file is the product specification. Describe only what the code does. English prose in this repository follows Strunk and White.

## English prose

Write every English sentence in this repository by the rules of Strunk and White, in *The Elements of Style*. That includes this file, the README, release notes, and any other prose a person will read.

Form the possessive of a singular noun by adding `'s`. In a series of three or more, put a comma after each item except the last. Set a parenthetic phrase off with commas. Put a comma before a conjunction that joins two independent clauses. Join two independent clauses with a semicolon, a conjunction, or a period. Keep each sentence whole. An opening phrase modifies the subject of the sentence.

Make the paragraph the unit of composition. Begin each paragraph with its topic. Use the active voice. State the fact in positive form. When the prohibition is the rule, state the prohibition. Use definite, specific, concrete language. Leave out every word that adds nothing. Keep each sentence on one point. Put coordinate ideas in the same form. Keep related words together. In a summary, keep one tense. Put the emphatic words at the end of the sentence.

Keep the writer in the background. Write in a natural way. Settle the design before the sentences. Prefer nouns and verbs. Revise and rewrite. Write no more than the fact needs. State the fact at its true size. Use a qualifier when the fact needs one. Keep the tone plain. Use ordinary spelling.

Explain the point, then stop. Choose a clear adverb. Make the speaker plain. Prefer the familiar word. Keep clarity when you use a shortcut. Prefer the standard form. Write for the reader.

## Name

The name is Decaf. It is the same drink, without the part that makes people jumpy.

The plugin id and the plugin folder name are `decaf`. Keep them.

Do not reuse an existing Obsidian community-plugin id or display name. Avoid the name of another AI tool or project. These names were already checked and rejected: Paperclip, Axolotl, Murmur, Pumice, Gloss, Glossa, Prompter, Newt, Housecat, Stet, and Hob. No community plugin is named Decaf. DecafClaw is a small personal agent experiment, and DecafDev publishes other Obsidian plugins. Neither is named Decaf.

## Chat notes

A chat is a Markdown note. The name starts with `Decaf Chat`. It can live in any folder, and several chats can be open at once. Frontmatter marks the note as a chat:

```yaml
---
decaf: chat
---
```

An optional `model` property overrides the model for that note. `decaf-account` stores which named connection the note uses. The transcript is the body of the note.

Turns are `#### You` and `#### Decaf`, so a message can use `#`, `##`, and `###` as groupings. A new turn records its local time in an HTML comment on the heading, such as `#### You <!-- 2026-11-29 15:04 -->`. The chat window shows that time beside the role. A turn without the comment has no time.

A Decaf turn also records that run under the heading, one comment a line: `<!-- decaf-account: work -->`, `<!-- decaf-model: grok-4.7 -->`, `<!-- decaf-context: 256000 -->`, and `<!-- decaf-effort: xhigh -->`. A run omits context or effort when it has none.

It can also record `<!-- decaf-prompt: 1200 -->`, `<!-- decaf-cached: 400 -->`, `<!-- decaf-completion: 80 -->`, `<!-- decaf-reasoning-tokens: 20 -->`, and `<!-- decaf-calls: 4 -->`. Cached and reasoning tokens are omitted when the server did not send them. The prompt is the last model call in that reply. The call count records how many model calls that reply made. A prompt saved without a call count adds every model call in that reply.

The window shows the account name, the model, the context, and the effort beside the time. When that account is gone, the window shows the stored id.

## The chat window

The composer is Obsidian's editor, so wikilink and tag suggestions and the formatting shortcuts work there. Enter inserts a line. Ctrl+Enter or Command+Enter sends.

While a reply is being written, the composer stays open. Ctrl+Enter or Command+Enter queues the note, and the queue is listed above the composer. A finished reply sends the queued notes together as one You turn, then writes the next reply.

Read now, and Ctrl+Shift+Enter or Command+Shift+Enter, stops the reply and sends the note in the composer, or the first queued note when the composer is empty. The other queued notes stay until that next reply finishes. Stop leaves the queue. A queued note is written into the chat only when it is sent.

The chat title, and the name in the pane header, can be edited to rename the note. Enter or leaving the title saves it. Escape restores the old name. F2 starts that rename.

The chat header has Open as note, which shows the file in the normal editor. When that file is open as a note, and it is a Decaf chat, the note header has Open as chat, and that switches the same pane back.

The more options menu on a chat lists the note actions, such as bookmark, rename, move, and delete. Reading view, source mode, find in note, and export to PDF stay on Open as note.

The line above the composer drags up or down to resize it, and that height is remembered. Pasted images and files are saved as attachments. Turns and the preamble render with Obsidian's Markdown preview. A note link there opens a normal note in the normal editor. A link to another chat stays on the chat.

### The chat bar

The chat bar is flush right: the account name, the sign-in email, Change Account, then the model, Change Model, and the meter. Change Account opens the account list the same way Change Model opens its list. A gear at the far right opens Decaf settings, and the keyboard icon beside it opens that plugin's hotkeys.

The bar shows the model to the right of the account: the name, the context window, and the reasoning effort, such as Grok 4.7, 256k, and Extra High. A chat that has chosen its own stores `model`, `context`, and `effort` in its frontmatter.

An xAI request sends the model id and `reasoning_effort` when the catalog lists that effort. A server request sends the model id. The context window is remembered with the choice and feeds the meter.

Farther right, past Change Model, the meter shows how full that window is, such as 400 B / 250 kB, using binary B, kB, MB, GB, and TB. That meter is a button named Usage.

Usage opens a panel that estimates the next request: the system prompt, and inside it the instructions, the tool list, the skills, and the open tabs, then You, Decaf, the tool reminder, the tool definitions sent with the request, the draft, and the free space. Four characters are about one token. A line marked included is already inside the system prompt.

The panel shows the prompt and cached tokens from the last model call in the latest reply, and the completion and reasoning tokens that reply wrote. When several replies have counts, it also adds completion across them. A prompt saved without a call count adds every model call in that reply.

Cached tokens are already inside the prompt count, and reasoning tokens are already inside the completion count. Tool results stay in the server count and drop out of the next estimate.

For an xAI account, Change Model asks in that order: model, then tokens, then detail. The same control sets the account's default in plugin settings.

For an LM Studio account or an OpenAI-compatible account, Change Model asks that server for its models, shows a searchable table, and accepts a typed id. The table shows the name, and when the server reports them, whether the model is loaded, the context window, the size, and whether it can use tools or images. Choosing a listed model fills the context window from that model.

When LM Studio is on this computer and LM Link names a machine, the table also shows that machine, and the same model on two machines is two rows. The model, size, and machine columns filter as you type. State is a choice of Loaded or Not loaded. Context keeps models whose window is at least the number typed, such as 32768 or 32k. Can use has a checkbox for each capability the list reports.

Each column except Load and Unload has a sort button. The first click sorts that column, the second reverses it, and the third returns to loaded models first. Choosing a row whose model is also on another machine sets LM Studio's preferred device to that machine.

An LM Studio account lists models from LM Studio's native API, and Load and Unload on that table put a model in memory or free it. An OpenAI-compatible account still reads LM Studio's native list when that server answers, so a compatible LM Studio URL can show the loaded window and those other fields.

### Roots on the chat

A row under the chat bar lists the vault first, then this chat's extra roots, from the left. Change Roots, at the right of that row, opens the roots panel.

Change Roots lists this chat's root notes, and it can create one or link one that already exists. The note field suggests vault notes as you type, the same way a wikilink does, and the last row creates a new note. Choosing a note keeps its body and its other properties and writes the root fields.

A root note is `decaf: root`, with `decaf-root-name`, `decaf-root-type` (`vault`, `code`, or `folder`), `decaf-version-control` (`none` or `git`), `decaf-writes` (`allow` or `refuse`), and `decaf-root-paths` for each computer.

The chat stores ordered wikilinks under `decaf-roots`. A filed chat uses ancestor roots first, then this project's roots, then note-only chat roots. An older machine map under that key still works until a root note replaces it.

Configure on a root sets its type, version control, writes, and this computer's folder. Saving the note is enough. The vault is always the home workspace.

### What a turn includes

Each send adds a system card for every open tab. A note includes its path, the heading at its cursor, and its frontmatter. The note that last had focus also includes the selection, or the cursor line, and comes first.

A Decaf chat tab and a project tab are left out. A root page is listed from the note's saved path and frontmatter. The card stays out of the note.

A vault `AGENTS.md` on the way from the last focused note to the vault root is included, nearer file winning, and each extra root contributes the `AGENTS.md` at its root. The chat window reads and writes that note.

## Projects

A project is a Markdown note marked `decaf: project`. The body is free-form. A turn looks under `# Decaf` for `## Brief`, `## Decisions`, and `## To-dos`. That heading can sit anywhere in the note. A missing heading sends nothing for that part.

Optional project frontmatter is `decaf-roots`, `decaf-account`, `model`, `effort`, `context`, and `decaf-approve`. A new project leaves those unset.

A project owns a folder when it is a folder note, or when it sits in a folder that is not the vault root. A vault-root note that is not a folder note owns no folder.

A project whose note sits in a subdirectory of another project's folder is a sub-project of the nearest such ancestor. Same-folder projects are siblings. Nesting has no depth limit. Parent comes from the folder path.

A chat joins one project with `decaf-project`, a wikilink to the project note. A chat filed to the child uses the whole chain. A chat filed to the parent leaves the child's brief out. Filed chats stay in Recent chats. Existing chats stay unfiled.

A bad `decaf-project` acts as unfiled, shows a red error on the chat bar and the picker, and Fix opens the picker. The picker searches projects as you type and can clear the link.

A filed chat uses ancestor roots first, then this project's roots, then note-only chat roots. Duplicates stay once. A child cannot drop an ancestor root. A chat cannot drop a root from its project chain. An older machine map counts as note-only roots.

Change Roots on a filed chat edits the filed project by default. Note only adds a root for that chat.

Settings cascade from Decaf defaults, then each project from the outside in, then a note-only chat. A missing account, model, context, effort, or approval on a child uses the nearest ancestor that set it.

The chat bar writes the filed project by default. Note only stores account, model, or approval on that chat. Missing `decaf-approve` on a filed chat inherits. Ask on a note-only chat is stored as `decaf-approve: ask`. If a note-only account cannot use the inherited model, that account's default model is used.

A turn sends every ancestor brief and open to-do, then this project's, up to 8000 characters, and says so when that is cut. Decisions and completed to-dos stay out. The model reads the rest with `read_note`.

The model may edit the project body and frontmatter through Accept. Move, trash, and `create_note` of a project are refused. Project notes stay out of vault lists and the open-tab card. A project note cannot be adopted as a root or a skill.

### The project page

Opening a project note opens the project page. The project page is a custom view that shows the note. A wikilink there opens a normal note in the normal editor. A link to another project stays on the project page.

That note has the same reading view, Live Preview, and source mode as a normal note. Reading view shows the body. Live Preview and source include the frontmatter and the text under `# Decaf`.

The book button switches reading and editing. Ctrl+E or Command+E does the same. The code button, and Source mode in the pane menu, switch Live Preview and source. That menu also lists the note actions, such as bookmark, rename, move, and delete.

Open as note and Open as project switch the same pane, including the file menu and Decaf: Open current note as project. The project page header has Config. When that file is open as a note, the note header has Config beside Open as project.

### The project sidebar

The right sidebar tab uses the coffee cup icon, and that sidebar has tabs for Brief, Decisions, To-dos, Chats, and Config. The heading is the path of project links, outermost first. Each name opens that project page.

A project with ancestors also has a tab for each level. The current project starts selected. Choosing a level keeps the Brief, Decisions, To-dos, Chats, or Config tab and loads that project. A project with no ancestors keeps a single name link and skips the level tabs. Those lower tabs edit only the selected project.

Brief and Decisions are Obsidian editors, and a change writes that section of the selected project note. The chosen tab is remembered. Open to-dos are checkable and write immediately. Config shows inherited roots and defaults, and writes this project's own roots and defaults. Chats lists every chat filed to the selected project newest first, and New chat files the new chat there.

Hide Decaf Project collapses that sidebar and leaves the coffee cup. That header control uses the coffee cup. Clicking the tab opens the right bar and shows that project. Show Decaf Project brings that sidebar back on the project tab.

Collapsing or expanding the right sidebar does the same, and Hide Decaf Project and Show Decaf Project follow whether that sidebar is open on the Decaf project tab. Another tab there leaves Show Decaf Project. That choice is remembered.

Config lists the roots already on this project, with Remove, and each name opens that root note. A search suggests another root note as you type. It also writes account, model, context, effort, and approval. The Config tab on the project sidebar uses that same root list and search.

### A filed chat

A filed chat keeps that coffee cup tab in the right sidebar, even when the project page has not been opened. Clicking the tab opens the right bar and shows that project. That sidebar has the same path, level tabs, and lower tabs.

Brief and Decisions on that sidebar are Obsidian editors, and a change writes the selected project note.

Hide project collapses that sidebar and leaves the coffee cup. Show project brings that sidebar back on the project tab. Collapsing or expanding the right sidebar does the same, and Hide project and Show project follow whether that sidebar is open on the Decaf project tab. Another tab there leaves Show project. That choice is remembered.

Config on that chat sidebar can move the chat to a different project. A checkbox there, checked by default, moves the chat into the destination folder when that project is a folder note.

### Creating and filing projects

New project is on the menu and the command palette. The note field suggests vault notes as you type, and the last row creates a new note. A new project sits beside the active note, or at the vault root.

When Folder Note Revamped is on, the project follows that plugin's type and name. An existing note keeps its body. A note already marked `decaf:` is refused. Adopting while folder notes are on turns the note into a folder note.

New chat from the project page goes beside the project note, or inside the folder when the project is a folder note. Filing an existing chat from the chat bar asks whether to move it into that folder. Config on a filed chat uses a checkbox, checked by default.

Decaf: Move chat to project in the command palette files the open chat, and asks whether to move it. The picker searches projects as you type, the same way the file opener searches notes. No project leaves the chat where it is.

The model can preview a new project, adopt an existing note as a project, and set `decaf-project` on a chat, including a move into the project folder. Accept is required.

## Roots

Opening a root note opens the root page. The root page is a custom view that shows the note. A wikilink there opens a normal note in the normal editor. A link to another root stays on the root page.

That note has the same reading view, Live Preview, and source mode as a normal note. Reading view shows the body. Live Preview and source include the frontmatter.

The book button switches reading and editing. Ctrl+E or Command+E does the same. The code button, and Source mode in the pane menu, switch Live Preview and source. That menu also lists the note actions, such as bookmark, rename, move, and delete.

Open as note and Open as root switch the same pane, including the file menu and Decaf: Open current note as root. The root page header has Config.

When that root note is open as a note, the note header has Open as root and Config. That form writes `decaf-root-name`, the type, version control, writes, and each computer's folder. It marks this computer the same way, and Add for this computer opens the folder dialog when this computer has no folder.

### The root sidebar

The right sidebar, under a coffee cup tab, has tabs for Git, Projects, and Config when this computer's folder is a Git repository. When that folder is not a repository, the tabs stay Projects and Config. The chosen tab is remembered.

Projects lists the projects that link this root. Each name opens that project page, and Remove drops the root from that project. A search suggests another project as you type.

Config has the name, the type, version control, writes, and each computer's folder. The folder for this computer is marked as this computer. When this computer has no folder, that is shown in red, and Add for this computer opens the folder dialog. Browse changes a folder that is already set.

Hide Decaf Root collapses that sidebar and leaves the coffee cup. Show Decaf Root brings it back. Collapsing or expanding the right sidebar does the same, and Hide Decaf Root and Show Decaf Root follow whether that sidebar is open on the Decaf root tab. That choice is remembered.

### The Git tab

The Git tab is a client for that folder, with buttons, menus, and checkboxes. The top shows Head for the current branch or detached HEAD, Merge or Rebase for the upstream, Push when a push remote is set, and Tag when the repository has tags.

Under those lines, Status opens first. It holds Fetch, Pull, Push, and Force with lease, then the commit form, work in progress, conflicts, untracked files, unstaged changes, staged changes, stashes, unpushed commits, and unpulled commits. The commit form has the message, Commit, Reword, Extend, Fixup, Squash, and Amend. Switching Status, Files, Log, Branches, Tags, Remotes, or The Rest shows that pane and leaves the headers and those tabs in place. A pane already drawn stays in the background. Refresh reloads the Git tab. Stage, Unstage, Discard, Ignore, a hunk action, and a stash update Status and leave the headers and the other Git panes in place. A log control updates the Log pane. A Git write that can change the branch or the history reloads the panes already drawn. A clean tree says so.

Untracked files, Unstaged changes, and Staged changes are H1s. A fold button beside each one opens or closes that section. Untracked files lists every file. Each directory is a fold with a checkbox. That checkbox is partial when only some files under the directory are checked, and a click then checks the rest. Stage, Discard, and Ignore on a directory use every file under it. Each untracked file is an H2 named by its file name. Each file in Unstaged changes and Staged changes is an H2. A fold button beside that file opens or closes its patch. Each other changed file is a foldout for its patch. Each hunk in that patch is an H3. Stage hunk, Unstage hunk, and Discard hunk sit on that hunk when the section allows them. Opening or closing a file updates that foldout. Checking a file, or Select all, updates that section and leaves the rest of the pane in place. While a section has changes, its buttons stay up: Select all or Deselect all, then Stage or Unstage, Discard, Ignore, and Blame when that section allows them. With no file checked, those buttons use every file in the section.

Files lists the repository tree. Log lists commits. Branches lists local branches, then each remote as its own group. Tags lists each tag, its date, and its subject. Remotes lists each remote with its fetch and push URLs. The Rest holds the other actions.

Files shows the repository as a tree. A revision field at the top starts on the current work tree. Tab completes a SHA, a branch, or a tag. Every directory starts closed. A closed directory draws its files when it opens. Directories and files use Material Icon Theme icons. A closed directory shows a closed folder, and an open directory shows an open folder. A named folder such as `src` uses that folder's icon when the pack has one. A directory click opens or closes that directory. Each file shows the icon for its name or extension. A file the pack does not know shows the pack's file icon. A file click selects that file and shows its contents in a pane under the tree. Each file shows its size on the right, in binary B, kB, MB, GB, and TB. That pane starts at half the tree area, and the line between them drags to resize it. A Files refresh keeps the current tree until the new list is ready.

Contents, Blame, Diff, History, Previous, and Next sit on the file view. Contents and Blame show line numbers, wrap a long line, and color the source with Obsidian's Prism highlighter. A file Prism does not know stays plain text. Blame also shows each line with its commit, author, and date. The author column is wide enough for the longest name in that blame. The commit hash opens that commit on the Log tab. Diff asks for the other revision, and Tab completes it the same way. History lists the commits that touched that file, and choosing one shows that version. Previous and Next move through those commits. History, Previous, Next, and Blame follow the file across renames. A path filter keeps matching files and their parent directories. On the current work tree, each unstaged, staged, untracked, ignored, or conflicted file shows that word as a small colored badge. Ignored files start hidden, and a toggle shows them.

On the work tree, Stage and Unstage run at once, and Discard, Rename, and Delete ask first. Those writes appear only on the work tree. A binary file says so. An image is shown. A long text file stops at 100000 characters. After stage, unstage, discard, rename, or delete, every Git pane already drawn is reloaded.

The log lists commits with the graph and refs. HEAD is marked with a dot in place of the graph asterisk. The commit hash opens that commit. The hash, the branches, and the tags use a monospace font, and the commit message stays in the usual font. Each commit keeps the author and the author date in two columns on the right. The date is the local time to the minute, such as `2026-12-30 16:21`. A long author name ends with an ellipsis. The selected commit shows the full name. Author and Date in Display hide those columns. Both start on.

The list scrolls, and the selected commit stays in a pane under that list. Each file is an H2. A fold button beside it opens or closes its patch. Each hunk in that patch is an H3. Opening or closing a file updates that foldout. Unfold all or Fold all opens or closes every file in that commit. The patch colors added lines green and removed lines red. That pane starts at half the list area, and the line between them drags to resize it.

The log can show the current branch, HEAD, related branches, other revisions, local branches, all branches, all references, reflog objects, matching branches or tags, a merge, a reflog, WIP refs, a shortlog, or cherry commits. Filters cover the author, dates, message, changed text, a file, and the usual history and order choices. Find highlights commits that contain text, touch a path, or add or remove a string. Go to jumps to a commit or ref already in the list.

Branches shows each branch with its tip subject and how far it is from the current branch, such as 3 ahead, 1 behind. A matching branch says same commit. Each group is an H1, and a fold button beside it opens or closes that group. The groups start open. The list leaves `origin/HEAD` out.

A click on the branch name selects that branch and shows its commits under the list. Switch stays on its own button. The current branch starts selected. If HEAD is detached, no branch is selected until a branch is clicked. Those commits use the same rows as the Log tab, and the list shows 256 commits. The hash opens that commit. The branch list scrolls, and that commit's files and patch stay in a pane under the commit list. That pane starts at half the list area, and the line between them drags to resize it.

Create starts at HEAD. When a commit is open under the selected branch, Create starts at that commit. Create leaves the current branch checked out. After create, the new branch is selected and its commits are shown. A local branch has Switch, Rename, and Delete. The current branch has Rename and Delete. A remote branch has Switch. Switch on a remote branch creates a local branch with the same name and checks it out, tracking that remote branch. If that local branch already exists, Switch checks out the local branch. Delete asks first. If Git refuses an unmerged branch, that refusal is shown. After switch, create, delete, or rename, every Git pane already drawn is reloaded.

Tags shows each tag in three columns: the tag, the date, and the subject. The date is the local time to the minute. An annotated tag uses the tag message. A lightweight tag uses the commit subject. Create tag, Checkout, Push, and Delete sit in one row at the top. Name and Version sit over the tag column, and Date sits over the date column. A click on the tag name selects that tag. The newest tag starts selected. With no tags, none is selected. Name, Version, and Date sort the list, and a second click on the chosen sort reverses it. Date starts selected, newest first. The sort and the direction are remembered. Create tag asks for the name, the commit, and an optional message. The commit starts at HEAD. A message makes an annotated tag. The tag stays unsigned. After create, the new tag is selected. Checkout, Push, and Delete use the selected tag. Checkout asks first, then leaves HEAD detached at that tag. Push asks first, then sends that tag to the usual push remote, the same one Status uses. If none is set, it asks which remote. Delete asks first, and the deletion stays local. After delete, the newest remaining tag is selected. With none left, none is selected. Log can still create a tag on the open commit. After create, checkout, push, or delete, every Git pane already drawn is reloaded.

Remotes shows each remote with its fetch URL and its push URL. A password in a URL stays hidden. A click on the remote name selects that remote. Its actions sit under the list. origin starts selected when it exists, otherwise the first remote. With no remotes, none is selected. Add remote asks for the name and the URL, adds the remote, then fetches it. After add, the new remote is selected. The selected remote has Fetch, Rename, Remove, Prune, Change fetch URL, and Change push URL. Status still fetches the usual remote. Rename asks for the new name, and tracking branches move with the remote. Remove asks first. That remote's tracking branches go with it, and local branches stay. Prune asks first, then removes stale remote-tracking branches for that remote. A URL change asks for the new URL, and fetch and push change separately. After add, fetch, rename, remove, prune, or a URL change, every Git pane already drawn is reloaded.

## The Decaf menu

The coffee icon on the left ribbon opens the Decaf menu in the left sidebar. The command is Decaf: Open menu. The menu bar has Config, Hotkeys, New chat, and New project. Config opens Decaf settings. Hotkeys opens that plugin's hotkeys. New chat creates a chat note, the same as Decaf: New chat. New project creates a project note, the same as Decaf: New project.

Under the bar, Recent chats folds, and that fold is remembered. The heading shows how many chat notes the vault has. It lists the ones changed most recently, up to 40. Choosing one opens that chat. A chat inside the configuration folder is left out.

Projects folds under that, and that fold is remembered. The heading shows how many project notes the vault has. It lists every project newest first, up to 40. Choosing one opens the project page. Configure on that row opens the project form. A project inside the configuration folder is left out.

A row under that has New email. It creates an email note, the same as Decaf: New email. Recent emails folds under that, and that fold is remembered. The heading shows how many email notes the vault has. It lists the ones changed most recently, up to 40. Each row shows who it is to, and whether it is local, a draft, or sent. Choosing one opens that note. An email inside the configuration folder is left out.

A row above Roots has Add folder. The note field suggests vault notes as you type, the same way a wikilink does, and the last row creates a new note. Choosing a note keeps its body and its other properties and writes the root fields. A new note is created in the vault root. The note stores the type, version control, writes, and this computer's path. Browse opens the system folder dialog at the typed path, or the home folder.

Roots folds under that, and that fold is remembered. The heading shows how many root notes the vault has. It lists the ones changed most recently, up to 40. Choosing one opens the root page. Configure on a row sets the type, version control, writes, and this computer's folder. Saving the note is enough.

When that root note is open as a note, the note header has Open as root and Config, and that form writes the name and each computer's folder as well. The folder for this computer is marked as this computer. When this computer has no folder, that is shown in red, and Add for this computer opens the folder dialog.

A row above Skills has New skill. It creates a skill note and opens it in the normal editor. Skills folds under that, and that fold is remembered. The heading shows how many skills are in use. It lists each one, up to 40. Choosing a vault skill opens its note. Configure sets the name, the description, when to use it, and whether Decaf uses it only when you name it. A skill that ships with Decaf offers Use your own, which copies it into a note. That note replaces the skill when the name matches.

## Settings

Decaf settings has tabs: Accounts, Mail, Chat, Vault, and Permissions. Accounts opens first. The chosen tab stays while that settings page is open.

The Accounts tab holds the model accounts. Each account starts folded, and the folded row shows the sign-in, the model, and whether it is the default. An open account groups Account, Sign-in, Model, and Connection. Default for new chats is one choice at the top of that tab.

The Mail tab holds mail and calendar sign-ins. Each sign-in starts folded, and the folded row shows whether it is signed in, whether mail and calendar are on, and whether it is the default mailbox. An open sign-in groups Account, Sign-in, and Calendars. Default mailbox is one choice at the top of that tab.

The Chat tab holds Default approval. The Vault tab holds Machine name and Version control. The Permissions tab holds the rules and the hooks.

## Accounts

Accounts are named connections. Several can point at the same provider, each with its own base URL, model, and credentials. xAI is one. LM Studio is another.

The usual xAI base URL is `https://api.x.ai/v1` and the usual model is `grok-4.7`. An account can sign in with Grok, hold a console API key, or both. Sign-in uses the device-code flow: Decaf shows a code, opens the browser, and stores that account's access token and refresh token in the vault's plugin data.

Each named account signs in separately. A signed-in account sends its access token, and Decaf refreshes it shortly before it expires. The API key is used when that account has no sign-in.

Check usage on a signed-in xAI account reads that account's included plan: the plan name, the used and left percent, the weekly or monthly period, and the reset time. Prepaid credit and on-demand spend are shown when the reply includes them. The chat Usage panel shows the same account figures under Account. An xAI account needs a sign-in before it can read that figure.

An OpenAI-compatible account whose base URL is Gab AI can check that account's credits: monthly allotment, purchased credits, total available, and the reset time. That check uses the account's API key. Other account types show no credit balance.

### LM Studio

An LM Studio account talks to LM Studio. The default base URL is `http://localhost:1234/v1`. The API key is optional, and it is used when Require Authentication is on.

Load models reads LM Studio's native model list, `GET {origin}/api/v1/models`, then `/api/v0/models`, and shows a searchable table of chat models. Embeddings and decision models stay out. The table shows whether a model is loaded, the context window, the size, and whether it can use tools or images.

When the base URL is this computer, Decaf also reads `lms ls --json`, `lms link status --json`, and `lms ps --json`, and the table shows the machine for each row. The same model on two machines stays two rows.

State is a choice, Context is a minimum window, and Can use is a checkbox for each capability the list reports. The other columns filter as you type. Each column except Load and Unload has a sort button. The first click sorts that column, the second reverses it, and the third returns to loaded models first. Choosing or loading a row whose model is also on another machine runs `lms link set-preferred-device` for that machine.

Load calls `POST {origin}/api/v1/models/load` with the model key and, when one is set, `context_length`. Unload calls `POST {origin}/api/v1/models/unload` with the loaded instance id. Choosing a listed model fills the context window when LM Studio reports one. The context window can still be typed, and it is only for the meter.

Chat uses `POST {base URL}/chat/completions`, so the vault tools and the transcript keep working. Native LM Studio chat stays unused. An older OpenAI-compatible account whose base URL uses port 1234 becomes an LM Studio account on load, and keeps its id, name, model, and context window.

### OpenAI-compatible servers

An OpenAI-compatible account talks to a server you name, such as Gab AI at `https://gab.ai/v1`. The base URL can be this machine, another machine, or a rented VM, any `http://` or `https://` host. The API key is optional.

Load models calls `GET {base URL}/models` and shows a searchable table. When that reply includes a context window, size, or capabilities, the table shows them. Each column has a sort button. The first click sorts that column, the second reverses it, and the third returns to loaded models first.

If that server is LM Studio, Decaf also reads LM Studio's native model list for the loaded window, size, and capabilities. Choosing a listed model fills the context window when the server reports one. The context window can still be typed, and it is only for the meter.

The client speaks chat completions: `POST {base URL}/chat/completions`. OpenAI and Claude as their own providers are not implemented yet.

## Mail and calendars

Mail and calendars are named sign-ins, separate from model accounts. Several can use the same provider, and each address is its own sign-in. Google is the first provider.

Decaf uses one Desktop OAuth client for every Google sign-in. Sign-in shows the link so it can be copied, opens it in the default browser, and listens on 127.0.0.1. Sign in again uses that same link, and the current sign-in stays until the new one finishes. Tokens stay in plugin data.

A signed-in mailbox can be searched and read with `mail_search` and `mail_read`. `mail_send` and `mail_draft` wait for Accept. Undo leaves a sent message in place, and undo leaves a draft in place.

Each account has its own calendars. The user turns on the ones Decaf may use, and the primary starts on. `calendar_list`, `calendar_events`, `calendar_read`, `calendar_instances`, and `calendar_freebusy` return text.

`calendar_create_event`, `calendar_update_event`, `calendar_delete_event`, `calendar_move_event`, `calendar_create`, `calendar_update`, `calendar_delete`, and `calendar_share` wait for Accept, including when the chat is Always. The preview says whether guests are emailed. Undo leaves that mail as it was sent, and undo leaves a cancelled event or a removed calendar as it is.

The card lists signed-in mailboxes and enabled calendars. Pass account or calendar when more than one matches. Other providers are not implemented yet. The tool names stay the same.

## Email notes

An email is a Markdown note, `decaf: email`. The body is the message. The envelope is frontmatter: `decaf-email-account`, `decaf-email-to`, `decaf-email-cc`, `decaf-email-bcc`, `decaf-email-subject`, and `decaf-email-status` (`local`, `draft`, or `sent`).

A new note starts `local`. Editing it leaves the message unsent. Decaf: New email creates the note. The file name comes from the subject. An empty subject gets a dated name. The name stays put after that.

Decaf: Save email draft and Decaf: Send email wait for Accept. The note header shows Send email, Save email draft, Add vault attachment, and Add file attachment. A sent note shows Reply, Reply all, and Forward there. Accept shows Bcc, the signature, and every attachment. Undo leaves a sent message in place, and undo leaves the draft in place.

Save stores `decaf-email-draft-id` and `decaf-email-drafted`. The next save updates that draft. A missing draft is created again. Send stores `decaf-email-sent`, `decaf-email-id`, `decaf-email-thread`, and `decaf-email-message-id`, and drops the draft id. Send from `local` can go straight to `sent`. A send needs a recipient in To, Cc, or Bcc.

The From name and the signature live on the mailbox sign-in. The signature is shown on Accept and stays out of the note. The note keeps Bcc after send. `decaf-email-reply-to` is an optional outgoing Reply-To.

Save and send turn the Markdown into an HTML part and a plain-text part. Bold, italic, bold italic, strikethrough, headings, lists, links, quotes, inline code, and fenced code translate. A wikilink becomes the note name as text. Raw HTML is escaped and sent as text. The plain part keeps a link's address, and an image is named like `[image: porch.png]`.

A vault embed of png, jpeg, gif, or webp is inlined where it sits, up to 10 MB, and the note keeps the embed. Alt text and a width such as `![[Photos/porch.png|300]]` become the image alt and the displayed width. A web image stays a remote address. svg and bmp stay out. A missing image or a file over 10 MB stops the send. The whole message stops at 25 MB.

`decaf-email-attachments` is a dictionary. The key is the file name on the email. A string value is a vault wikilink. A map value is one absolute path per computer, keyed by the same machine name a root uses, and a path can sit outside the vault. A computer named `name` is only a path key.

The picker asks for the key and starts from the file's own name. A name already in use gets the next free name, such as `Q4 brief 2.pdf`. Adding another computer adds a path under that key. An embed of a file that is not an inline image is an attachment too. A wikilink that is not an embed stays text.

A missing file, a folder, a relative path, this email note, a path in the configuration folder, a path a deny rule covers, an empty key, or a key with a slash or a line break stops the send. This computer missing a path for a local attachment stops the send.

Decaf: Reply to email, Reply all to email, and Forward email start a new email note from a sent one. The answered note stays as it is. `decaf-email-reply` stores `id`, `thread`, `message-id`, `references`, and `note` when the message is an email note. A Gmail message with no email note omits `note`. Decaf: Reply to message, Reply all to message, and Forward message ask for a Gmail id.

When From is someone else, Reply sets To from Reply-To, or else From. When From is this mailbox, Reply sets To from the original To. Reply all adds the other recipients and leaves this mailbox off.

The subject gains `Re:` unless it already begins with that. A forward gains `Fwd:` unless it already begins with that, starts with an empty To, and copies attachments that the email note already points at. Files that exist only in Gmail are copied once they are saved where the note can point.

The body starts with room to write and a Markdown quote of the plain text. After send, `decaf-email-references` is the chain that message sent, ending with its own message id. The body of an email note can be edited like any other note.

## Tools

A turn can read and search. The card lists the tools. The same list is sent again after the transcript, so an older reply that says a tool is missing does not stick. Tool calls from one reply run together, the status names each one still running, and their results stay in call order. Tool results stay out of the chat note.

### Reading and search

`read_note` reads one vault note, a text file in one extra root, or a PDF in either place, and stops at 100000 characters. A longer note can be read by heading, and a long open note uses the heading from its tab. The section runs until the next heading of the same or higher level. Pass `include_children` false to stop at the first child heading.

A PDF is read with the PDF.js Obsidian already loads. The result includes the page text, the outline, and highlights or notes stored in the file. Pass `page` for one page, or `heading` for an outline entry. A PDF with no text layer says so.

`search` looks through one root: Markdown notes in the vault, skipping the configuration folder, the text of vault PDFs, or the named extra root. Pass `folder` to search that vault folder and the notes under it, up to 20 excerpts.

`grep_search` finds every line in vault notes that contains one passage. The match ignores case. Pass `folder` to stay in that folder and the notes under it. The list stops at 20 lines unless `max_results` is set, and it never passes 100. It searches Markdown notes, and PDFs stay out.

`find_notes` returns paths whose file name or frontmatter alias matches, up to 40, and leaves the bodies out.

`list_properties` lists frontmatter property names and how many notes use each one. A prefix keeps names that start with it. Pass `property` to list that property's values. Decaf chats are left out. The result stops at 200 names or 40 values.

`notes_with_property` returns the paths and frontmatter of notes whose frontmatter property equals one value. The match ignores case. A list matches when one item equals the value. Pass `folder` to stay in that folder and the notes under it. Pass `missing` to list notes that lack the property. Decaf chats are left out. The result stops at 40 notes.

`daily_note` returns today's path from the core Daily notes plugin, using that plugin's folder and date format, and leaves the note uncreated. When Daily notes is off, it says so.

`create_daily_note` previews creating that note when it is missing. Accept leaves the new note closed. Accept and Open opens it in a tab. Undo leaves the new note in place. A configured template is copied as written.

An extra root whose version control is Git is searched with `git grep`, so ignored files stay out. When that repository check fails, the search returns no hits and leaves the folder unwalked. A legacy folder map tries `git grep` and then walks. An extra vault walks, and that walk skips `.obsidian`. Vault search reads the vault's Markdown notes and PDFs, and it skips the configuration folder.

`links` and `backlinks` come from Obsidian's link index. `unresolved_links` lists wikilinks and embeds that point at no file, up to 40, each line the source path and the missing name. `heading_links` lists notes that link to one heading, up to 40, each line the source path and the heading text.

`recent_notes` lists paths the workspace opened, paths changed recently, and paths created recently, up to 20 in each list, and leaves the bodies out. `get_open_notes` lists the notes open in editor tabs and marks the active one. Decaf chats are left out. The list leaves the bodies out.

### Notes, folders, and files

`read_canvas` reads one canvas as its nodes and edges. A node contributes its text or its file path. The outline stops at 40 nodes. The file stays unchanged.

`read_base` reads one Bases file as its filters, formulas, properties, summaries, and views, then the file text. Each section stops at 40 lines. The file text stops at 100000 characters. The file stays unchanged.

`create_base` previews a new Bases file. A path with no extension gains `.base`. Accept leaves the new file closed. Accept and Open opens it. Undo leaves that new file in place.

`edit_base` previews one exact replacement in a Bases file. Accept leaves a closed base closed, and undo leaves that save in place. Accept and Open opens it.

`folder_links` lists unique destination paths linked from the notes directly in one vault folder. Pass `nested` to include the folders under it. The list stops at 40 paths and leaves the bodies out.

`orphan_notes` lists markdown notes that nothing links to. A link from a note to itself stays out of that count. Decaf chats are left out. The list stops at 40 paths and leaves the bodies out.

`folder_tree` lists every folder and note below one vault folder. The list stops at 40 items and leaves the bodies out.

`list_files` lists the files and folders directly in one vault folder. Omit the path, or pass `/`, for the vault root. A file line includes its size. The list stops at 40 items and leaves the contents unread. A path inside the configuration folder is refused, and a denied path is left out.

`rename_heading` previews renaming one heading and the links that point at it. The preview shows the old heading, the new heading, and how many notes change. Accept updates an open note through the editor. A closed note is saved directly, and undo leaves that save in place. A heading that appears more than once is refused. The rename stops at 200 notes.

`move_heading` previews moving one heading and the text under it into a new note. The preview shows the heading, the new path, and the text that moves. The source note keeps a link, written as a wikilink or a Markdown link to match the vault. Links that pointed at the heading point at the new note. Accept updates an open note through the editor. A closed note is saved directly, and undo leaves that save in place. Undo leaves the new note in place.

`reveal_file` shows a vault file in the file explorer. The file stays unchanged. The chat keeps focus.

`note_tasks` lists the tasks in one note from the metadata cache. Each row is open or done, the line number, and the task text. The list stops at 40 tasks.

`note_headings` lists the headings in one note from the metadata cache. Each line is the heading, and the list stops at 40. The body stays unread.

`get_note_metadata` reads one note's size, created and modified times, the word count of the body, the heading count, frontmatter, tags, aliases, and outgoing links. The body stays out of the result. Each list stops at 40.

`set_task` previews marking one of those lines done or open. The preview shows the line. Accept leaves a closed note closed. Accept and Open opens it.

`bookmarks` lists file and folder bookmarks from the core Bookmarks plugin when that plugin is already enabled. When Bookmarks is off, it says so. `set_bookmark` previews adding or removing one. Accept updates bookmarks.

### Edits and new notes

`propose_edit` shows a preview in the chat, with the old text and the new text side by side. Removed text is red, and added text is green. Pass `hunks` to replace several passages in that same note. Each passage must appear once. A later passage can use text an earlier passage just wrote.

Accept applies every passage together, including when an earlier edit of that note already changed it. A passage that still matches more than once is refused. Accept leaves a closed note closed and saves it directly. Undo leaves that save in place.

Accept and Open opens the note and applies the change through the editor, so Obsidian's undo still works, and it leaves the cursor where it is. An open note is changed through the editor either way, and the cursor stays put. Accept and Reject stay available while a reply is still being written.

`append_note` previews text added at the end of a note, or under one heading. Accept leaves a closed note closed. Accept and Open opens it.

`insert_text` previews text inserted before one line. Line numbers start at 1. A line one past the end adds the text there. Accept leaves a closed note closed. Accept and Open opens it. An empty note asks for `append_note`.

`move_note` previews moving or renaming a vault file. The preview shows the old path, the new path, and how many notes link to it. A name with no extension keeps the current extension. Accept uses the file manager so links update. Undo leaves the file at the new path. The chat note, a project note, a path inside the configuration folder, and a denied path are refused.

`delete_note` previews moving a vault file to the trash. Accept follows the Deleted files setting. Undo leaves the file in the trash. The chat note, a project note, a path inside the configuration folder, a denied path, and a folder are refused. The file goes to the trash.

`create_note` shows a preview of a new Markdown note. A project uses `create_project`. `adopt_project` previews making an existing note a project. `set_chat_project` previews filing a chat or clearing that link. A Bases file uses `create_base`. Accept leaves the new note closed. Accept and Open opens it to the left, to the right, or in a new tab. Undo leaves that new note in place.

`open_tab` opens a file that already exists and leaves the chat focused.

The model cannot edit the chat note or a root note. The model may edit a project note through Accept.

### Properties and tags

`set_property` previews one frontmatter property, or several when `changes` is passed. `add` and `remove` change a list. `kind` can be text, number, checkbox, or date. Omit `kind` to write text. The body and the other properties stay. A tag change stays on `set_tags`.

`rename_property` previews renaming one property on every note that has it, up to 200 notes. An open note is updated through the editor. A closed note is saved directly, and undo leaves that save in place. Decaf chats are left out. Tags stay on `rename_tag`. A Bases file keeps the old name.

`replace_property_value` previews replacing one whole value of a property on every note that has it, up to 200 notes. A list changes only the matching item. The match ignores case. An open note is updated through the editor. A closed note is saved directly, and undo leaves that save in place. Decaf chats are left out. Tags stay on `set_tags`. A Bases file keeps the old value. Accept leaves a closed note closed. Accept and Open opens it. Reject discards the preview.

`list_tags` lists vault tags and how many notes use each one. A prefix such as `contact` keeps that tag and its children.

`notes_with_tag` returns the paths and frontmatter of notes that use a tag. A parent tag includes nested tags such as `contact/work` unless `nested` is false. Several tags can require all of them or any of them, and `exclude` drops one. `untagged` lists notes with no tags. The result stops at 40 notes.

`note_tags` lists the tags on one note and marks each one frontmatter or body.

`set_tags` previews adding or removing tags on one note, on several paths, or on every note that matches a tag query. Pass `folder` to stay in that folder and the notes under it. A folder with no tag matches every note in it. One preview covers the whole change, up to 200 notes.

Added tags go in the frontmatter `tags` list. Removed tags leave the frontmatter and the body, and a tag inside a code span stays. `nested` also removes child tags. Accept on one note leaves a closed note closed, and Accept and Open opens it. Accept on several notes updates an open note through the editor and saves a closed note directly, and undo leaves that save in place.

`rename_tag` previews renaming a tag on every vault note that uses it, up to 200 notes. Pass `changes` to rename several tags in that same preview, up to 40. Child tags follow unless `nested` is false. Renaming a tag to `parent/name` nests it. A case change is kept. A rename onto a tag that already exists merges, and the preview says that Accept cannot be undone.

An alias that is exactly the tag, such as `"#contact"`, is renamed too, so a tag page follows the tag. A tag inside a code span stays. Accept updates a note that is already open through the editor. A closed note is saved directly, and undo leaves that save in place.

`tag_page` reports a note whose alias is exactly that tag. Pass `tags` for several. A missing page is created in one preview. The file name is the tag with slashes written as spaces. Pass `folder` for the parent, or omit it for the vault root. Accept leaves the new notes closed. Accept and Open opens them. Undo leaves them in place. At most 40 tags. Decaf chats and project notes are left out of the vault lists.

### Images, questions, and PDFs

`view_image` reads one vault image and attaches it so the model can see it. The formats are png, jpg, jpeg, gif, webp, svg, and bmp. A file over 10 MB is refused. The image stays out of the chat note. A path inside the configuration folder and a denied path are refused.

`generate_image` asks an xAI account for one image from `grok-imagine-image-2.0`. The image is attached for the model to see. Accept saves it into the vault and opens it. Undo leaves the file in place. A path inside the configuration folder, a denied path, and an existing file are refused. An LM Studio account or an OpenAI-compatible account says it cannot generate an image.

`ask_user` shows one question and waits for the answer. Stop ends the wait. The question stays out of the chat note.

`ask_user_choice` shows one question and up to 12 choices. A typed answer is allowed unless `allow_custom` is false. Stop ends the wait. The question stays out of the chat note.

`save_pdf` previews saving a public PDF into the vault. Accept writes the file and opens it in a tab. Undo leaves it in place.

### Plugins

`enabled_plugins` lists community plugins and core plugins that are already enabled, by id and name. It leaves a plugin stopped.

`plugins` lists installed plugins, including ones that are off. Pass `filter` `core` or `community`, and `versions` to include the community plugin version. `plugin` reads one installed plugin by id.

`plugin_install` previews installing a community plugin from the community directory. Pass `enable` to turn it on after install. The user accepts before the download. Undo leaves the plugin installed.

`plugin_uninstall` previews removing an installed community plugin. Undo leaves the plugin removed.

`plugin_enable`, `plugin_disable`, and `plugin_reload` preview that change for an installed plugin. Pass `filter` when the id needs core or community. Decaf refuses to disable, uninstall, or reload itself.

`plugins_restrict` reports whether restricted mode is on. Pass `on` or `off` to preview changing it. Accept reloads Obsidian, and restricted mode keeps community plugins off until it is turned off.

`excalidraw_list`, `excalidraw_read`, `excalidraw_create`, `excalidraw_add`, and `excalidraw_export` are included only while the Excalidraw plugin is enabled. Decaf leaves that plugin as the user set it.

`excalidraw_list` lists drawings, up to 40. `excalidraw_read` counts the elements and lists text and frame names. `excalidraw_create` previews a new drawing. Accept leaves it closed. Accept and Open opens it. Undo leaves it in place. `excalidraw_add` previews elements added to a drawing that is already open. A closed drawing stays unchanged. `excalidraw_export` previews a PNG or SVG saved into the vault. Accept writes the file and opens it. Undo leaves it in place.

`templater_list`, `templater_read`, `templater_create`, `templater_apply`, `templater_insert`, and `templater_run_commands` are included only while the Templater plugin is enabled. Decaf leaves that plugin as the user set it.

`templater_list` lists templates in the templates folder, folder templates, file templates, startup templates, and template hotkeys, up to 40. Each row gives the path, the kind, and where it applies. `templater_read` reads one template source and leaves it unrun.

`templater_create` previews a new note from a template. Templater keeps an existing file and writes the next name, such as Name, Name_0, or Name_1. The extension comes from the template. Accept leaves the note closed. Accept and Open opens it. Undo leaves it in place.

`templater_apply` previews a template appended to an existing note. The note stays first, the template output is appended after it, and frontmatter is merged. `templater_insert` previews a template inserted at the cursor of an open note. A closed note stays unchanged. `templater_run_commands` previews running the Templater commands already in a note. The result replaces that note. A template runs when the user accepts, and it can read other notes, create other notes, or ask a question.

### Extra roots and code

`write_file` asks the user to accept writing one text file in a folder root or an extra vault. `write_code` asks the user to accept writing one text file in a code root. A missing file takes the full text. An existing file takes exact passages. Accept writes the bytes and can create a missing parent inside the root.

There is no Accept and Open. Undo leaves the file in place. The save leaves the repository uncommitted. A code root refuses `write_file`. A folder root or an extra vault refuses `write_code`. The running vault stays on `create_note` and `propose_edit`. Writes Refuse blocks these saves before a preview exists. A note tool leaves a root note unchanged.

`code_project` reads a code root and reports its manifest and the build, check, format, and test commands. It leaves those commands unrun. A folder root, an extra vault, and the running vault are refused.

`code_diagnose` runs that check and returns file, line, and message. Pass path to keep problems in that file or folder. It can write a compiler cache. It leaves source unchanged, leaves the repository uncommitted, and runs without asking.

`code_format` asks the user to accept formatting one source file in a code root. The formatter runs first and the preview is its text. Accept writes the file. Undo leaves it in place, and this leaves the repository uncommitted. A project with no single-file formatter says so.

`code_test` runs the tests for a code root and returns the failures. Pass target for one test name or file. It follows Ask, Smart, or Always, because a test can change files. It leaves the repository uncommitted.

### Web and commands

`web_search` asks DuckDuckGo and returns a title, a URL, and a snippet.

`web_fetch` reads one public http or https page and returns its text. A link keeps its address, and a relative link is written as a full address. A private, loopback, or link-local address is refused. A domain allow rule fetches without asking. A domain deny rule refuses the host. Any other public host asks in the chat, and Allow once saves no rule.

`run_command` runs one program and its arguments in the vault, or in an extra root when a root is named. A command allow rule runs it. A command deny rule refuses it. A read-only command such as git status, git diff, or git log runs without asking unless a deny rule matches it. A shell builtin stays unrun. A command that chains another command still asks. Anything else asks first.

A command runs as one program and its arguments, with no shell. A pipe, a chain, or a redirect is refused. The environment keeps the path and a few system variables. A program can still open a file by its path. Formatting a disk, wiping free space, or deleting a drive root is refused, and an allow rule leaves that refusal in place.

### Approval, rules, and hooks

The Chat tab in Decaf settings has Default approval for a new chat: Ask, Smart, or Always. Ask is the usual choice. The chat stores that choice as `decaf-approve`. Absent means ask. A chat can still change it on its bar.

Ask shows the prompt. Smart asks the same account with no tools, leans toward allow, and shows the prompt for a real concern: deleting or overwriting files, installing or updating software, publishing, pushing, or sending a message, credentials, or a login or payment page. Always skips the prompt. A failure shows the prompt. A deny rule, the denylist, and a hook still stop the call. A note change still waits for Accept.

A hook is a command on the Permissions tab in Decaf settings. It runs in the vault before a tool call and receives JSON on standard input with the tool name and its arguments. Exit 0 lets the tool through. Any other exit blocks it, and the output is the reason. A hook on the denylist stays unrun. Stop ends the hook. The hook command uses the shell.

A path deny rule blocks reading or writing that path. A path outside the vault and this chat's extra roots follows that chat's Ask, Smart, or Always choice. The vault and those extra roots stay readable until a path rule denies them. Rules are edited on the Permissions tab in Decaf settings.

### Previews and replies

Previews appear as tabs on one card. The user can open any tab and accept or reject that preview. When more than one preview is waiting, Accept all and Reject all are on the card. The accept area is 40% of the chat window. A tall preview scrolls inside its card, and its buttons stay at the bottom of that card.

Accept all accepts every waiting preview in order and leaves a closed file closed. A failure stops there and leaves that preview and the ones still waiting. Reject all drops every waiting preview.

The reply that is kept is the model's final Markdown. The reply streams into the chat as Markdown while it arrives. A finished block stays on screen, and the open tail is drawn again. A timer runs while Decaf is writing, and Stop ends that reply without waiting for a tool that has already started. Stop leaves a queued note waiting. A preview from that tool is dropped.

Reasoning stays with the turn under Thinking, and Thinking is Markdown. Words written before a tool call stay in the reply. The chat note is written once, when that reply is finished. A reply that sends nothing for two minutes ends on its own. A failed reply keeps the text already shown, and the error stays on screen.

## Git tools

Chat Git tools stay separate from the Git tab. A read returns text. A change waits for Accept. `run_command` still runs a raw program.

`git_init` previews creating a Git repository. Pass `root` or `path`. Omit both for the vault. Accept runs `git init`. Undo leaves `.git` in place.

`git_status` reads the branch and at most 40 changed files. `git_diff` reads a patch or a summary, and the text stops at 100000 characters. `git_log` reads recent commits, at most 40 unless max is set, and max cannot pass 100. `git_show` reads one commit, and the text stops at 100000 characters. `git_blame` reads the blame for one file, and the text stops at 100000 characters.

`git_ls_files` lists tracked files. Pass others to include untracked files that are not ignored. The list stops at 40. `git_reflog` reads the reflog, at most 40 unless max is set, and max cannot pass 100. `git_grep` searches one repository with a fixed string and ignores case. Ignored files stay out. The list stops at 40 unless max is set, and max cannot pass 100.

Search of an extra root whose version control is Git uses git grep. When that repository check fails, the search leaves the folder unwalked. A root set to None is walked. A chat that still stores only a folder path keeps git grep and then a walk.

`git_add` previews staging paths, or every change. Accept stages them. Undo leaves them staged. `git_unstage` previews unstaging paths, or everything staged. The work tree files stay. Undo leaves them unstaged. `git_commit` previews a commit of what is already staged. Pass amend to replace the last commit. Undo leaves the commit in place. `git_restore` previews discarding uncommitted changes in named files. Accept discards them. Undo leaves those changes discarded.

`git_branch` lists local branches. Pass remote to include remote-tracking branches. Each list stops at 40. `git_branch_create` previews creating one branch. Accept creates it. Undo leaves it in place. `git_switch` previews switching to one branch, or creating it and switching. Accept runs git switch. Undo leaves the new branch checked out. `git_branch_delete` previews deleting one local branch. Pass force to delete it even when it is not merged. Undo leaves it deleted.

`git_remote` lists remotes in one Git repository. A password in a URL stays hidden. `git_remote_add` previews adding one remote. Accept adds it. Undo leaves it in place. `git_remote_remove` previews removing one remote. Branches stay. Undo leaves the remote removed.

`git_fetch` previews fetching from one remote. This downloads. The current branch stays as it is, and nothing is published. `git_pull` previews pulling into the current branch. A conflict stops the command. Decaf opens no merge tool. `git_push` previews publishing a branch. Pass force to force-push with --force-with-lease. Accept waits even when the chat is Always.

`git_stash_list` lists stashes in one Git repository. The list stops at 40. `git_stash_push` previews stashing changes. Accept stashes them and keeps the stash until it is popped or dropped. `git_stash_apply` previews applying one stash. The stash stays. A conflict stops the command. `git_stash_pop` previews popping one stash. A clean pop drops it. A conflict keeps it. `git_stash_drop` previews dropping one stash. Accept discards it. Undo leaves it dropped.

`git_tag_list` lists tags in one Git repository. The list stops at 40. `git_tag_create` previews creating one tag. Decaf leaves the tag unsigned. Undo leaves it in place. `git_tag_delete` previews deleting one local tag. The deletion stays local.

`git_merge` previews merging one branch. A conflict stops the merge. Decaf opens no merge tool. `git_merge_abort` previews aborting a merge that is in progress. Accept returns the work tree to the state before the merge.

`git_rebase` previews rebasing onto one upstream. A conflict stops the rebase. Decaf opens no editor. `git_rebase_continue` previews continuing a rebase after conflicts are resolved. Decaf opens no editor. `git_rebase_abort` previews aborting a rebase. Accept returns the branch to the commit where the rebase started. `git_rebase_skip` previews skipping the current rebase commit. Accept drops that commit from the rebase. Undo leaves it skipped.

`git_cherry_pick` previews cherry-picking one commit. A conflict stops it. Decaf opens no merge tool. `git_cherry_pick_abort` previews aborting a cherry-pick that is in progress. `git_revert` previews a new commit that undoes one commit. The old commit stays. A conflict stops the revert. `git_revert_abort` previews aborting a revert that is in progress.

`git_reset` previews moving the branch to one commit. Hard also discards uncommitted changes. Accept waits even when the chat is Always. Undo leaves the reset in place. `git_clean` previews deleting untracked files. Accept deletes the listed paths. Undo leaves them deleted.

The Vault tab in Decaf settings has Version control for the vault, None or Git. When that setting is Git and the vault folder is not a repository, a card offers to initialize it or set version control to None.

## Skills

Six skills ship inside the plugin: find-notes, link-note, summarize, revise, draft, and tasks. A plugin update replaces them. Each turn's card lists every skill's name, description, and when to use it, and `read_skill` loads the body.

A vault note with `decaf: skill` is the user's skill. `decaf-skill-name`, `decaf-skill-description`, and `decaf-skill-when-to-use` name it. The same name replaces the bundled skill for that chat, and the bundled text stays in the plugin.

The Decaf menu lists each skill as Decaf's or as a vault path. New skill creates a note in the normal editor. Configure on that row writes the name, the description, when to use it, and whether Decaf uses it only when you name it.

`decaf-programs`, `decaf-references`, and `decaf-assets` are read with the skill. Running a program is not implemented. Memory and plan mode are not implemented.

## Implementation

The plugin is desktop-only and written in TypeScript. Obsidian loads a bundled `main.js`. The license is the 3-clause BSD in `LICENSE`. Copyright (c) 2026 Christopher Mark Gore, Soli Deo Gloria.

## Repository

The repo is `D:\Programming\Obsidian\decaf`. The branch is `master`. There is no `main`. `origin` is `https://github.com/cgore/decaf.git`, and `master` tracks `origin/master`.

The public version is 1.6.0, and it is desktop-only. `versions.json` maps that version to Obsidian 1.8.7. `1.0.1` through `1.5.1` map to 1.8.7 as well. `loadLocalStorage` and `saveLocalStorage` set that floor.

A tag pushed to origin runs `.github/workflows/release.yml`, which builds and opens a draft GitHub release containing `manifest.json`, `main.js`, and `styles.css`. A tag named `untagged-*` is ignored, so publishing that draft starts no further release. Push a tag only when the user asks. Listing the plugin in the community directory is still a separate submission.

## Loading it into Obsidian

Obsidian loads a folder inside a vault. It reads this git repo only after that folder points at the repo or holds the plugin files.

The open vault is `C:\Users\cgore\OneDrive\Documents`. Community plugins are already enabled. The plugin folder is:

```
C:\Users\cgore\OneDrive\Documents\.obsidian\plugins\decaf\
```

Obsidian treats that folder as a plugin when it contains `manifest.json` and `main.js`, and the manifest `id` is `decaf`.

For development, junction that folder to this repo:

```powershell
New-Item -ItemType Junction -Path 'C:\Users\cgore\OneDrive\Documents\.obsidian\plugins\decaf' -Target 'D:\Programming\Obsidian\decaf'
```

The vault is on OneDrive, and a junction inside a synced folder can confuse sync. If it does, copy `manifest.json`, `main.js`, and `styles.css` into the plugin folder after each build.

Then run "Reload app without saving" and enable Decaf under Settings, Community plugins. The Hot Reload plugin can reload `main.js` when it changes.
