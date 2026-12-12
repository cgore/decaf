import obsidianmd from 'eslint-plugin-obsidianmd';
import tseslint from 'typescript-eslint';

// The community directory warns on these across the plugin source.
// The second block is the source-code scorecard: detach leaves, a hardcoded
// configuration folder, timers, control characters, useless escapes, unused
// names, and assertions the type already accepts. Tests are fixtures, so that
// block leaves them out.
const source = {
	files: ['src/**/*.ts'],
	ignores: ['src/**/*.d.ts'],
	languageOptions: {
		parser: tseslint.parser,
		parserOptions: {
			projectService: true,
			tsconfigRootDir: import.meta.dirname,
		},
	},
	plugins: {
		'@typescript-eslint': tseslint.plugin,
		obsidianmd,
	},
};

export default tseslint.config({
	...source,
	rules: {
		'@typescript-eslint/no-redundant-type-constituents': 'error',
		'@typescript-eslint/no-unsafe-argument': 'error',
		'@typescript-eslint/no-unsafe-assignment': 'error',
	},
}, {
	...source,
	ignores: ['src/**/*.d.ts', 'src/**/*.test.ts'],
	rules: {
		'@typescript-eslint/no-unnecessary-type-assertion': 'error',
		'@typescript-eslint/no-unused-vars': ['error', {
			args: 'none',
			caughtErrors: 'all',
			caughtErrorsIgnorePattern: '^_',
			destructuredArrayIgnorePattern: '^_',
			ignoreRestSiblings: true,
		}],
		'no-control-regex': 'error',
		'no-useless-escape': 'error',
		'obsidianmd/detach-leaves': 'error',
		'obsidianmd/hardcoded-config-path': 'error',
		'obsidianmd/prefer-window-timers': 'error',
	},
});
