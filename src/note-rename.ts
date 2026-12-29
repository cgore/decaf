// Pure helpers for renaming a vault note from its title.
// Nothing in this file talks to Obsidian or the disk.

const WINDOWS_INVALID = /[*"\\/<>:|?]/;
const OTHER_INVALID = /[\\/:]/;
const WINDOWS_RESERVED = /^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i;

export function noteTitleName(raw: string): string {
	let out = '';
	for (const char of raw) {
		out += char.charCodeAt(0) < 32 ? ' ' : char;
	}
	return out.trim();
}

export function noteRenameProblem(name: string, options: { windows: boolean; taken: boolean }): string | null {
	const title = noteTitleName(name);
	if (!title) return 'File name cannot be empty.';
	if ((options.windows ? WINDOWS_INVALID : OTHER_INVALID).test(title)) return 'That name has a character a file cannot use.';
	if (title.startsWith('.')) return 'File name cannot start with a dot.';
	if (options.windows) {
		if (/[ .]$/.test(title)) return 'File names cannot end with a dot or a space.';
		const base = title.replace(/\.md$/i, '');
		if (WINDOWS_RESERVED.test(base)) return `File name is forbidden: ${base}`;
	}
	if (options.taken) return 'A file with that name already exists.';
	return null;
}

export function renamedNotePath(folder: string, title: string, extension = 'md'): string {
	const name = noteTitleName(title);
	const suffix = extension.trim().replace(/^\./, '');
	const file = suffix && !name.toLowerCase().endsWith(`.${suffix.toLowerCase()}`) ? `${name}.${suffix}` : name;
	const parent = folder.replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
	if (!parent || parent === '/') return file;
	return `${parent}/${file}`;
}
