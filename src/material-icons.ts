// Registers the bundled Material Icon Theme drawings with Obsidian.

import { addIcon } from 'obsidian';
import { svgs } from 'decaf-material-svgs';

export function registerMaterialIcons(): void {
	for (const [id, svg] of Object.entries(svgs)) addIcon(id, svg);
}
