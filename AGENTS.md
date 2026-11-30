# Decaf

Decaf is a desktop Obsidian plugin. It is an assistant that sits beside the note the user has open and helps with that vault. It lives inside Obsidian and talks to the model itself. It does not wrap Claude Code, Codex, or Grok.

Harmless, at `D:\Programming\Emacs\harmless`, is the Emacs coding harness. Leave it alone. Decaf is a new project with the same kind of goal: a native assistant for the host the user is already working in. The host here is Obsidian, and the work is the vault.

## Name

The name is Decaf. It is the same drink, without the part that makes people jumpy.

The plugin id and the plugin folder name are `decaf`. Keep them.

Do not reuse an existing Obsidian community-plugin id or display name. Avoid the name of another AI tool or project. These were already checked and rejected: Paperclip, Axolotl, Murmur, Pumice, Gloss, Glossa, Prompter, Newt, Housecat, Stet, and Hob. No community plugin is named Decaf. DecafClaw is a small personal agent experiment, and DecafDev publishes other Obsidian plugins. Neither is named Decaf.

## What the first version does

A chat is a Markdown note. The name starts with `Decaf Chat`. It can live in any folder, and several can be open at once. Frontmatter marks the note as a chat and can hold a few details:

```yaml
---
decaf: chat
---
```

An optional `model` property overrides the model for that note. `decaf-account` stores which named connection the note uses. The transcript is the body of the note. `#### You` and `#### Decaf` are the turns, so a message can use `#`, `##`, and `###` as groupings. A new turn records its local time in an HTML comment on the heading, such as `#### You <!-- 2026-11-29 15:04 -->`. The chat window shows that time beside the role. A turn without the comment has no time. The composer is Obsidian's editor, so wikilink and tag suggestions and the formatting shortcuts work there. Enter inserts a line, and Ctrl+Enter or Command+Enter sends. The line above the composer drags up or down to resize it, and that height is remembered. Pasted images and files are saved as attachments. Turns and the preamble render with Obsidian's Markdown preview, and a note link there opens the note.

The chat bar shows the model to the right of the account: the name, the context window, and the reasoning effort, such as Grok 4.7, 256k, and Extra High. Farther right, past Change Model, it shows how full that window is, such as 400 B / 250 kB, using binary B, kB, MB, GB, and TB. For an xAI account, Change Model asks in that order: model, then tokens, then detail. The same control sets the account's default in plugin settings. For an OpenAI-compatible account, Change Model asks that server which models it has loaded, and a typed id is accepted. A chat that has chosen its own stores `model`, `context`, and `effort` in its frontmatter. An xAI request sends the model id and `reasoning_effort` when the catalog lists that effort. A server request sends the model id. The context window is remembered with the choice and feeds the meter. The chat bar is flush right: the account name, the sign-in email, Change Account, then the model, Change Model, and the meter. Change Account opens the account list the same way Change Model opens its list. A gear at the far right opens Decaf settings, and the keyboard icon beside it opens that plugin's hotkeys. A row under that bar lists the vault first, then this chat's extra roots, from the left. Change Roots, at the right of that row, opens the roots panel. Roots adds or removes an extra folder for that chat. The vault is always the home workspace. Each send adds a system card for every open tab. A note includes its path, the heading at its cursor, and its frontmatter. The note that last had focus also includes the selection, or the cursor line, and comes first. A Decaf chat tab is left out. The card is not written into the note. A vault `AGENTS.md` on the way from the last focused note to the vault root is included, nearer file winning, and each extra root contributes the `AGENTS.md` at its root. The chat window reads and writes that note.

Accounts are named connections. Several can point at the same provider, each with its own base URL, model, and credentials. xAI is one. The usual base URL is `https://api.x.ai/v1` and the usual model is `grok-4.7`. An account can sign in with Grok, hold a console API key, or both. Sign-in uses the device-code flow: Decaf shows a code, opens the browser, and stores that account's access token and refresh token in the vault's plugin data. Each named account signs in separately. A signed-in account sends its access token, and Decaf refreshes it shortly before it expires. The API key is used when that account has no sign-in.

An OpenAI-compatible account talks to a server you name. The default is LM Studio at `http://localhost:1234/v1`. The base URL can be this machine, another machine, or a rented VM, any `http://` or `https://` host. The API key is optional. Load models calls `GET {base URL}/models`. LM Studio lists the models it has loaded. A context window on that account is optional and only for the meter. The client speaks chat completions: `POST {base URL}/chat/completions`. OpenAI and Claude as their own providers are not implemented yet.

