import ignore, { type Ignore } from 'ignore';

/**
 * 扫描范围（PRD §6.1）
 * - **强制排除、不可关**：node_modules / dist / .git / lockfile / *.min.js
 * - 尊重 `.gitignore`：内容由调用方读进来（core 保持零 IO，方便单测与 CLI 复用）
 *
 * 用 `ignore` 包而不是自己写 matcher：`!` 否定、`dir/**`、嵌套规则很容易写错，
 * 而"漏扫 node_modules"会直接把一次快报变成 30 秒卡顿。
 */

export const HARD_EXCLUDED_DIRS = ['node_modules', 'dist', '.git', 'out', 'build'] as const;
export const HARD_EXCLUDED_FILES = ['package-lock.json', 'yarn.lock', 'pnpm-lock.yaml'] as const;

export function isHardExcluded(path: string): boolean {
  const parts = path.split('/');
  if (parts.some((part) => (HARD_EXCLUDED_DIRS as readonly string[]).includes(part))) return true;
  const name = parts[parts.length - 1] ?? '';
  if ((HARD_EXCLUDED_FILES as readonly string[]).includes(name)) return true;
  return name.endsWith('.min.js') || name.endsWith('.min.css');
}

export interface PathFilter {
  accepts(path: string): boolean;
}

export function createPathFilter(gitignoreText = '', extraExcludes: readonly string[] = []): PathFilter {
  const ig: Ignore = ignore().add(gitignoreText);
  if (extraExcludes.length > 0) ig.add([...extraExcludes]);
  return {
    accepts(path: string): boolean {
      const normalized = path.replace(/^[.][/\\]/, '');
      if (normalized === '' || isHardExcluded(normalized)) return false;
      return !ig.ignores(normalized);
    },
  };
}
