# Decaf

Decaf is an assistant that lives inside Obsidian. A chat is a Markdown note
named `Decaf Chat ...`. It can sit in any folder, and several can be open at
once.

## A chat note

```yaml
---
decaf: chat
---
```

`decaf: chat` marks the note. An optional `model` property overrides the model
in settings. The transcript is the rest of the note:

```markdown
## You

Hello

## Decaf

Hi
```

Text before the first turn stays in the note as a preamble. A fenced code
block can contain those headings without starting a new turn.

Create one from the ribbon icon or the command palette: Decaf: New chat.
The new note is created beside the active note, or at the vault root when
nothing is open. Open an existing chat note with Open in Decaf on the file
menu, or Decaf: Open current note as chat.

The window has an action to open the same note as a normal Markdown editor.
Rename the note, move it, and link it like any other note.

## Settings

Settings, Community plugins, Decaf. Set the API key, the base URL, and the
model. The client calls `POST {base URL}/chat/completions`. The default base
URL is `https://api.x.ai/v1` and the default model is `grok-4.7`. A local
OpenAI-compatible server uses the same settings.

The key is stored in the vault's plugin data, `data.json`, which is gitignored.

## Build

```powershell
npm install
npm run build
```

`npm test` checks the chat note format. `npm run dev` rebuilds `main.js` when
the source changes.

Obsidian loads `manifest.json`, `main.js`, and `styles.css`. For this vault,
the plugin folder can be a junction to this repo. See `AGENTS.md`.

## License

3-clause BSD. See [LICENSE](LICENSE). Copyright (c) 2026 Christopher Mark Gore,
Soli Deo Gloria.
