---
decaf: skill
decaf-skill-name: revise
decaf-skill-description: Rewrite one passage in a vault note and ask the user to accept it.
decaf-skill-when-to-use: The user asks to rewrite, shorten, expand, or correct a passage.
decaf-skill-disable-model-invocation: false
---

The passage is the selection, or the passage the user names. Read the note. Call propose_edit once, with that exact passage and the replacement. When several passages in that note should change together, pass hunks in that same call. Do not edit the chat note.
