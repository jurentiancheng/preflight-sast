import type { Range, RawFinding, Severity } from './types';

/** 折叠阈值（PRD §11）：同文件 + 同规则 **超过** 3 条才折叠 */
export const COLLAPSE_THRESHOLD = 3;

export interface CollapsedGroup {
  ruleId: string;
  /** 代表命中（保留行列，报告与诊断用它） */
  primary: RawFinding;
  /** 其余命中的位置（N-1 条），挂 relatedInformation，不丢弃 */
  related: Range[];
  count: number;
  severity: Severity;
}

const SEVERITY_RANK: Record<Severity, number> = { warning: 0, error: 1 };

export function groupByRule(findings: RawFinding[]): Map<string, RawFinding[]> {
  const groups = new Map<string, RawFinding[]>();
  for (const finding of findings) {
    const list = groups.get(finding.ruleId);
    if (list === undefined) groups.set(finding.ruleId, [finding]);
    else list.push(finding);
  }
  return groups;
}

/**
 * 纯函数折叠：>3 条压成 1 条 + related。
 * 代表条目取**最靠前**的命中（行号最小），严重度取组内最高。
 */
export function collapse(findings: RawFinding[], severityOf: (ruleId: string) => Severity): CollapsedGroup[] {
  const out: CollapsedGroup[] = [];
  for (const [ruleId, list] of groupByRule(findings)) {
    const sorted = [...list].sort((a, b) => a.range.line - b.range.line || a.range.character - b.range.character);
    const severity = sorted.reduce<Severity>(
      (acc, f) => (SEVERITY_RANK[severityOf(f.ruleId)] > SEVERITY_RANK[acc] ? severityOf(f.ruleId) : acc),
      'warning',
    );
    if (sorted.length <= COLLAPSE_THRESHOLD) {
      for (const f of sorted) {
        out.push({ ruleId, primary: f, related: [], count: 1, severity });
      }
      continue;
    }
    const [primary, ...rest] = sorted;
    if (primary === undefined) continue;
    out.push({ ruleId, primary, related: rest.map((f) => f.range), count: sorted.length, severity });
  }
  return out;
}
