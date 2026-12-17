# Decaf

![Decafino Writerino](Decafino-Writerino.jpeg)

Decaf is an AI assistant that lives in your vault. Each chat is an ordinary
Markdown note, so your conversations stay in plain text beside everything
else. It talks to xAI (Grok) or any OpenAI-compatible server, such as LM
Studio, and runs no service of its own.

Decaf can read and search your notes, follow links and backlinks, and work
with tags, tasks, daily notes, canvases, Bases, PDFs, and images. It can also
search the web and run commands in your vault or a code checkout. If you have
Excalidraw or Templater enabled, it can use them too. Every change to a note
shows a preview first and waits for you to click Accept.

Each message you send includes your open tabs and any AGENTS.md files as
context. Permission prompts, allow and deny rules, and hooks govern commands,
new sites, and paths outside the vault. Skills are just notes you can write
or override. The chat header shows the model, reasoning effort, and how full
the context window is.

Desktop only. The project page is
[cgore.com/obsidian/decaf](https://cgore.com/obsidian/decaf/).

## Videos

- [Obsidian Decaf - AI in your notes](https://youtu.be/R7yxcg7ZcE4)

## Start here

1. Download `manifest.json`, `main.js`, and `styles.css` from the
   [latest release](https://github.com/cgore/decaf/releases).
2. Put those three files in `<vault>/.obsidian/plugins/decaf/`.
3. Reload Obsidian. Turn on Decaf under Settings, Community plugins.
   Restricted mode has to be off.
4. Open Settings, Decaf. Add an xAI account, or an OpenAI-compatible server.
5. Click the coffee icon to open the Decaf menu, then New chat. Decaf: New chat
   in the command palette does the same.

Enter starts a new line. Ctrl+Enter sends, and Command+Enter sends on macOS.
The Send button does the same.

To build it yourself, see Build below.

## What leaves this machine

A turn is sent to that account's server. An xAI account uses
`https://api.x.ai/v1`. An OpenAI-compatible account uses the base URL you
typed. The open-tab card goes with the turn. Tool results go back to that
same server. Decaf does not run a service of its own.

Sign-in and API keys stay in the vault's plugin data, `data.json`.

Web search asks DuckDuckGo. Fetching a page, or saving a PDF, reads the
public address the chat asked for. A private address is refused.

Generate image calls xAI before you accept the preview. That spends the
account. Accept only saves the file into the vault.

## Approval

A new chat starts on Ask unless Default approval in Decaf settings says
Smart or Always. Ask waits before a command, a new public site, or a path
outside the vault and this chat's extra roots. Smart leans toward allow and
asks when the call is a real concern. Always skips those three prompts. A
chat can still change it on its bar.

A deny rule, the denylist, and a hook still stop the call. A change to a
vault note still waits for Accept.

Undo does not cover a move, a file sent to the trash, or a save to a
note that was closed. Accept and Open writes an open note through the
editor, so that change can be undone.

## Mail and calendars

Decaf can read a mailbox and a calendar you sign in. These sign-ins are
separate from the model accounts. Add one for each address. Google is the
first provider.

Sign-in uses Decaf's Desktop client. The link can be copied, and it opens in
the default browser. Decaf listens on this computer and stores the tokens in
the vault's plugin data. A consent screen left in Testing makes the refresh
token expire after 7 days. Sign in again uses that same link, and
the current sign-in stays until the new one finishes. Sign in again after the
token expires, and after you change mail or calendar for that account.

A signed-in mailbox can be searched and read. Sending a message or saving a
draft waits for Accept. Undo does not unsend, and undo does not delete the
draft.

Each Google account lists its calendars after sign-in. The primary calendar
starts on. Turn on the others you want Decaf to use, and pick a default.
Reads list events, one event, a repeating event's occurrences, and busy
times. Creating, changing, cancelling, or moving an event waits for Accept,
and so do a new calendar, a rename, a color, a delete or unsubscribe, and
sharing. The preview says whether guests are emailed. Undo does not take
that mail back. These waits stay even when the chat is Always.

## Email notes

An email can be a note. New email on the Decaf menu, and Decaf: New email, create it. The Recent emails fold lists the ones changed most recently. Each row shows who it is to, and whether it is local, a draft, or sent. The note is marked
`decaf: email`. The body is the message, in Markdown. The account, recipients,
subject, and files are properties on the note. Editing the note does not send
it.

Decaf: Save email draft saves it in the mailbox. Decaf: Send email sends it.
Both wait for Accept. The card shows Bcc, the signature from that mailbox,
and each file. Undo does not unsend, and undo does not delete the draft.
Those actions, and the attachment buttons, sit in the upper right of the
note. A sent note shows Reply, Reply all, and Forward there.

Bold, italic, lists, links, quotes, and code become real email formatting.
A png, jpeg, gif, or webp embedded from the vault is included in the message. A link to a
web picture stays a link. Other embedded files, and files you add with
Decaf: Add email attachment from vault or from a file, go along as
attachments. A file on this computer can sit outside the vault. Its path is
stored for this computer, and the name the recipient sees is the one you
confirm.

A sent note can start a reply, a reply all, or a forward. Those are new
notes. Reply to message, Reply all to message, and Forward message do the
same for a Gmail message that has no note here. The From name and the
signature are set on the mailbox under Mail and calendars.

Google mail and calendar data is used only for the task you ask for in a
chat. A tool result is sent to the model provider for that chat, xAI or the
OpenAI-compatible server you named, so the assistant can write the reply.
Decaf does not sell that data and does not use it for advertising. The
reply is saved in the chat note. Remove the sign-in in Decaf settings to
delete the tokens for that address. You can also revoke Decaf in your
Google Account. The privacy policy is
[cgore.com/obsidian/decaf/privacy.html](https://cgore.com/obsidian/decaf/privacy.html).

## Skills

Decaf ships find-notes, link-note, summarize, revise, draft, and tasks. They
update when the plugin updates. The Decaf menu lists each one. A skill that
ships with Decaf shows the plugin version. A skill of your own shows its note
path. A chat lists each skill's name and when to use it. The skill text
itself is loaded when the reply needs it.

A skill of your own is one Markdown note. New skill, on that menu and in the
command palette, creates it in the folder of the open file, or at the vault
root, and opens it in the normal editor. Configure sets the name, the
description, when to use it, and whether Decaf uses it only when you name it.
Use your own copies a skill that ships with Decaf into a note.

```yaml
---
decaf: skill
decaf-skill-name: brief
decaf-skill-description: Write a brief from the open note.
decaf-skill-when-to-use: The user asks for a brief.
decaf-skill-disable-model-invocation: false
---
```

The body is the whole skill. A note with the same name replaces the bundled
skill. The bundled copy remains in the plugin.

## A chat note

```yaml
---
decaf: chat
decaf-account: work
---
```

`decaf: chat` marks the note. `decaf-account` is the id of the connection the chat
uses. An optional `model` property overrides that account's model. The
transcript is the rest of the note:

```markdown
#### You

Hello

#### Decaf

Hi
```

Turns are `#### You` and `#### Decaf`, so a message can use `#`, `##`, and
`###` to group a long chat. Text before the first turn stays in the note as a
preamble. A fenced code block can contain those headings without starting a
new turn. A new turn records its time on the heading,
`<!-- 2026-11-29 15:04 -->`. The window shows the clock beside the role, and
the date when the turn is from another day. A Decaf turn records the run on
the following lines, one comment each: `<!-- decaf-account: work -->`,
`<!-- decaf-model: grok-4.7 -->`, `<!-- decaf-context: 256000 -->`, and
`<!-- decaf-effort: xhigh -->`. Context and effort are left out when that run
has none. A reply can also store `<!-- decaf-prompt: 1200 -->`,
`<!-- decaf-cached: 400 -->`, `<!-- decaf-completion: 80 -->`,
`<!-- decaf-reasoning-tokens: 20 -->`, and `<!-- decaf-calls: 4 -->`. Cached
and reasoning tokens are left out when the server did not send them. The
prompt is the last model call in that reply. The call count records how many
model calls that reply made. A prompt saved without a call count adds every
model call in that reply. The window shows the account name,
model, context, and effort beside the clock, and it shows the stored id when
that account is gone. Reading view hides these comments.

The message box is Obsidian's editor. Wikilink and tag suggestions, and the
formatting shortcuts, work there. Enter starts a new line, and Ctrl+Enter sends
(Command+Enter on macOS). Drag the line above the box to resize it. The height
is remembered. Paste a note, a table, or a fenced block as-is.
Pasted or dropped images and files are saved with the vault's attachment
settings and inserted as a link or an embed. Each turn, and the preamble,
is shown with Obsidian's Markdown preview. A note link in that preview opens the note.

The bar to the right of the account shows the model, its context window, and
its reasoning effort, such as Grok 4.7, 256k, and Extra High. To the right of
Change Model, the bar shows how full that window is, such as 400 B / 250 kB.
Amounts under one kilobyte stay in B. Larger amounts step through kB, MB, GB,
and TB, each 1024 of the one before. For xAI, Change Model walks through
model, then tokens, then detail. Settings uses the same steps for that
account's default. For an OpenAI-compatible server, Change Model lists the
models that server reports, and you can type an id. A chat can store its own
`model`, `context`, and `effort`. An xAI request sends the model and the
reasoning effort. A server request sends the model.

That count is a Usage button. It opens the estimate for the next request:
the system prompt, and inside it the instructions, the tool list, the skills,
and the open tabs, then You, Decaf, the tool reminder, the tool definitions,
the draft, and the free space. Four characters are about one token. A line
marked included is already inside the system prompt. Under that, the panel
shows the prompt and cached tokens from the last model call in the latest
reply. Completion and reasoning are the tokens that reply wrote. A prompt
saved without a call count adds every model call in that reply. Tool results
stay in the server count and drop out of the next estimate.

The coffee icon on the left ribbon opens the Decaf menu in the left sidebar.
Decaf: Open menu does the same. The bar has Config, Hotkeys, and New chat.
Recent chats, under that bar, folds. The heading shows how many chats the
vault already has. Open it for the ones changed most recently, up to 40, and
choosing one opens that chat. New email sits under that list, and Recent
emails folds under the button. That list works the same way, up to 40.
Each row shows who it is to, and whether it is local, a draft, or sent.
Choosing one opens the note.

Create one from New chat on that menu, or from the command palette: Decaf: New chat.
The new note is created beside the active note, or at the vault root when
nothing is open. Open an existing chat note with Open in Decaf on the file
menu, or Decaf: Open current note as chat. The chat header has Open as
note. When that file is open as a note, and it is a Decaf chat, the note
header has Open as chat, and that switches this pane back.

The bar is flush right: the account name, the sign-in email, Change
Account, then the model, Change Model, and the meter. A gear at the far right
opens Decaf settings, and the keyboard icon beside it opens Decaf hotkeys.
Change Account opens the account list. Switching writes
`decaf-account` on the note. A row under that bar lists the vault first, then this chat's extra
roots, from the left. Change Roots, at the right of that row, opens the roots
panel.

Roots adds a folder outside the vault, such as a code checkout. The note
stores that folder under this computer's name. The vault itself is always
included. Each send tells the model about every open tab. A note includes its path,
heading, and frontmatter. The note that last had focus also includes the
selection, or the cursor line. Other files are listed by path. That card is
not written into the chat. An `AGENTS.md` from the last focused note's folder
up to the vault root is included, and so is the `AGENTS.md` at each extra root.
The card also names the chat note. Note bodies are not attached. The model
can read one note, a PDF, or one vault image, generate an image on an xAI account and save it after Accept, ask one question and wait for the answer, or offer up to 12 choices, read one heading with or without its child sections, search one root or one vault folder, find every matching line in vault notes, find a note by name or alias, list frontmatter properties, find notes by one property, read or create today's daily note, follow links and backlinks, list unresolved links, list notes that link to a heading, list recent notes, list the notes open in editor tabs, list bookmarks, outline a canvas, read a base, create a base after Accept, change one passage in a base after Accept, list the tasks in one note, list the headings in one note, read the metadata of one note, mark one task after Accept, list the links out of one folder, list notes that nothing links to, list the notes and folders below a path, list the files and folders directly in one folder, rename a heading after Accept, move a heading into a new note after Accept, show a file in the file explorer, list enabled plugins, list installed plugins, read one plugin, install or uninstall a community plugin after Accept, enable, disable, or reload a plugin after Accept, turn restricted mode on or off after Accept, which reloads Obsidian, and, while Excalidraw is enabled, list its drawings, read one, create one after Accept, add elements to one that is already open, or export a PNG or SVG after Accept, and, while Templater is enabled, list its templates, read one template, create a note from a template after Accept, append a template to a note after Accept, insert a template at the cursor of an open note, or run the commands already in a note after Accept, list the
vault's tags, find notes that use a tag, read the tags on one note, add or remove tags on one note after
Accept, rename a tag across the vault after Accept, search the
web, fetch one public page, and save a public PDF into the vault after Accept. A private address is refused. A domain allow rule fetches without asking, a domain deny rule refuses the host, and any other public host asks first. A command runs in the vault or an extra root. An allow rule runs it, a deny rule refuses it, and a read-only command such as git status runs without asking unless a deny rule matches it. A command runs as one program and its arguments, with no shell. A pipe, a chain, or a redirect is refused. A shell builtin does not run. The environment keeps the path and a few system variables. A program can still open a file by its path. Anything else asks first. Decaf settings chooses Ask, Smart, or Always for a new chat. Ask is the usual choice. A chat can still change it on its bar. Smart leans toward running the call and asks for a real concern. Always skips the prompt. A deny rule, the denylist, and a hook still stop the call. A note change still waits for Accept. A hook runs before a tool call. Exit 0 lets it through, and any other exit blocks it. The hook command uses the shell. Formatting a disk, wiping free space, or deleting a drive root is refused, and an allow rule does not override that. A path deny rule blocks that path. A path outside the vault and the extra roots follows that chat's Ask, Smart, or Always choice. A change
to a vault note appears as a preview. Several passages in that note
can share one preview, and Accept applies them together. Text can be appended at the end of a note, or under a heading, through the same preview. Text can be inserted before one line the same way. A file can be moved or renamed through the same preview. Accept updates links, and undo does not move the file back. A file can be moved to the trash through the same preview. Accept follows the Deleted files setting. Undo does not bring it back. Frontmatter can be set or cleared that way too. A list can gain or lose items, several properties can share one preview, and a number, a checkbox, or a date can be written as that kind of value. One property name can be renamed across the vault after Accept. A Bases file keeps the old name. One whole property value can be replaced across the vault after Accept. A list changes only the matching item, and a Bases file keeps the old value. Accept leaves a closed note closed, and undo does not cover that save. Accept and Open opens the note and writes it through the editor. An open note is changed through the editor either way. Accept and Reject stay available while a reply is still being written. Previews stay on screen in the order they were proposed. Accept or Reject applies to the first one, and the rest wait. When more than one preview is waiting, Accept all and Reject all are on the first card. Accept all accepts every preview in that order and leaves a closed file closed. A failure stops there. Reject all drops every preview. Accept keeps your place in the chat history. A new note is also a preview. Accept creates the
file and leaves it closed. Accept and Open opens it to the left, to the right, or in a new tab. A new base and today's daily note use the same buttons. A file that
already exists can be opened in a tab, and the chat keeps focus. The chat
note itself is left unchanged. A reply appears as Markdown while it
arrives. A finished block stays on screen, and the open tail is drawn again. A timer runs while Decaf is writing, and Stop ends that reply without waiting for a tool that has already started.
Reasoning stays with the turn under Thinking, and Thinking is Markdown. Words written before a tool
call stay in the reply. Tool calls from one reply run together, and the status names each one still running. The chat note is written once, when that reply is
finished. A reply that sends nothing for two minutes ends on its own. A failed reply keeps the text already shown, and the error stays on screen. A folder
outside the vault can be read and searched. Saving a file there is not part
of this yet.

The window can also open the same note as a normal Markdown editor. Rename
the note, move it, and link it like any other note.

## Accounts

Settings, Community plugins, Decaf. Accounts is the heading. Each account
starts folded. Open it to edit that connection. Add a named account for an
xAI connection, such as work and personal, or for an OpenAI-compatible server.

An xAI account can sign in with Grok or hold a console API key. Sign-in opens
a browser and shows a code to confirm. Each account signs in separately. A
signed-in account sends its access token, which Decaf refreshes shortly
before it expires. The API key is used when that account is not signed in.
Tokens and keys stay in the vault's plugin data, `data.json`, which is
gitignored. The usual base URL is `https://api.x.ai/v1` and the usual model
is `grok-4.7`.

An OpenAI-compatible account talks to a server you name. The default is LM
Studio at `http://localhost:1234/v1`. The base URL can be this machine,
another machine, or a rented VM. Leave the API key blank unless that server
requires a token. LM Studio does not, unless Require Authentication is on.
Start the server, then Load models. LM Studio lists the models it has loaded.
You can also type a model id. A context window, such as `32768` or `32k`, is
optional and only feeds the meter.

One account is the default for new chats. The note stores the account id from
when the account was created. Renaming the account does not change that id.
The client calls `POST {base URL}/chat/completions`.

## Build

```powershell
npm install
npm run build
```

`npm test` checks the chat note format, accounts, sign-in parsing, and note reads. `npm run dev` rebuilds `main.js` when
the source changes.

Obsidian loads `manifest.json`, `main.js`, and `styles.css`. For this vault,
the plugin folder can be a junction to this repo. See `AGENTS.md`.

## Release

`versions.json` maps plugin version `1.5.1` to Obsidian `1.8.7`. Pushing a
tag such as `1.5.1` runs the release action. It builds the plugin and opens
a draft GitHub release with `manifest.json`, `main.js`, and `styles.css`.
Publish that draft when the files look right. Listing Decaf in the community
plugin directory is a separate submission.

## License

3-clause BSD. See [LICENSE](LICENSE). Copyright (c) 2026 Christopher Mark Gore,
Soli Deo Gloria.