A turn can read and search. `read_note` reads one vault note, or a text file in one extra root, and stops at 100000 characters. A longer note can be read by heading, and a long open note uses the heading from its tab. `search` looks through one root: Markdown notes in the vault, skipping `.obsidian`, or the named extra root. Pass `folder` to search that vault folder and the notes under it, up to 20 excerpts. `find_notes` returns paths whose file name or frontmatter alias matches, up to 40, and leaves the bodies out. `list_properties` lists frontmatter property names and how many notes use each one. A prefix keeps names that start with it. Pass `property` to list that property's values instead. Decaf chats are left out. The result stops at 200 names or 40 values. `daily_note` returns today's path from the core Daily notes plugin, using that plugin's folder and date format, and leaves the note uncreated. When Daily notes is off, it says so. `create_daily_note` previews creating that note when it is missing. Accept creates the file and opens it in a tab. Undo does not remove the new note. A configured template is copied as written. A Git checkout is searched with `git grep`, so ignored files stay out. `links` and `backlinks` come from Obsidian's link index. `unresolved_links` lists wikilinks and embeds that point at no file, up to 40, each line the source path and the missing name. `heading_links` lists notes that link to one heading, up to 40, each line the source path and the heading text. `recent_notes` lists paths the workspace opened, paths changed recently, and paths created recently, up to 20 in each list, and leaves the bodies out. `read_canvas` reads one canvas as its nodes and edges. A node contributes its text or its file path. The outline stops at 40 nodes. The file stays unchanged. `read_base` reads one Bases file as its filters, formulas, properties, and views. Each section stops at 40 lines. The file stays unchanged. `folder_links` lists unique destination paths linked from the notes directly in one vault folder. Pass `nested` to include the folders under it. The list stops at 40 paths and leaves the bodies out. `orphan_notes` lists markdown notes that nothing links to. A link from a note to itself does not count. Decaf chats are left out. The list stops at 40 paths and leaves the bodies out. `folder_tree` lists every folder and note below one vault folder. The list stops at 40 items and leaves the bodies out. `note_tasks` lists the tasks in one note from the metadata cache. Each row is open or done, the line number, and the task text. The list stops at 40 tasks. `set_task` previews marking one of those lines done or open. The preview shows the line. Accept applies it through the editor. `bookmarks` lists file and folder bookmarks from the core Bookmarks plugin when that plugin is already enabled. When Bookmarks is off, it says so. `set_bookmark` previews adding or removing one. Accept updates bookmarks. `propose_edit` shows a preview in the chat. Accept applies that one replacement through the editor, so Obsidian's undo still works, and it does not move the cursor. `append_note` previews text added at the end of a note, or under one heading. Accept applies that through the editor too. `set_property` previews one frontmatter property. The body and the other properties stay. A tag change stays on `set_tags`. Accept applies the property through the editor. Reject discards the preview. The model cannot edit the chat note. `create_note` shows a preview of a new vault note. Accept creates the file and opens it to the left, to the right, or in a new tab. Undo does not remove that new note. `open_tab` opens a file that already exists and leaves the chat focused. `list_tags` lists vault tags and how many notes use each one. A prefix such as `contact` keeps that tag and its children. `notes_with_tag` returns the paths and frontmatter of notes that use a tag. A parent tag includes nested tags such as `contact/work` unless `nested` is false. Several tags can require all of them or any of them, and `exclude` drops one. `untagged` lists notes with no tags. The result stops at 40 notes. `note_tags` lists the tags on one note and marks each one frontmatter or body. `set_tags` previews adding or removing tags on one note. Added tags go in the frontmatter `tags` list. Removed tags leave the frontmatter and the body, and a tag inside a code span stays. `nested` also removes child tags. Accept applies that preview through the editor. `rename_tag` previews renaming a tag on every vault note that uses it, up to 200 notes. Child tags follow unless `nested` is false. A tag inside a code span stays. Accept updates a note that is already open through its editor. A closed note is saved directly, and undo does not cover that save. Decaf chats are left out of the vault lists. Saving a file outside the vault is not implemented. `web_search` asks DuckDuckGo and returns a title, a URL, and a snippet. `web_fetch` reads one public http or https page and returns its text. A private, loopback, or link-local address is refused. The card lists the tools. The same list is sent again after the transcript, so an older reply that says a tool is missing does not stick. Tool results stay out of the chat note. The reply that is kept is the model's final Markdown.

Six skills ship inside the plugin: find-notes, link-note, summarize, revise, draft, and tasks. A plugin update replaces them. Each turn's card lists every skill's name, description, and when to use it, and `read_skill` loads the body. A vault note with `decaf: skill` is the user's skill. `decaf-skill-name`, `decaf-skill-description`, and `decaf-skill-when-to-use` name it. The same name replaces the bundled skill for that chat, and the bundled text stays in the plugin. Settings lists each skill as Decaf's or as a vault path. New skill creates a note in the normal editor. `decaf-programs`, `decaf-references`, and `decaf-assets` are read with the skill. Running a program is not implemented. Memory and plan mode are not implemented.

The plugin is desktop-only and written in TypeScript. Obsidian loads a bundled `main.js`. The license is the 3-clause BSD in `LICENSE`. Copyright (c) 2026 Christopher Mark Gore, Soli Deo Gloria.

Do not describe a feature the code does not have.

## Repository

The repo is `D:\Programming\Obsidian\decaf`. The branch is `master`. There is no `main`. `origin` is `https://github.com/cgore/decaf.git`, and `master` tracks `origin/master`.

## Loading it into Obsidian

Obsidian loads a folder inside a vault. It does not read this git repo on its own.

The open vault is `C:\Users\cgore\OneDrive\Documents`. Community plugins are already enabled. The plugin folder is:

```
C:\Users\cgore\OneDrive\Documents\.obsidian\plugins\decaf\
```

Obsidian treats that folder as a plugin when it contains `manifest.json` and `main.js`, and the manifest `id` is `decaf`.

For development, junction that folder to this repo:

```powershell
New-Item -ItemType Junction -Path 'C:\Users\cgore\OneDrive\Documents\.obsidian\plugins\decaf' -Target 'D:\Programming\Obsidian\decaf'
```

The vault is on OneDrive, and a junction inside a synced folder can confuse sync. If it does, copy `manifest.json`, `main.js`, and `styles.css` into the plugin folder after each build instead.

Then run "Reload app without saving" and enable Decaf under Settings, Community plugins. The Hot Reload plugin can reload `main.js` when it changes.
