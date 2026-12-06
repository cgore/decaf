import tseslint from 'typescript-eslint';

// The community directory warns on these across the plugin source.
export default tseslint.config({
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
	},
	rules: {
		'@typescript-eslint/no-redundant-type-constituents': 'error',
		'@typescript-eslint/no-unsafe-argument': 'error',
		'@typescript-eslint/no-unsafe-assignment': 'error',
	},
});
