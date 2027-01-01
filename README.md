# Decaf

![Decafino Writerino](Decafino-Writerino.jpeg)

Decaf is an AI assistant for an Obsidian vault. Each chat is a Markdown
note, so the conversation stays in the vault with the rest of your notes.
Decaf talks to xAI, LM Studio, or an OpenAI-compatible server.
Decaf keeps no service of its own.

Decaf can read and search notes, follow links, and work with tags, tasks,
daily notes, canvases, Bases, PDFs, and images. It can search the web and
run a command in the vault or in a code checkout. Excalidraw and Templater
are available when those plugins are on. A change to a note waits
for you to click Accept.

Each message includes the open tabs and any `AGENTS.md` files that apply.
Commands, new sites, and paths outside the vault follow the chat's
approval setting, the allow and deny rules, and any hooks. A skill is a
note you can write or replace. The chat header shows the model, the
reasoning effort, and how full the context window is.

Decaf is desktop only. The project page is
[cgore.com/obsidian/decaf](https://cgore.com/obsidian/decaf/).

## Videos

- [Obsidian Decaf - AI in your notes](https://youtu.be/R7yxcg7ZcE4)
- [Obsidian Decaf 1.6.0](https://youtu.be/LKHRrvuv3h8)

## Start here

1. Download `manifest.json`, `main.js`, and `styles.css` from the
   [latest release](https://github.com/cgore/decaf/releases).
2. Put those three files in `<vault>/.obsidian/plugins/decaf/`.
3. Reload Obsidian. Turn on Decaf under Settings, Community plugins.
   Turn restricted mode off.
4. Open Settings, Decaf. On the Accounts tab, add an xAI account, an
   LM Studio account, or an OpenAI-compatible server.
5. Click the coffee icon to open the Decaf menu, then New chat.
   Decaf: New chat in the command palette does the same.

Enter starts a new line. Ctrl+Enter sends. On macOS, Command+Enter sends.
The Send button does the same.

To build it yourself, see Build below.

## What leaves this machine

A turn goes to that account's server. An xAI account uses
`https://api.x.ai/v1`. An LM Studio account uses the base URL you typed,
usually `http://localhost:1234/v1`. An OpenAI-compatible account uses the
base URL you typed. The open-tab card goes with the turn. Tool results go
back to that same server.

Sign-in tokens and API keys stay in the vault's plugin data, `data.json`.
Checking usage on a signed-in xAI account asks xAI how much of that
plan is left. Checking usage on a Gab AI account asks Gab how many
credits are left.

Web search asks DuckDuckGo. Fetching a page, or saving a PDF, reads the
public address the chat asked for. A private address is refused.

Generate image calls xAI before you accept the preview. That spends the
account. Accept saves the file into the vault.

## Approval

A new chat starts on Ask unless Default approval on the Chat tab in
Decaf settings says Smart or Always. Ask waits before a command, a new
public site, or a path outside the vault and this chat's extra roots.
Smart leans toward allow and asks when the call is a real concern.
Always skips those three prompts. A chat can change the setting on
its bar.

A deny rule, the denylist, and a hook stop the call. Rules and hooks
are edited on the Permissions tab. A change to a vault note waits for
Accept.

A move, a file sent to the trash, and a save to a closed note stay in
place after undo. Accept and Open writes an open note through the editor,
so that change can be undone.

## Chat notes

A chat is a Markdown note. Frontmatter marks it:

```yaml
---
decaf: chat
decaf-account: work
---
```

`decaf: chat` marks the note. `decaf-account` is the id of the connection
the chat uses. An optional `model` property overrides that account's
model. A chat can also store `context` and `effort`. The transcript is
the rest of the note:

```markdown
#### You

Hello

#### Decaf

Hi
```

Turns are `#### You` and `#### Decaf`, so a message can use `#`, `##`,
and `###` to group a long chat. Text before the first turn stays in the
note as a preamble. A fenced code block can contain those headings
without starting a new turn.

A new turn records its time on the heading,
`<!-- 2026-11-29 15:04 -->`. The window shows the clock beside the role,
and the date when the turn is from another day.

A Decaf turn records the run on the following lines, one comment each:
`<!-- decaf-account: work -->`, `<!-- decaf-model: grok-4.7 -->`,
`<!-- decaf-context: 256000 -->`, and `<!-- decaf-effort: xhigh -->`.
Context and effort are left out when that run has none.

A reply can also store `<!-- decaf-prompt: 1200 -->`,
`<!-- decaf-cached: 400 -->`, `<!-- decaf-completion: 80 -->`,
`<!-- decaf-reasoning-tokens: 20 -->`, and `<!-- decaf-calls: 4 -->`.
Cached and reasoning tokens are left out when the server omitted them.
The prompt is the last model call in that reply. The call count records
how many model calls that reply made. A prompt saved without a call
count adds every model call in that reply.

The window shows the account name, the model, the context, and the
effort beside the clock. When that account is gone, the window shows
the stored id. Reading view hides these comments.

You can rename the note, move it, and link it like any other note.
Click the chat title, or the name in the pane header, and type a new
name. Enter or leaving the title saves it. Escape restores the old name.
F2 starts that rename, the same as a normal note.

## Projects

A project is a Markdown note marked `decaf: project`. The body is free-form.
A turn looks under `# Decaf` for `## Brief`, `## Decisions`, and `## To-dos`.
That heading can sit anywhere in the note. A missing heading sends nothing
for that part. The brief and the open to-dos go together, up to 8000
characters. If that is cut, the card says so. Decisions and completed
to-dos stay out. The model reads the rest with `read_note`.

A project owns a folder when it is a folder note, or when it sits in a
subfolder of the vault. A vault-root note owns a folder when it is a
folder note. Any other vault-root note owns no folder. A project whose
note sits in a subdirectory of another project's folder is a
sub-project of the nearest such ancestor.
Same-folder projects are siblings. Nesting has no depth limit. Parent
comes from the folder path.

A chat joins a project with `decaf-project`, a wikilink to the project
note. Filed chats stay in Recent chats. Existing chats stay unfiled until
you file them. A bad project link acts as unfiled, and the chat bar shows
the error in red. Fix opens the picker, which searches projects as you
type and can clear the link.

Opening a project note opens the project page. The project page shows
the note. A wikilink there opens a normal note in the normal editor. A
link to another project stays on the project page.

That note has the same reading view, Live Preview, and source mode as a
normal note. Reading view shows the body. Live Preview and source
include the frontmatter and the text under `# Decaf`. The book button
switches reading and editing. Ctrl+E or Command+E does the same. The
code button, and Source mode in the pane menu, switch Live Preview and
source. That menu also lists the note actions, such as bookmark, rename,
move, and delete.

The right sidebar, under a coffee cup tab, has tabs for Brief,
Decisions, To-dos, Chats, and Config. The heading is the path of project
links, outermost first. Each name opens that project page.

A project with ancestors also has a tab for each level. The current
project starts selected. Choosing a level keeps the Brief, Decisions,
To-dos, Chats, or Config tab and loads that project. A project with no
ancestors keeps a single name link and skips the level tabs. Those
lower tabs edit only the selected project.

Brief and Decisions are Obsidian editors, and a change writes that
section of the selected project note. The chosen tab is remembered.
Open to-dos on the project sidebar write the project note at once.

Hide Decaf Project collapses that sidebar and leaves the coffee cup, so
you can work on the project itself. Clicking the tab opens the right bar
on the project. Hide Decaf Project and Show Decaf Project use the coffee
cup. Show Decaf Project brings that sidebar back on the project tab.
Collapsing or expanding the right sidebar does the same. Those buttons
follow whether that sidebar is open on the Decaf project tab. Another
tab there leaves Show Decaf Project. That choice is remembered.

Open as note on the project page shows the file in the normal editor.
When that file is a project, the note header has Open as project and
Config. Config lists the roots already on this project, with Remove,
and each name opens that root note. A search suggests another root
note as you type. It also writes account, model, context, effort, and
approval. The project page header has the same Config button.

A filed chat keeps that coffee cup tab in the right sidebar. The
project page can stay closed. Clicking the tab opens the right bar
and shows that project. That sidebar has the same path, level tabs,
and lower tabs. Brief and Decisions there are the same editors, and a
change writes the selected project note.

Hide project collapses that sidebar and leaves the coffee cup. Show
project brings the sidebar back on the project tab. Collapsing or
expanding the right sidebar does the same. Those buttons follow whether
that sidebar is open on the Decaf project tab. Another tab there leaves
Show project. That choice is remembered.

Config on that chat sidebar can move the chat to a different project. A
checkbox there, checked by default, moves the chat into the destination
folder when that project is a folder note.

New project on the Decaf menu, and Decaf: New project, ask for a name or
an existing note. The note field suggests vault notes as you type, and the
last row creates a new note. A new project sits beside the active note, or
at the vault root. When Folder Note Revamped is on, the project is a
folder note of that plugin's type and name. An existing note keeps its
body. A note already marked for Decaf is refused. Adopting a note while
folder notes are on turns it into a folder note.

New chat on the project page puts the chat beside the project note, or
inside the folder when the project is a folder note. Filing an existing
chat from the chat bar asks whether to move it into that folder. Config
on a filed chat uses a checkbox, checked by default.

Decaf: Move chat to project in the command palette files the open chat,
and asks whether to move it. The picker searches projects as you type,
the same way the file opener searches notes. No project in the picker
leaves the chat where it is.

Projects on the Decaf menu folds, and that fold is remembered. The
heading shows how many project notes the vault has. It lists every
project, newest first, up to 40. Choosing one opens the project page.
Configure on that row opens the same project form.

A filed chat uses ancestor roots first, then this project's roots, then
any roots marked Note only on that chat. Each root appears once. A child
keeps every ancestor root. A chat keeps every root from its project
chain. Change Roots edits the filed project by default.

Account, model, context, effort, and approval follow Decaf, then each
project from the outside in, then a Note only choice on that chat. A
missing value on a child uses the nearest ancestor that set it. The
chat bar writes the filed project unless Note only is on.

A chat filed to the child uses the whole chain. A chat filed to the
parent leaves the child's brief out. A turn sends every ancestor brief
and open to-do, then this project's, up to 8000 characters.

## The chat window

The message box is Obsidian's editor. Wikilink and tag suggestions, and
the formatting shortcuts, work there. Drag the line above the box to
resize it. The height is remembered. Paste a note, a table, or a fenced
block as-is. Pasted or dropped images and files are saved with the
vault's attachment settings and inserted as a link or an embed.

Each turn, and the preamble, is shown with Obsidian's Markdown preview.
A note link in that preview opens a normal note in the normal editor.
A link to another chat stays on the chat.

While a reply is being written, the composer stays open. Ctrl+Enter, or
Command+Enter on macOS, queues the note. The queue is listed above the
composer. A finished reply sends the queued notes together as one You
turn, then writes the next reply.

Read now, and Ctrl+Shift+Enter or Command+Shift+Enter, stops the reply
and sends the note in the composer, or the first queued note when the
composer is empty. The other queued notes stay until that next reply
finishes. Stop leaves the queue. A queued note is written into the chat
when it is sent.

A reply appears as Markdown while it arrives. A finished block stays on
screen, and the open tail is drawn again. A timer runs while Decaf is
writing. Stop ends that reply. Reasoning stays with the turn under
Thinking, and Thinking is Markdown. Words written before a tool call stay
in the reply.

Tool calls from one reply run together, and the status names each one
still running. The chat note is written once, when that reply is
finished. A reply that sends nothing for two minutes ends on its own.
A failed reply keeps the text already shown, and the error stays on
screen.

The chat bar is flush right: the account name, the sign-in email, Change
Account, then the model, Change Model, and the meter. Change Account
opens the account list. Switching writes `decaf-account` on the note.

The bar shows the model, its context window, and its reasoning effort,
such as Grok 4.7, 256k, and Extra High. To the right of Change Model,
the bar shows how full that window is, such as 400 B / 250 kB. Amounts
under one kilobyte stay in B. Larger amounts step through kB, MB, GB,
and TB, each 1024 of the one before. A gear at the far right opens
Decaf settings, and the keyboard icon beside it opens Decaf hotkeys.

For xAI, Change Model walks through model, then tokens, then detail.
Settings uses the same steps for that account's default.

For LM Studio or an OpenAI-compatible server, Change Model lists the
models that server reports in a searchable table, and you can type an
id. The table shows the name and, when the server reports them, whether
the model is loaded, the context window, the size, and whether it can
use tools or images.

When LM Studio is on this computer and LM Link is on, the table also
names the machine, and the same model on two machines is two rows. The
model, size, and machine columns filter as you type. State is a choice
of Loaded or Not loaded. Context keeps models whose window is at least
the number you type, such as `32768` or `32k`. Can use has a checkbox
for each capability the list reports.

Each column except Load and Unload has a sort button. The first click
sorts that column, the second reverses it, and the third returns to
loaded models first. Choosing a row whose model is also on another
machine serves the next request from that machine.

Choosing a listed model fills the context window from that model. On
an LM Studio account, Load puts a model in memory and Unload frees it.
An xAI request sends the model and the reasoning effort. A server
request sends the model.

The meter is a Usage button. It opens the estimate for the next
request: the system prompt, and inside it the instructions, the tool
list, the skills, and the open tabs, then You, Decaf, the tool
reminder, the tool definitions, the draft, and the free space. Four
characters are about one token. A line marked included is already
inside the system prompt.

Under the estimate, the panel shows the prompt and cached tokens from
the last model call in the latest reply. Completion and reasoning are
the tokens that reply wrote. When several replies have counts, the
panel also adds completion across them. Cached tokens sit inside the
prompt count, and reasoning tokens sit inside the completion count.
Tool results stay in the server count and drop out of the next
estimate.

For a signed-in xAI account, the panel also shows how much of that
plan is left. For a Gab AI account, it shows that account's credits.

A row under that bar lists the vault first, then this chat's extra roots,
from the left. Change Roots, at the right of that row, opens the roots
panel.

The chat header has Open as note, and that shows the file in the normal
editor. When that file is open as a note, and it is a Decaf chat, the
note header has Open as chat, and that switches the same pane back.

The more options menu on a chat lists the note actions, such as
bookmark, rename, move, and delete. Reading view, source mode, find in
note, and export to PDF stay on Open as note. Open in Decaf on the file
menu, and Decaf: Open current note as chat, open an existing chat note.

A filed chat also has Hide project and Show project. Those buttons open
and close the project in the right sidebar. Collapsing or expanding
that sidebar does the same, and the buttons follow whether that sidebar
is open on the Decaf project tab. The coffee cup tab stays there for
that chat, and clicking it opens the right bar on the project.

The coffee icon on the left ribbon opens the Decaf menu in the left
sidebar. Decaf: Open menu does the same. The bar has Config, Hotkeys,
New chat, and New project.

Recent chats, under that bar, folds. The heading shows how many chats
the vault has. Open it for the ones changed most recently, up to 40.
Choosing one opens that chat. Projects folds under that, and lists
every project newest first, up to 40. Choosing one opens the project
page.

New email sits under that list, and Recent emails folds under the
button. That list works the same way, up to 40. Each row shows who it
is to, and whether it is local, a draft, or sent. Choosing one opens
the note.

Decaf creates a new chat beside the active note, or at the vault root
when nothing is open.

## A turn

Each send tells the model about every open tab. A note includes its path,
heading, and frontmatter. The note that last had focus also includes the
selection, or the cursor line. Other files are listed by path. The chat
note stays as it is. An `AGENTS.md` from the last focused note's
folder up to the vault root is included, and so is the `AGENTS.md` at
each extra root. The card also names the chat note. Note bodies are left
out. The model reads a note when it needs one.

A turn can read one note, one heading, or one PDF. It can search the
vault, one folder, or one extra root. It can find notes by name, tag, or
property, follow links and backlinks, and list recent notes, open notes,
bookmarks, tasks, and headings. It can outline a canvas, read a Bases
file, and read a vault image. It can ask one question and wait, or offer
up to 12 choices.

A change to a vault note appears as a preview. The preview shows the old
text and the new text side by side. Removed text is red, and added text
is green. Several passages in that note can share one preview, and Accept
applies them together. A later passage can use text an earlier passage
just wrote, including when an earlier edit of that note already changed
it.

A turn can append text, insert text, or create a note, a daily note,
or a Bases file. Frontmatter, tags, tasks, headings, and bookmarks use
the same preview. Accept writes the change and leaves a closed note
closed. Accept and Open writes it and opens the note. Reject discards
the preview. Accept and Reject stay available while a reply is still
being written.

When more than one preview is waiting, the titles sit in a tab row above
the preview. You can open any tab and accept or reject that preview.
Accept all and Reject all stay on the card. The accept area is 40% of
the chat window.

The model leaves the chat note and a root note unchanged. It may change
a project note through the same preview. It can preview a new project,
make an existing note a project, and file a chat. Move and trash leave a
project note in place.

A turn can move, rename, or trash a file through the same preview. A
move updates links. Undo leaves the file at the new path, and undo
leaves a trashed file in the trash.

Decaf can search the web, fetch one public page, and save a public PDF
into the vault after Accept. A private address is refused. A domain
allow rule fetches with no prompt. A domain deny rule refuses the host.
Any other public host asks first.

A command runs in the vault or an extra root, as one program and its
arguments. A pipe, a chain, or a redirect is refused. A shell builtin
stays out. An allow rule runs the command. A deny rule refuses it. A
read-only command such as `git status` runs at once unless a deny rule
matches it. Anything else asks first. A hook runs before a tool call.
Exit 0 lets it through. Any other exit blocks it. Formatting a disk,
wiping free space, or deleting a drive root is refused.

When Excalidraw is enabled, a turn can list drawings, read one, create
one after Accept, add elements to a drawing that is already open, or
export a PNG or SVG after Accept. When Templater is enabled, a turn can
list templates, read one, create a note from a template after Accept,
append or insert a template after Accept, or run the commands already in
a note after Accept. Decaf leaves those plugins as they are.

## Roots

The vault is always the home workspace. A chat can also use extra roots:
folders outside the vault, such as a code checkout or another vault.
Each extra root is a note marked `decaf: root`. The chat stores
wikilinks to those notes under `decaf-roots`. A filed chat uses ancestor
roots first, then this project's roots. The note holds the name, the
type (`vault`, `code`, or `folder`), whether version control is Git,
whether writes are allowed, and this computer's folder.

Add folder on the Decaf menu creates a root note or links one that
already exists. Browse opens the system folder dialog. Change Roots on
the chat links a root to that chat. Configure sets the type, version
control, writes, and this computer's folder. Saving the note is enough.

Opening a root note opens the root page. Choosing a root on the Decaf
menu does the same. That page shows the note, with the same reading
view, Live Preview, and source mode as a normal note.

The right sidebar, under a coffee cup tab, has tabs for Git, Projects,
and Config when this computer's folder is a Git repository. When that
folder is not a repository, the tabs stay Projects and Config. The
chosen tab is remembered.

The Git tab is a client for that folder, with buttons, menus, and
checkboxes. The top shows Head for the current branch or detached HEAD,
Merge or Rebase for the upstream, Push when a push remote is set, and
Tag when the repository has tags.

Under those lines, Status opens first. It holds Fetch, Pull, Push, and
Force with lease, then the commit form, work in progress, conflicts,
untracked files, unstaged changes, staged changes, stashes, unpushed
commits, and unpulled commits. The commit form has the message, Commit,
Reword, Extend, Fixup, Squash, and Amend. Switching Status, Files, Log, Branches,
Tags, Remotes, or The Rest shows that pane and leaves the headers and those
tabs in place. A pane already drawn stays in the background. Refresh
reloads the Git tab.
Stage, Unstage, Discard, Ignore, a hunk action, and a stash update
Status and leave the headers and the other Git panes in place. A log
control updates the Log pane. A Git write that can change the branch or
the history reloads the panes already drawn. A clean tree says so.

Untracked files, Unstaged changes, and Staged changes are H1s. A fold
button beside each one opens or closes that section. Untracked files
lists every file. Each directory is a fold with a checkbox. That
checkbox is partial when only some files under the directory are
checked, and a click then checks the rest. Stage, Discard, and Ignore
on a directory use every file under it. Each untracked file is an H2
named by its file name. Each file in Unstaged changes and Staged
changes is an H2. A fold button beside that file opens or closes its
patch. Each other changed file is a foldout for its patch. Each hunk in
that patch is an H3. Stage hunk, Unstage hunk, and Discard hunk sit on
that hunk when the section allows them. Opening or closing a file
updates that foldout. Checking a file, or Select all, updates that
section and leaves the rest of the pane in place. While a section has
changes, its buttons stay up: Select all or Deselect all, then Stage or
Unstage, Discard, Ignore, and Blame when that section allows them. With
no file checked, those buttons use every file in the section.

Files lists the repository tree. Log lists commits. Branches lists local
branches, then each remote as its own group. Tags lists each tag, its
date, and its subject. Remotes lists each remote with its fetch and push
URLs. The Rest holds the other actions.

Files shows the repository as a tree. A revision field starts on the
current work tree, and Tab completes a SHA, a branch, or a tag. Every
directory starts closed. A closed directory draws its files when it
opens. Directories and files use Material Icon Theme icons. A closed
directory shows a closed folder, and an open directory shows an open
folder. A named folder such as `src` uses that folder's icon when the
pack has one. A directory click opens or closes that directory. Each
file shows the icon for its name or extension. A file the pack does not
know shows the pack's file icon. A file click shows that file under the
tree. Each file shows its size on the right, in binary B, kB, MB, GB,
and TB. That pane starts at half the tree area, and the line between
them drags to resize it. A Files refresh keeps the current tree until
the new list is ready.
Contents, Blame, Diff, History, Previous, and Next sit on the file view.
Contents and Blame show line numbers and color the source with
Obsidian's Prism highlighter. Blame also shows each line with its
commit, author, and date. The author column is wide enough for the
longest name in that blame. The commit hash opens that commit on the
Log tab. Diff asks for the other revision, and Tab completes it the
same way. History lists the commits that touched that file.
On the work tree, Stage, Unstage, Discard, Rename, and Delete sit there
too. Each unstaged, staged, untracked, ignored, or conflicted file shows
that word as a small colored badge. Ignored files start hidden, and a
toggle shows them.

The log lists commits with the graph and refs. HEAD is marked with a dot
in place of the graph asterisk. The commit hash opens that commit. The
hash, the branches, and the tags use a monospace font, and the commit
message stays in the usual font. Each commit keeps the author and the
author date in two columns on the right. The date is the local time to
the minute, such as 2026-12-30 16:21. A long author name ends with an
ellipsis. The selected commit shows the full name. Author and Date in
Display hide those columns. Both start on.

The list scrolls, and the selected commit stays in a pane under that
list. Each file is an H2. A fold button beside it opens or closes its
patch. Each hunk in that patch is an H3. Opening or closing a file
updates that foldout. Unfold all or Fold all opens or closes every file
in that commit. The patch colors added lines green and removed lines
red. That pane starts at half the list area, and the line between them
drags to resize it.

The log can show the current branch, HEAD, related branches, other
revisions, local branches, all branches, all references, reflog objects,
matching branches or tags, a merge, a reflog, WIP refs, a shortlog, or
cherry commits. Filters cover the author, dates, message, changed text,
a file, and the usual history and order choices. Find highlights commits
that contain text, touch a path, or add or remove a string. Go to jumps
to a commit or ref already in the list.

Branches shows each branch with its tip subject and how far it is from
the current branch, such as 3 ahead, 1 behind. A matching branch says
same commit. Each group is an H1, and a fold button beside it opens or
closes that group. The groups start open. The list leaves origin/HEAD
out.

A click on the branch name selects that branch and shows its commits
under the list. Switch stays on its own button. The current branch
starts selected. If HEAD is detached, no branch is selected until a
branch is clicked. Those commits use the same rows as the Log tab, and
the list shows 256 commits. The hash opens that commit. The branch list
scrolls, and that commit's files and patch stay in a pane under the
commit list. That pane starts at half the list area, and the line
between them drags to resize it.

Create starts at HEAD. When a commit is open under the selected branch,
Create starts at that commit. Create leaves the current branch checked
out. After create, the new branch is selected and its commits are shown.
A local branch has Switch, Rename, and Delete. The current branch has
Rename and Delete. A remote branch has Switch. Switch on a remote branch
creates a local branch with the same name and checks it out, tracking
that remote branch. If that local branch already exists, Switch checks
out the local branch. Delete asks first. If Git refuses an unmerged
branch, that refusal is shown. After switch, create, delete, or rename,
every Git pane already drawn is reloaded.

Tags shows each tag in three columns: the tag, the date, and the subject.
The date is the local time to the minute. An annotated tag uses the tag
message. A lightweight tag uses the commit subject. Create tag, Checkout,
Push, and Delete sit in one row at the top. Name and Version sit over the
tag column, and Date sits over the date column. A click on the tag name
selects that tag. The newest tag starts selected. With no tags, none is
selected. Name, Version, and Date sort the list, and a second click on
the chosen sort reverses it. Date starts selected, newest first. The sort
and the direction are remembered. Create tag asks for the name, the
commit, and an optional message. The commit starts at HEAD. A message
makes an annotated tag. The tag stays unsigned. After create, the new tag
is selected. Checkout, Push, and Delete use the selected tag. Checkout
asks first, then leaves HEAD detached at that tag. Push asks first, then
sends that tag to the usual push remote, the same one Status uses. If
none is set, it asks which remote. Delete asks first, and the deletion
stays local. After delete, the newest remaining tag is selected. With
none left, none is selected. Log can still create a tag on the open
commit. After create, checkout, push, or delete, every Git pane already
drawn is reloaded.

Remotes shows each remote with its fetch URL and its push URL. A password
in a URL stays hidden. A click on the remote name selects that remote.
Its actions sit under the list. origin starts selected when it exists,
otherwise the first remote. With no remotes, none is selected. Add remote
asks for the name and the URL, adds the remote, then fetches it. After
add, the new remote is selected. The selected remote has Fetch, Rename,
Remove, Prune, Change fetch URL, and Change push URL. Status still fetches
the usual remote. Rename asks for the new name, and tracking branches
move with the remote. Remove asks first. That remote's tracking branches
go with it, and local branches stay. Prune asks first, then removes stale
remote-tracking branches for that remote. A URL change asks for the new
URL, and fetch and push change separately. After add, fetch, rename,
remove, prune, or a URL change, every Git pane already drawn is reloaded.

Projects lists the projects that link this root. Each name opens that
project page, and Remove drops the root from that project. A search
suggests another project as you type.

Config has the name, the type, version control, writes, and each
computer's folder. The folder for this computer is marked as this
computer. When this computer has no folder, that is shown in red, and
Add for this computer opens the folder dialog. Browse changes a folder
that is already set.

Hide Decaf Root collapses that sidebar and leaves the coffee cup. Show
Decaf Root brings it back. Collapsing or expanding the right sidebar
does the same, and those buttons follow whether that sidebar is open on
the Decaf root tab. That choice is remembered.

Open as note shows the file in the normal editor. When that file is a
root, the note header has Open as root and Config. The root page header
has the same Config button. That form writes the name, the type, version
control, writes, and each computer's folder. It marks this computer the
same way, and Add for this computer opens the folder dialog when this
computer has no folder.

A turn can read and search an extra root. Saving a text file in a folder
root or an extra vault waits for Accept. Saving a source file in a code
root also waits for Accept. Accept writes the file and leaves the
repository uncommitted. Undo leaves the file in place. Writes set to
refuse stop the save before a preview exists.

When a root is a Git checkout, a turn can read status, diffs, and
history. A change to the repository waits for Accept. A code root can
report its build commands, run the check, format one file after Accept,
and run the tests. Tests follow the chat's approval setting. The Vault
tab in Decaf settings has Machine name and Version control for the
vault, None or Git.

## Accounts

Open Settings, Community plugins, Decaf. Settings has tabs: Accounts,
Mail, Chat, Vault, and Permissions. Accounts opens first. The Accounts
tab lists the accounts. Each account starts folded, and the folded row
shows whether it is signed in, which model it uses, and whether it is
the default.

Open it to edit that connection. The open form groups Account, Sign-in,
Model, and Connection. Default for new chats is one choice at the top of
the tab. Add a named account for an xAI connection, such as work and
personal, for LM Studio, or for an OpenAI-compatible server.

An xAI account can sign in with Grok or hold a console API key. Sign-in
opens a browser and shows a code to confirm. Each account signs in
separately. A signed-in account sends its access token, which Decaf
refreshes shortly before it expires. The API key is used when that
account has no sign-in. Tokens and keys stay in the vault's plugin data,
`data.json`. The usual base URL is `https://api.x.ai/v1` and the usual
model is `grok-4.7`.

Check usage, on a signed-in xAI account, shows the plan, how much of
the included allowance is used and left, and when it resets. Check
usage shows prepaid credit and on-demand spend when xAI includes them.
The chat Usage panel shows the same account figures. Check usage needs
a signed-in xAI account.

An LM Studio account talks to LM Studio. The default base URL is
`http://localhost:1234/v1`. Leave the API key blank unless Require
Authentication is on. Start the server, then Load models.

The list comes from LM Studio's own model list, so it shows the
downloaded chat models, whether each one is loaded, the context window,
the size, and whether it can use tools or images. When that LM Studio
is on this computer, the table also names the machine LM Link reports,
such as this computer or a linked laptop. The same model on two
machines is two rows.

State is a choice, Context is a minimum window, and Can use is a
checkbox for each capability the list reports. The other columns filter
as you type. Each column except Load and Unload has a sort button. The
first click sorts that column, the second reverses it, and the third
returns to loaded models first. Choosing or loading a row whose model
is also on another machine serves it from that machine.

Embeddings stay out of that list. Load puts a model in memory, using
the context window on the account when one is set. Unload frees a
loaded model. You can also type a model id. Choosing a listed model
fills the context window when LM Studio reports one. A context window,
such as `32768` or `32k`, can still be typed and feeds the meter.

Chat uses chat completions, so the vault tools keep working. Native
LM Studio chat stays unused. An older OpenAI-compatible account on
port 1234 becomes an LM Studio account, and keeps its name, model,
and context window.

An OpenAI-compatible account talks to a server you name, such as Gab AI
at `https://gab.ai/v1`. The base URL can be this machine, another
machine, or a rented VM. Leave the API key blank unless that server
requires a token. Start the server, then Load models. The list is
searchable.

When the server reports them, the table shows whether a model is
loaded, its context window, its size, and whether it can use tools or
images. Each column has a sort button. The first click sorts that
column, the second reverses it, and the third returns to loaded models
first. You can also type a model id. Choosing a listed model fills the
context window when the server reports one. A context window, such as
`32768` or `32k`, can still be typed and feeds the meter.

When the base URL is Gab AI, Check usage shows that account's monthly
credits, purchased credits, total available, and the reset time. The
chat Usage panel shows the same figures. That check uses the account's
API key.

Default for new chats, at the top of the Accounts tab, chooses the
account for a new chat. The note stores the account id from when the
account was created. Renaming the account leaves that id as it is. The
client calls `POST {base URL}/chat/completions`.

## Skills

Decaf ships find-notes, link-note, summarize, revise, draft, and tasks.
They update when the plugin updates. The Decaf menu lists each one. A
skill that ships with Decaf shows the plugin version. A skill of your own
shows its note path. A chat lists each skill's name and when to use it.
The skill text is loaded when the reply needs it.

A skill of your own is one Markdown note. New skill, on that menu and in
the command palette, creates it in the folder of the open file, or at the
vault root, and opens it in the normal editor. Configure sets the name,
the description, when to use it, and whether Decaf uses it only when you
name it. Use your own copies a skill that ships with Decaf into a note.

```yaml
---
decaf: skill
decaf-skill-name: brief
decaf-skill-description: Write a brief from the open note.
decaf-skill-when-to-use: The user asks for a brief.
decaf-skill-disable-model-invocation: false
---
```

The body is the whole skill. A note with the same name replaces the
bundled skill. The bundled copy remains in the plugin.

## Mail and calendars

Decaf can read a mailbox and a calendar you sign in to. These sign-ins are
separate from the model accounts. The Mail tab in Decaf settings holds
them. Each sign-in starts folded, and the folded row shows whether it is
signed in, whether mail and calendar are on, and whether it is the
default mailbox. Open it to edit that sign-in. The open form groups
Account, Sign-in, and Calendars. Default mailbox is one choice at the
top of the tab. Add one for each address. Google is the first provider.

Sign-in uses Decaf's Desktop client. Sign-in shows the link so it can
be copied, and the link opens in the default browser. Decaf listens on
this computer and stores the tokens in the vault's plugin data. A
consent screen left in Testing makes the refresh token expire after 7
days. Sign in again uses that same link, and the current sign-in stays
until the new one finishes. Sign in again after the token expires, and
after you change mail or calendar for that account.

A signed-in mailbox can be searched and read. Sending a message or saving
a draft waits for Accept. Undo leaves a sent message in place, and undo
leaves the draft in place.

Each Google account lists its calendars after sign-in. The primary
calendar starts on. Turn on the others you want Decaf to use, and pick
a default. Reads list events, one event, a repeating event's
occurrences, and busy times.

Creating, changing, cancelling, or moving an event waits for Accept,
and so do a new calendar, a rename, a color, a delete or unsubscribe,
and sharing. The preview says whether guests are emailed. Undo leaves
that mail as it was sent. These waits stay even when the chat is
Always.

Decaf uses Google mail and calendar data for the task you ask for in a
chat.
Decaf sends a tool result to the model provider for that chat, xAI, LM
Studio, or the OpenAI-compatible server you named, so the assistant can
write the reply.

Decaf uses that data for the chat. Sales and advertising stay out of
it. Decaf saves the reply in the chat note. Remove the sign-in in
Decaf settings to delete the tokens for that address. You can also
revoke Decaf in your Google Account. The privacy policy is
[cgore.com/obsidian/decaf/privacy.html](https://cgore.com/obsidian/decaf/privacy.html).

## Email notes

An email is a Markdown note. New email on the Decaf menu, and Decaf:
New email, create it. The note is marked `decaf: email`. The body is
the message, in Markdown. The account, recipients, subject, and files
are properties on the note. Editing the note leaves the mailbox as it
is.

Decaf: Save email draft saves it in the mailbox. Decaf: Send email sends
it. Both wait for Accept. The card shows Bcc, the signature from that
mailbox, and each file. Undo leaves a sent message in place, and undo
leaves the draft in place. Those actions, and the attachment buttons,
sit in the upper right of the note. A sent note shows Reply, Reply all,
and Forward there.

Bold, italic, lists, links, quotes, and code become real email
formatting. Decaf includes a png, jpeg, gif, or webp embedded from the
vault in the message. A link to a web picture stays a link. Other
embedded files, and files you add with Decaf: Add email attachment from
vault or from a file, become attachments. A file on this computer can
sit outside the vault. Its path is stored for this computer, and the
name the recipient sees is the one you confirm.

A sent note can start a reply, a reply all, or a forward. Those are new
notes. Reply to message, Reply all to message, and Forward message do the
same for a Gmail message that has no note here. The From name and the
signature are set on the mailbox on the Mail tab.

## Build

```powershell
npm install
npm run build
```

`npm test` runs the tests. `npm run dev` rebuilds `main.js` when the
source changes.

Obsidian loads `manifest.json`, `main.js`, and `styles.css`. For this
vault, the plugin folder can be a junction to this repo. See `AGENTS.md`.

## Release

`versions.json` maps plugin version `1.6.0` to Obsidian `1.8.7`. Pushing
a tag such as `1.6.0` runs the release action. It builds the plugin and
opens a draft GitHub release with `manifest.json`, `main.js`, and
`styles.css`. Publish that draft when the files look right. Listing Decaf
in the community plugin directory is a separate submission.

## License

3-clause BSD. See [LICENSE](LICENSE). Copyright (c) 2026 Christopher Mark
Gore, Soli Deo Gloria.
