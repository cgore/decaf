import { readFileSync } from 'node:fs';

// The community scanner's Stylelint rules, from obsidianmd/obsidian-workflows
// src/lint.ts. ignoreDisables matches the scanner: a disable comment does not
// hide a finding. The Electron target follows minAppVersion.

const ELECTRON_VERSIONS = {
	25: '1.4.5',
	28: '1.5.8',
	30: '1.6.5',
	31: '1.7.4',
	37: '1.9.12',
	39: '1.11.4',
	43: '1.13.4',
};

function semverToNum(version) {
	const [major = 0, minor = 0, patch = 0] = version.split('.').map(Number);
	return major * 100000 + minor * 1000 + patch;
}

function minElectron(minAppVersion) {
	if (!minAppVersion) return 39;
	const target = semverToNum(minAppVersion);
	let result = Math.min(...Object.keys(ELECTRON_VERSIONS).map(Number));
	for (const [electron, obsidian] of Object.entries(ELECTRON_VERSIONS)) {
		if (semverToNum(obsidian) <= target) result = Math.max(result, Number(electron));
	}
	return result;
}

const manifest = JSON.parse(readFileSync(new URL('./manifest.json', import.meta.url), 'utf8'));

export default {
	plugins: ['stylelint-no-unsupported-browser-features'],
	ignoreDisables: true,
	ignoreFiles: [
		'node_modules/**',
		'dist/**',
		'build/**',
		'pkg/**',
		'test-vault/**',
		'.obsidian/**',
		'**/.obsidian/**',
		'**/test/**',
		'**/tests/**',
		'**/__tests__/**',
		'**/mocks/**',
		'**/__mocks__/**',
		'**/scripts/**',
		'**/docs/**',
		'automation/**',
		'**/e2e/**',
		'**/e2e-tests/**',
	],
	rules: {
		'function-url-scheme-disallowed-list': [
			['http', 'https', 'file'],
			{
				severity: 'error',
				message: 'External URLs are not allowed. Embed images and fonts as data URIs.',
			},
		],
		'function-url-scheme-allowed-list': ['data'],
		'declaration-no-important': [
			true,
			{
				severity: 'warning',
				message: 'Avoid !important. Raise specificity or use a CSS variable.',
			},
		],
		'color-named': [
			'never',
			{
				severity: 'warning',
				message: 'Use a hex color or an Obsidian CSS variable instead of a named color.',
			},
		],
		'custom-property-no-missing-var-function': null,
		'no-duplicate-selectors': null,
		'no-duplicate-at-import-rules': null,
		'declaration-block-no-duplicate-properties': [true, { severity: 'warning' }],
		'shorthand-property-no-redundant-values': null,
		'plugin/no-unsupported-browser-features': [
			true,
			{
				severity: 'warning',
				browsers: [`electron >= ${minElectron(manifest.minAppVersion)}`],
				ignore: ['css-nesting', 'css-cascade-layers'],
			},
		],
		'selector-pseudo-class-disallowed-list': [
			['has'],
			{
				severity: 'warning',
				message: 'Avoid :has(). It invalidates a wide set of selectors.',
			},
		],
		'selector-pseudo-class-no-unknown': [
			true,
			{
				ignorePseudoClasses: ['global', 'local'],
				severity: 'warning',
			},
		],
		'selector-pseudo-element-no-unknown': [true, { severity: 'warning' }],
		'selector-type-no-unknown': [true, { ignoreTypes: [], severity: 'warning' }],
		'at-rule-no-unknown': [
			true,
			{
				ignoreAtRules: ['layer', 'property', 'container'],
				severity: 'warning',
			},
		],
		'unit-no-unknown': [true, { severity: 'warning' }],
		'property-disallowed-list': [['all'], { severity: 'warning' }],
	},
};
