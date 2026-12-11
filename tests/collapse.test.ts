import { describe, expect, it } from 'vitest';
import { COLLAPSE_THRESHOLD, collapse } from '@core/collapse';
import { analyze } from '@core/pipeline';
import type { RawFinding, Severity } from '@core/types';

const mk = (line: number, ruleId = 'hardcoded-secret'): RawFinding => ({
  ruleId,
  range: { line, character: 0, endLine: line, endCharacter: 10 },
  rawSnippet: 'x',
});

const severityOf = (ruleId: string): Severity => (ruleId === 'ci-privilege-escalation' ? 'error' : 'warning');

describe('折叠（PRD §11：同文件同规则 >3 条）', () => {
  it(`阈值是 ${String(COLLAPSE_THRESHOLD)}：恰好 3 条不折叠`, () => {
    const groups = collapse([mk(0), mk(1), mk(2)], severityOf);
    expect(groups).toHaveLength(3);
    expect(groups.every((g) => g.count === 1 && g.related.length === 0)).toBe(true);
  });

  it('4 条 → 1 条代表 + 3 条 related（不丢弃）', () => {
    const groups = collapse([mk(0), mk(1), mk(2), mk(3)], severityOf);
    expect(groups).toHaveLength(1);
    const group = groups[0];
    expect(group?.count).toBe(4);
    expect(group?.related).toHaveLength(3);
    expect(group?.primary.range.line).toBe(0); // 代表取最靠前
  });

  it('组内严重度取最高级', () => {
    const mixed: RawFinding[] = [mk(0, 'unsafe-html-injection'), mk(1, 'ci-privilege-escalation'), mk(2, 'ci-privilege-escalation'), mk(3, 'ci-privilege-escalation')];
    const groups = collapse(mixed, severityOf);
    const ci = groups.filter((g) => g.ruleId === 'ci-privilege-escalation');
    expect(ci[0]?.severity).toBe('error');
  });

  it('不同规则不合并', () => {
    const groups = collapse([mk(0, 'a'), mk(1, 'b'), mk(2, 'a'), mk(3, 'b')], severityOf);
    expect(groups.map((g) => g.ruleId).sort()).toEqual(['a', 'a', 'b', 'b']);
  });

  it('端到端：4 处 innerHTML 折叠成 1 条，其余挂 related', () => {
    const body = Array.from({ length: 4 }, (_, i) => `export function f${String(i)}(el: HTMLElement, v: string) { el.innerHTML = v; }`).join('\n');
    const result = analyze('a.ts', body);
    const hits = result.findings.filter((f) => f.ruleId === 'unsafe-html-injection');
    expect(hits).toHaveLength(1);
    expect(hits[0]?.related).toHaveLength(3);
    expect(hits[0]?.collapsedCount).toBe(4);
  });
});
