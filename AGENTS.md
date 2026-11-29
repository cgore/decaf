# Decaf

Decaf is a desktop Obsidian plugin. It is an assistant that sits beside the note the user has open and helps with that vault. It lives inside Obsidian and talks to the model itself. It does not wrap Claude Code, Codex, or Grok.

Harmless, at `D:\Programming\Emacs\harmless`, is the Emacs coding harness. Leave it alone. Decaf is a new project with the same kind of goal: a native assistant for the host the user is already working in. The host here is Obsidian, and the work is the vault.

## Name

The name is Decaf. It is the same drink, without the part that makes people jumpy.

The plugin id and the plugin folder name are `decaf`. Keep them.

Do not reuse an existing Obsidian community-plugin id or display name. Avoid the name of another AI tool or project. These were already checked and rejected: Paperclip, Axolotl, Murmur, Pumice, Gloss, Glossa, Prompter, Newt, Housecat, Stet, and Hob. No community plugin is named Decaf. DecafClaw is a small personal agent experiment, and DecafDev publishes other Obsidian plugins. Neither is named Decaf.

## What the first version does

One sidebar conversation. One OpenAI-compatible client, so Grok, OpenAI, or a local server can all use it. Each turn already knows the active note, the selection, the heading at the cursor, and the frontmatter.

The first tools are the ones used while writing: read this note, read another note, search the vault, follow links and backlinks, and propose an edit. A write is a preview the user accepts. Accepting it applies the change through the editor, so Obsidian's own undo still works. The agent does not take the cursor while the user is typing.

Sessions are stored in the plugin's own data, per vault, and stay out of the note list. A standing note at the vault root, such as `AGENTS.md`, is sent with every turn. That vault note is not this file.

Skills, memory, plan mode, and a second provider wait until that loop works.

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

Obsidian treats that folder as a plugin when it contains `manifest.json` and `main.js`, and the manifest `id` is `decaf`. This repo does not have those files yet.

For development, junction that folder to this repo:

```powershell
New-Item -ItemType Junction -Path 'C:\Users\cgore\OneDrive\Documents\.obsidian\plugins\decaf' -Target 'D:\Programming\Obsidian\decaf'
```

The vault is on OneDrive, and a junction inside a synced folder can confuse sync. If it does, copy `manifest.json`, `main.js`, and `styles.css` into the plugin folder after each build instead.

Then run "Reload app without saving" and enable Decaf under Settings, Community plugins. The Hot Reload plugin can reload `main.js` when it changes.
