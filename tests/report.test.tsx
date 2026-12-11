import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Report } from '@report/Report';
import type { Finding, ReportProps } from '@core/types';

const finding = (over: Partial<Finding> = {}): Finding => ({
  ruleId: 'hardcoded-secret',
  severity: 'error',
  kind: 'security',
  file: 'src/config/aws.ts',
  range: { line: 1, character: 25, endLine: 1, endCharacter: 47 },
  snippet: 'AKIA****9986',
  rationale: '任何能读到仓库的人都拿到了这把钥匙。',
  fix: '改为从环境变量注入。',
  docUrl: 'docs/rules/hardcoded-secret.md',
  ...over,
});

const baseProps = (over: Partial<ReportProps> = {}): ReportProps => ({
  findings: [finding()],
  suppressed: [{ ruleId: 'hardcoded-secret', file: 'src/api/mock.ts', line: 0, reason: '测试夹具中的假密钥' }],
  packs: [
    { id: 'ts', title: 'TS/TSX 规则包', rulesCount: 2, installed: true },
    { id: 'actions', title: 'GitHub Actions 规则包', rulesCount: 1, installed: true },
  ],
  issues: [],
  meta: { scannedFiles: 8, skippedFiles: 1, scannedAt: '2026-12-07 14:02', durationMs: 213, version: '0.1.0' },
  ...over,
});

const html = (props: ReportProps, extra: { shot?: boolean } = {}): string =>
  renderToStaticMarkup(<Report {...props} {...extra} />);

describe('报告页 · 结构（03_Design §3.1 / 19 项验收）', () => {
  it('Header + 统计条 + 规则来源 + 分组标题齐全', () => {
    const out = html(baseProps());
    expect(out).toContain('安全快检报告');
    expect(out).toContain('扫描 8 个文件');
    expect(out).toContain('跳过 1');           // 分母必须可见
    expect(out).toContain('规则来源');
    expect(out).toContain('TS/TSX 规则包');
    expect(out).toContain('GitHub Actions 规则包');
    expect(out).toContain('2 条规则');
    expect(out).not.toContain('条规则 · 已启用');
    expect(out).toContain('必须修 · Error');
  });

  it('严重度三重编码：图形 + 文字 + 颜色类', () => {
    const out = html(baseProps());
    expect(out).toContain('●');
    expect(out).toContain('Error');
    expect(out).toContain('rpt-sev--error');
  });

  it('Range 0 基 → 展示 1 基（第 2 行、第 26 列）', () => {
    const out = html(baseProps());
    expect(out).toContain('src/config/aws.ts:2:26');
  });

  it('规则以中文名展示，不出现裸 ruleId 作为标题', () => {
    const out = html(baseProps());
    expect(out).toContain('硬编码密钥');
  });
});

describe('报告页 · 元诊断与已抑制必须分开渲染', () => {
  const props = baseProps({
    findings: [
      finding(),
      finding({ ruleId: 'invalid-suppression', kind: 'meta', severity: 'warning', rationale: '抑制指令缺少理由，本次抑制已忽略；请补上原因以便审计。', snippet: '// sast-ignore-next-line: hardcoded-secret', range: { line: 0, character: 0, endLine: 0, endCharacter: 42 } }),
    ],
  });

  it('meta 进「配置提示」区，且不计入统计条（统计仍是 1 个必须修 / 0 个需确认）', () => {
    const out = html(props);
    expect(out).toContain('配置提示 (1)');
    const statsBlock = out.slice(out.indexOf('rpt-stats'), out.indexOf('配置提示'));
    expect(statsBlock).toContain('>1<');
    expect(statsBlock).toContain('>0<');
  });

  it('已抑制独立成区并显示理由', () => {
    const out = html(props);
    expect(out).toContain('已抑制 (1)');
    expect(out).toContain('测试夹具中的假密钥');
  });

  it('没有 meta / 没有抑制时整块不渲染（不留空壳）', () => {
    const out = html(baseProps({ suppressed: [] }));
    expect(out).not.toContain('已抑制 (');
    expect(out).not.toContain('配置提示 (');
  });
});

