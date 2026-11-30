// These files ship inside the plugin. A plugin update replaces them.

import draft from '../skills/draft.md';
import findNotes from '../skills/find-notes.md';
import linkNote from '../skills/link-note.md';
import revise from '../skills/revise.md';
import summarize from '../skills/summarize.md';
import tasks from '../skills/tasks.md';

export const BUNDLED_SKILL_MARKDOWN = [findNotes, linkNote, summarize, revise, draft, tasks];
