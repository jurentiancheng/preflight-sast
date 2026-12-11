import type { Finding } from '@core/types';

/** 防抖（PRD §6.2：300–500ms，只重扫变更文档）——纯逻辑，可用假定时器单测 */
export const DEBOUNCE_MS = 400;

export interface Debouncer {
  schedule(key: string, run: () => void): void;
  cancel(key?: string): void;
  pendingCount(): number;
}

export function createDebouncer(waitMs: number = DEBOUNCE_MS): Debouncer {
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  return {
    schedule(key, run) {
      const existing = timers.get(key);
      if (existing !== undefined) clearTimeout(existing);
      timers.set(
        key,
        setTimeout(() => {
          timers.delete(key);
          run();
        }, waitMs),
      );
    },
    cancel(key) {
      if (key === undefined) {
        for (const timer of timers.values()) clearTimeout(timer);
        timers.clear();
        return;
      }
      const timer = timers.get(key);
      if (timer !== undefined) {
        clearTimeout(timer);
        timers.delete(key);
      }
    },
    pendingCount() {
      return timers.size;
    },
  };
}

/** 全项目扫描预算（PRD §7） */
export const MAX_PROJECT_FILES = 2000;

export interface BudgetResult {
  files: string[];
  overBudget: boolean;
  skipped: number;
}

export function applyBudget(files: string[], limit: number = MAX_PROJECT_FILES): BudgetResult {
  if (files.length <= limit) return { files, overBudget: false, skipped: 0 };
  return { files: files.slice(0, limit), overBudget: true, skipped: files.length - limit };
}

/** 问题计数（状态栏用）：只数安全命中，元诊断不算"问题" */
export function countProblems(findings: Finding[]): number {
  return findings.filter((f) => (f.kind ?? 'security') === 'security').length;
}