describe('报告页 · 空态两态必须可分', () => {
  it('扫了没问题', () => {
    const out = html(baseProps({ findings: [], suppressed: [], issues: [] }));
    expect(out).toContain('没有发现问题');
    expect(out).toContain('✓ 全部通过');
  });

  it('没有匹配的文件（scannedFiles=0）', () => {
    const out = html(baseProps({ findings: [], suppressed: [], issues: [], meta: { scannedFiles: 0, skippedFiles: 0, scannedAt: 'x', durationMs: 0, version: '0.1.0' } }));
    expect(out).toContain('没有匹配的文件');
    expect(out).not.toContain('没有发现问题');
  });
});

describe('报告页 · 未检查可见（issues）', () => {
  it('解析失败进「未能检查」区，且说明"不等于没问题"', () => {
    const out = html(baseProps({ issues: [{ kind: 'parse-error', file: 'src/broken.ts', line: 1, message: '第 2 行语法错误，无法解析该文件' }] }));
    expect(out).toContain('未能检查 (1)');
    expect(out).toContain('不等于');
    expect(out).toContain('src/broken.ts:2');
  });

  it('over-budget 用黄色提示条，不混进逐条列表', () => {
    const out = html(baseProps({ issues: [{ kind: 'over-budget', message: '文件数超过 2000 上限，已跳过其余文件' }] }));
    expect(out).toContain('本次未扫描全部文件');
    expect(out).not.toContain('未能检查 (');
  });
});

describe('报告页 · 折叠与截图模式', () => {
  it('折叠条目显示"另有 N 处"', () => {
    const out = html(baseProps({ findings: [finding({ related: [{ line: 5, character: 0, endLine: 5, endCharacter: 10 }, { line: 9, character: 0, endLine: 9, endCharacter: 10 }] })] }));
    expect(out).toContain('另有 2 处');
  });

  it('shot 模式只展开首条证据（只出现一次「为什么」）', () => {
    const two = baseProps({ findings: [finding(), finding({ range: { line: 8, character: 0, endLine: 8, endCharacter: 10 } })] });
    expect((html(two).match(/为什么/g) ?? []).length).toBe(2);
    expect((html(two, { shot: true }).match(/为什么/g) ?? []).length).toBe(1);
  });
});

describe('报告页 · 文案（§3.6 逐条比对，不抽查）', () => {
  it('skippedFiles = 0 时省略「（跳过 0）」，且「文件（」之间无空格', () => {
    const out = html(baseProps({ meta: { scannedFiles: 8, skippedFiles: 0, scannedAt: 'x', durationMs: 12, version: '0.1.0' } }));
    expect(out).toContain('扫描 8 个文件 ·');
    expect(out).not.toContain('跳过 0');
    expect(out).not.toContain('文件 （');
  });

  it('skippedFiles > 0 时显示括号且不留空格', () => {
    const out = html(baseProps());
    expect(out).toContain('扫描 8 个文件（跳过 1）');
    expect(out).not.toContain('文件 （');
  });

  it('parse-error 主文案纯中文，英文只出现在 detail 小字里', () => {
    const out = html(baseProps({ issues: [{ kind: 'parse-error', file: 'src/broken.ts', line: 2, message: '第 3 行语法错误，无法解析该文件', detail: 'Unexpected token (3:0)' }] }));
    expect(out).toContain('第 3 行语法错误，无法解析该文件');
    expect(out).toContain('原始错误：Unexpected token (3:0)');
    // 主文案里不得出现裸英文（detail 之外）
    const mainPart = out.slice(out.indexOf('src/broken.ts'), out.indexOf('原始错误'));
    expect(mainPart).not.toContain('Unexpected');
  });
});

describe('报告页 · 样式硬约束（CSS 层面）', () => {
  it('每个 --vscode-* 都带 fallback；代码块不换行且横向滚动', () => {
    const root = process.cwd();
    const tokens = readFileSync(join(root, 'src/report/styles/tokens.css'), 'utf8');
    // 只挑真正的声明行（注释里也会出现 --vscode-*）
    const lines = tokens.split('\n').filter((l) => l.includes(': var(--vscode-'));
    expect(lines.length).toBeGreaterThan(8);
    expect(lines.every((l) => l.includes(',') && /,\s*[^)]/.test(l))).toBe(true);

    const css = readFileSync(join(root, 'src/report/styles/report.css'), 'utf8');
    expect(css).toContain('white-space: pre');
    expect(css).toContain('overflow-x: auto');
    expect(css).toContain('max-width: 1100px');
  });
});
