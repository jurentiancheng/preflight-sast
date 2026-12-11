import { describe, expect, it } from 'vitest';
import { toFinding } from '@core/format';
import { analyze } from '@core/pipeline';
import { INVALID_SUPPRESSION_ID, parseDirectives } from '@core/suppression';

const KEY = 'AKIA2E0A8F3B244C9986';

describe('抑制 · 有效抑制（有理由）', () => {
  it('紧邻上一行的有效指令 → 命中被抑制，理由进入报告数据', () => {
    const src = [
      '// sast-ignore-next-line: hardcoded-secret — 测试夹具中的假密钥',
      `const k = '${KEY}';`,
    ].join('\n');
    const result = analyze('a.ts', src);
    expect(result.findings.filter((f) => f.ruleId === 'hardcoded-secret')).toEqual([]);
    expect(result.suppressed).toEqual([
      { ruleId: 'hardcoded-secret', file: 'a.ts', line: 1, reason: '测试夹具中的假密钥' },
    ]);
  });

  it('YAML 用 # 注释同样生效', () => {
    const src = [
      'on:',
      '  # sast-ignore-next-line: ci-privilege-escalation — 内部仓库不接受外部 PR',
      '  pull_request_target:',
      'jobs:',
      '  t:',
      '    runs-on: ubuntu-latest',
      '    steps:',
      '      - run: echo ${{ github.event.pull_request.title }}',
    ].join('\n');
    const result = analyze('.github/workflows/x.yml', src);
    expect(result.findings.filter((f) => f.ruleId === 'ci-privilege-escalation')).toEqual([]);
    expect(result.suppressed).toHaveLength(1);
  });
});

describe('抑制 · 无理由 → 抑制失效 + 元诊断（PRD §5 / v1.1）', () => {
  it('空理由：仍报安全命中，并额外报一条 invalid-suppression（kind=meta）', () => {
    const src = ['// sast-ignore-next-line: hardcoded-secret', `const k = '${KEY}';`].join('\n');
    const result = analyze('a.ts', src);
    const security = result.findings.filter((f) => f.ruleId === 'hardcoded-secret');
    const meta = result.findings.filter((f) => f.ruleId === INVALID_SUPPRESSION_ID);
    expect(security).toHaveLength(1);
    expect(meta).toHaveLength(1);
    expect(result.suppressed).toEqual([]);

    const finding = toFinding(meta[0]!, 'a.ts');
    expect(finding?.kind).toBe('meta');
    expect(finding?.severity).toBe('warning');
    expect(finding?.rationale).toContain('抑制');
  });

  it('元诊断不可被自身抑制（防自我吞噬）', () => {
    const src = [
      '// sast-ignore-next-line: invalid-suppression — 想把它也按掉',
      '// sast-ignore-next-line: hardcoded-secret',
      `const k = '${KEY}';`,
    ].join('\n');
    const result = analyze('a.ts', src);
    // 第二条无理由 → 元诊断仍然出现
    expect(result.findings.filter((f) => f.ruleId === INVALID_SUPPRESSION_ID)).toHaveLength(1);
  });
});

describe('抑制 · 边界', () => {
  it('指令与命中隔了一行 → 不生效（next-line 语义）', () => {
    const src = [
      '// sast-ignore-next-line: hardcoded-secret — 理由',
      '',
      `const k = '${KEY}';`,
    ].join('\n');
    const result = analyze('a.ts', src);
    expect(result.findings.filter((f) => f.ruleId === 'hardcoded-secret')).toHaveLength(1);
    expect(result.suppressed).toEqual([]);
  });

  it('ruleId 不匹配 → 不抑制', () => {
    const src = ['// sast-ignore-next-line: unsafe-html-injection — 理由', `const k = '${KEY}';`].join('\n');
    const result = analyze('a.ts', src);
    expect(result.findings.filter((f) => f.ruleId === 'hardcoded-secret')).toHaveLength(1);
  });

  it('解析器：` - ` 分隔符与 `—` 等价', () => {
    const dirs = parseDirectives('// sast-ignore-next-line: hardcoded-secret - 理由在这');
    expect(dirs).toHaveLength(1);
    expect(dirs[0]?.valid).toBe(true);
    expect(dirs[0]?.reason).toBe('理由在这');
  });
});
