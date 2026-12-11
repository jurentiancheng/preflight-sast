import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { toFinding } from '@core/format';
import { scanText } from '@core/scanner';

const ROOT = process.cwd();
const POS = 'fixtures/ci-privilege-escalation/pos/.github/workflows';
const NEG = 'fixtures/ci-privilege-escalation/neg/.github/workflows';
const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8');
const scan = (rel: string) => scanText(rel, read(rel));
const files = (dir: string): string[] => readdirSync(join(ROOT, dir)).filter((f) => f.endsWith('.yml')).sort();

describe('ci-privilege-escalation · 正例（10 个 workflow，每个恰好 1 条）', () => {
  const all = files(POS);
  it('语料齐全（10 个）', () => expect(all).toHaveLength(10));
  for (const name of all) {
    it(name, () => {
      const rel = `${POS}/${name}`;
      const result = scan(rel);
      expect(result.issues).toEqual([]);
      expect(result.findings).toHaveLength(1);
      const finding = result.findings[0];
      if (finding === undefined) throw new Error('unreachable');
      expect(finding.ruleId).toBe('ci-privilege-escalation');
      // 定位在 trigger 行（含缩进前的第 0 列）
      expect(finding.range.character).toBe(0);
      expect(finding.rawSnippet).toContain('pull_request_target');
      expect(finding.rawSnippet.split('\n')).toHaveLength(2);
    });
  }
});

describe('ci-privilege-escalation · 负例（4 个 workflow，零命中）', () => {
  const all = files(NEG);
  it('语料齐全（4 个）', () => expect(all).toHaveLength(4));
  for (const name of all) {
    it(name, () => {
      const result = scan(`${NEG}/${name}`);
      expect(result.issues).toEqual([]);
      expect(result.findings).toEqual([]);
    });
  }
});

describe('ci-privilege-escalation · 严重度与文案', () => {
  it('error + 后果句不含 hedge 词 + docUrl 指向规则文档', () => {
    const result = scan(`${POS}/f-01-checkout-head-sha.yml`);
    const finding = toFinding(result.findings[0]!, 'wf.yml');
    expect(finding?.severity).toBe('error');
    expect(finding?.docUrl).toBe('docs/rules/ci-privilege-escalation.md');
    expect(finding?.rationale).not.toContain('可能存在');
  });
});

describe('ci-privilege-escalation · 已知漏报（锁定现状，文档已声明）', () => {
  const known: { name: string; code: string }[] = [
    { name: '数组写法 on: [pull_request_target]', code: 'on: [pull_request_target]\njobs:\n  t:\n    steps:\n      - run: echo ${{ github.head_ref }}\n' },
    { name: 'flow 风格 on: {pull_request_target: ...}', code: 'on: {pull_request_target: {}}\njobs:\n  t:\n    steps:\n      - run: echo ${{ github.head_ref }}\n' },
  ];
  for (const c of known) {
    it(`${c.name} → v1 漏报（已写进规则文档「已知局限」）`, () => {
      const result = scanText('.github/workflows/x.yml', c.code);
      expect(result.findings).toEqual([]);
    });
  }
});
