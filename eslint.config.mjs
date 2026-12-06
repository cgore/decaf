import tseslint from 'typescript-eslint';

// The community directory warns when an any value is passed to a typed parameter.
// This config checks that rule across the plugin source.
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
		'@typescript-eslint/no-unsafe-argument': 'error',
	},
});
