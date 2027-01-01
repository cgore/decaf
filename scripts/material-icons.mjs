import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { generateManifest } from 'material-icon-theme';

const PREFIX = 'decaf-mit-';
const require = createRequire(import.meta.url);
const packageRoot = path.dirname(require.resolve('material-icon-theme/package.json'));

function iconFile(iconPath) {
	return path.resolve(packageRoot, 'dist', iconPath);
}

function prefixed(id) {
	return PREFIX + id;
}

function prefixedMap(map) {
	const out = {};
	if (!map) return out;
	for (const [key, id] of Object.entries(map)) out[key] = prefixed(id);
	return out;
}

function collectIds(manifest, into) {
	for (const id of [manifest.file, manifest.folder, manifest.folderExpanded]) {
		if (id) into.add(id);
	}
	for (const map of [manifest.fileNames, manifest.fileExtensions, manifest.folderNames, manifest.folderNamesExpanded]) {
		if (!map) continue;
		for (const id of Object.values(map)) into.add(id);
	}
}

export function materialIconModules() {
	const manifest = generateManifest();
	const light = manifest.light ?? {};
	const ids = new Set();
	collectIds(manifest, ids);
	collectIds(light, ids);
	const svgs = {};
	for (const id of ids) {
		const def = manifest.iconDefinitions?.[id];
		if (!def?.iconPath) throw new Error(`Material Icon Theme has no file for ${id}.`);
		svgs[prefixed(id)] = readFileSync(iconFile(def.iconPath), 'utf8');
	}
	const maps = [
		`export const file = ${JSON.stringify(prefixed(manifest.file ?? 'file'))};`,
		`export const folder = ${JSON.stringify(prefixed(manifest.folder ?? 'folder'))};`,
		`export const folderOpen = ${JSON.stringify(prefixed(manifest.folderExpanded ?? 'folder-open'))};`,
		`export const fileNames = ${JSON.stringify(prefixedMap(manifest.fileNames))};`,
		`export const fileExtensions = ${JSON.stringify(prefixedMap(manifest.fileExtensions))};`,
		`export const folderNames = ${JSON.stringify(prefixedMap(manifest.folderNames))};`,
		`export const folderNamesExpanded = ${JSON.stringify(prefixedMap(manifest.folderNamesExpanded))};`,
		`export const lightFileNames = ${JSON.stringify(prefixedMap(light.fileNames))};`,
		`export const lightFileExtensions = ${JSON.stringify(prefixedMap(light.fileExtensions))};`,
		`export const lightFolderNames = ${JSON.stringify(prefixedMap(light.folderNames))};`,
		`export const lightFolderNamesExpanded = ${JSON.stringify(prefixedMap(light.folderNamesExpanded))};`,
		'',
	].join('\n');
	return {
		maps,
		svgs: `export const svgs = ${JSON.stringify(svgs)};\n`,
	};
}
