import { defineConfig, globalIgnores } from 'eslint/config';
import obsidianmd from 'eslint-plugin-obsidianmd';

// The community scanner's newest layer, from eslint-plugin-obsidianmd's
// "Community plugin scanner configuration". Most recommended errors become
// warnings. Security rules stay errors. A plugin submitted now also gets the
// stricter obsidianmd rules back at error, and the unsafe-any rules at warn.
// The scanner's own manifest and license passes stay on here, because this
// run is the only one.

function toWarns(config) {
	if (!config || typeof config !== 'object') return config;
	if (Array.isArray(config)) return config.map(toWarns);
	if (typeof config[Symbol.iterator] === 'function') return [...config].map(toWarns);
	const result = { ...config };
	if (result.extends) result.extends = toWarns(result.extends);
	if (result.rules) {
		result.rules = Object.fromEntries(Object.entries(result.rules).map(([key, value]) => {
			if (key.startsWith('eslint-comments/')) return [key, value];
			if (value === 'error' || value === 2) return [key, 'warn'];
			if (Array.isArray(value) && (value[0] === 'error' || value[0] === 2)) {
				return [key, ['warn', ...value.slice(1)]];
			}
			return [key, value];
		}));
	}
	return result;
}

const source = ['**/*.{ts,cts,mts,tsx,js,cjs,mjs,jsx}'];

export default defineConfig([
	{
		languageOptions: {
			parserOptions: {
				projectService: true,
				tsconfigRootDir: import.meta.dirname,
			},
		},
	},
	...toWarns(obsidianmd.configs.recommended),
	{
		linterOptions: {
			reportUnusedDisableDirectives: 'off',
			reportUnusedInlineConfigs: 'off',
		},
	},
	{
		files: source,
		rules: {
			'no-eval': 'error',
			'no-unsanitized/method': 'error',
			'no-unsanitized/property': 'error',
			'obsidianmd/regex-lookbehind': 'error',
			'obsidianmd/no-forbidden-elements': 'error',
			'no-undef': 'off',
			'@typescript-eslint/restrict-template-expressions': 'off',
			'@typescript-eslint/no-base-to-string': 'off',
			'import/no-unresolved': 'off',
			'@typescript-eslint/no-unsafe-member-access': 'warn',
			'@typescript-eslint/no-unsafe-assignment': 'warn',
			'@typescript-eslint/no-unsafe-argument': 'warn',
			'@typescript-eslint/no-unsafe-call': 'warn',
			'@typescript-eslint/no-unsafe-return': 'warn',
			'obsidianmd/commands/no-command-in-command-id': 'warn',
			'obsidianmd/commands/no-plugin-id-in-command-id': 'warn',
			'obsidianmd/ui/sentence-case': 'off',
			'obsidianmd/ui/sentence-case-json': 'off',
			'obsidianmd/ui/sentence-case-locale-module': 'off',
			'eslint-comments/require-description': 'error',
			'obsidianmd/settings-tab/no-manual-html-headings': 'error',
			'obsidianmd/settings-tab/no-problematic-settings-headings': 'error',
			'obsidianmd/sample-names': 'error',
			'obsidianmd/no-sample-code': 'error',
			'obsidianmd/platform': 'error',
			'obsidianmd/no-plugin-as-component': 'error',
			'obsidianmd/detach-leaves': 'error',
			'obsidianmd/no-static-styles-assignment': 'error',
			'obsidianmd/no-view-references-in-plugin': 'error',
			'obsidianmd/no-unsupported-api': 'error',
		},
	},
	{
		files: ['**/*.{js,cjs,mjs,jsx}'],
		rules: {
			'no-implied-eval': 'error',
		},
	},
	{
		files: ['**/*.{ts,cts,mts,tsx}'],
		rules: {
			'@typescript-eslint/no-implied-eval': 'error',
		},
	},
	globalIgnores([
		'main.js',
		'**/*.min.js',
		'**/{dist,build,out,release}/**/*.{js,cjs,mjs,jsx}',
		'node_modules',
		'dist',
		'build',
		'pkg',
		'test-vault',
		'.obsidian',
		'**/.obsidian/**',
		'esbuild.config.mjs',
		'version-bump.mjs',
		'**/*.test.*',
		'**/*.tests.*',
		'**/*.spec.*',
		'**/*.specs.*',
		'**/test/**',
		'**/tests/**',
		'**/__tests__/**',
		'**/mocks/**',
		'**/__mocks__/**',
		'**/*.cjs',
		'**/*.mjs',
		'**/*.cts',
		'**/*.mts',
		'**/vite*',
		'**/scripts/**',
		'**/docs/**',
		'**/i18n/**',
		'**/i18next/**',
		'**/locale/**',
		'**/locales/**',
		'**/translations/**',
		'**/l10n/**',
		'.pnpm-store',
		'**/testUtils**',
		'automation/**',
		'**/e2e/**',
		'**/e2e-tests/**',
		'**/*.e2e.*',
		'**/wdio.conf.*',
		'**/wdio.*.conf.*',
		'**/playwright.config.*',
		'**/{astro,babel,commitlint,docusaurus,esbuild,eslint,jest,oxlint,postcss,prettier,rolldown,rollup,stylelint,svelte,tailwind,tsdown,tsup,uno,webpack}.config.*',
		'**/{eslint,jest}.*.config.*',
		'**/jest.setup.*',
		'**/.{babelrc,eslintrc,mocharc,prettierrc}.*',
	]),
]);
