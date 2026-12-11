import js from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';

/** 只允许 extension 层接触 vscode：PRD §3-2，机器卡死，不靠自觉 */
const NO_VSCODE = {
  'no-restricted-imports': [
    'error',
    {
      paths: [{ name: 'vscode', message: 'core/report 必须零 vscode 依赖（PRD §3-2）' }],
    },
  ],
};

export default tseslint.config(
  { ignores: ['dist', 'dist-report', 'dist-report-static', '.cache', 'node_modules', 'fixtures/**', '*.vsix'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    rules: {
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  { files: ['src/core/**/*.ts', 'src/report/**/*.{ts,tsx}'], rules: NO_VSCODE },
  {
    // 一次性冒烟脚本：CJS + node 全局，允许 require（这是脚本不是产品代码）
    files: ['scripts/**/*.{mjs,cjs,js}'],
    languageOptions: { globals: globals.node, sourceType: 'commonjs' },
    rules: {
      '@typescript-eslint/no-require-imports': 'off',
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
);
