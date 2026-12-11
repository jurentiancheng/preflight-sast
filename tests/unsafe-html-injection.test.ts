import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { toFinding } from '@core/format';
import { scanText } from '@core/scanner';

const ROOT = process.cwd();
const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8');
const scan = (rel: string) => scanText(rel, read(rel));

interface Golden {
  line: number;
  character: number;
  endLine: number;
  endCharacter: number;
}
const golden = JSON.parse(read('fixtures/golden/unsafe-html-injection.json')) as Record<string, Golden>;

describe('unsafe-html-injection · 正例（10 文件，每个恰好 1 条，行列精确）', () => {
  for (const [file, expected] of Object.entries(golden)) {
    it(`${file}`, () => {
      const result = scan(file);
      expect(result.issues).toEqual([]);
      expect(result.findings).toHaveLength(1);
      const finding = result.findings[0];
      if (finding === undefined) throw new Error('unreachable');
      expect(finding.ruleId).toBe('unsafe-html-injection');
      expect(finding.range).toEqual(expected);
      // 片段必须指向真实 API 名，用户据此定位代码
      expect(finding.rawSnippet).toMatch(/dangerouslySetInnerHTML|innerHTML/);
    });
  }
});

describe('unsafe-html-injection · 严重度与文案契约', () => {
  it('warning（"条件成立即确定有问题"，非"可能"）+ docUrl 指向规则文档', () => {
    const result = scan('fixtures/unsafe-html-injection/pos/f-01-jsx-variable.tsx');
    const finding = toFinding(result.findings[0]!, 'f-01.tsx');
    expect(finding).not.toBeNull();
    expect(finding?.severity).toBe('warning');
    expect(finding?.docUrl).toBe('docs/rules/unsafe-html-injection.md');
    expect(finding?.rationale).not.toContain('可能存在');
  });
});

describe('unsafe-html-injection · 负例（4 文件 / 20 用例，零命中）', () => {
  const negFiles = [
    'fixtures/unsafe-html-injection/neg/neg-01-literal-forms.tsx',
    'fixtures/unsafe-html-injection/neg/neg-02-safe-apis.ts',
    'fixtures/unsafe-html-injection/neg/neg-03-non-dom.ts',
    'fixtures/unsafe-html-injection/neg/neg-04-jsx-safety.tsx',
  ];
  for (const file of negFiles) {
    it(`${file} 零命中`, () => {
      const result = scan(file);
      expect(result.issues).toEqual([]);
      expect(result.findings.map((f) => `${String(f.range.line + 1)}:${f.rawSnippet}`)).toEqual([]);
    });
  }
});

describe('unsafe-html-injection · 四种字面量写法必须放行（@Pixel 验收项）', () => {
  const cases: { name: string; file: string; code: string }[] = [
    {
      name: '① 对象字面量 {__html: "…"}',
      file: 'a.tsx',
      code: "export const A = () => <div dangerouslySetInnerHTML={{ __html: '<b>x</b>' }} />;",
    },
    {
      name: '② 无插值模板串 {__html: `…`}',
      file: 'b.tsx',
      code: 'export const B = () => <div dangerouslySetInnerHTML={{ __html: `<i>fixed</i>` }} />;',
    },
    {
      name: "③ el.innerHTML = '…'",
      file: 'c.ts',
      code: "export function C(el: HTMLElement) { el.innerHTML = '<b>ok</b>'; }",
    },
    {
      name: '④ JSX spread 传字面量对象',
      file: 'd.tsx',
      code: "export const D = () => <div {...{ dangerouslySetInnerHTML: { __html: '<b>ok</b>' } }} />;",
    },
  ];
  for (const c of cases) {
    it(c.name, () => {
      const result = scanText(c.file, c.code);
      expect(result.findings).toEqual([]);
      expect(result.issues).toEqual([]);
    });
  }

  it('对照：把同一个字面量换成变量 → 必须报（证明上面不是"什么都不报"）', () => {
    const result = scanText('e.tsx', 'export const E = (html: string) => <div dangerouslySetInnerHTML={{ __html: html }} />;');
    expect(result.findings).toHaveLength(1);
  });
});

describe('已知误报必须如实存在（不许假装 100% 准）', () => {
  it('2 个文件 / 6 个用例：净化后的写法照样会被报（v1 无数据流，已写进规则文档）', () => {
    const a = scan('fixtures/known-fp/dompurify-wrapped.tsx');
    const b = scan('fixtures/known-fp/sanitizers-not-detected.ts');
    expect(a.findings).toHaveLength(2);
    expect(b.findings).toHaveLength(4);
    expect([...a.findings, ...b.findings].every((f) => f.ruleId === 'unsafe-html-injection')).toBe(true);
  });
});
