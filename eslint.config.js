import tseslint from 'typescript-eslint';
const ban = (selector, message) => ({ selector, message });
export default tseslint.config({ ignores: ['tests/faults', 'states', 'tools/**/*.mjs', 'tools/**/*.cjs', 'dist', 'public', 'android', 'node_modules', '*.js'] }, ...tseslint.configs.strictTypeChecked, {
  languageOptions: { parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname } },
  linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'error' },
  // Off, because it believes that nothing changes during an await. It would call a second look at a stop signal "always false", and taking that look out loses answers
  rules: { '@typescript-eslint/no-unnecessary-condition': 'off', 'no-empty': ['error', { allowEmptyCatch: false }], 'no-eval': 'error', 'no-implied-eval': 'off', '@typescript-eslint/no-implied-eval': 'error',
    'no-restricted-syntax': ['error',
      ban("MemberExpression[property.name=/^(innerHTML|outerHTML|insertAdjacentHTML|srcdoc)$/]", 'RISK 52'),
      ban("JSXAttribute[name.name='dangerouslySetInnerHTML']", 'RISK 52'),
      ban("MemberExpression[property.name='toISOString']", 'RISK 14'),
      ban("MemberExpression[property.name='deleteDatabase']", 'RISK 10'),
      ban("CallExpression[callee.name='deleteDB']", 'RISK 10'),
      ban("CallExpression[callee.name='btoa']", 'RISK 12'),
      ban("NewExpression[callee.name='Date'][arguments.length=0]", 'RISK 19'),
      ban("CallExpression[callee.object.name='Date'][callee.property.name='now']", 'RISK 19')] } }, {
  // The only two places that may ask for the time or for chance
  files: ['src/io/clock.ts'], rules: { 'no-restricted-syntax': 'off' } }, {
  // Tests take a field out by naming it _name
  files: ['tests/**/*.ts'], rules: { '@typescript-eslint/no-unused-vars': ['error', { varsIgnorePattern: '^_', argsIgnorePattern: '^_' }], '@typescript-eslint/unbound-method': 'off' } });
