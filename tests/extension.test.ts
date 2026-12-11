import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPathFilter, isHardExcluded } from '@core/fs-filter';
import { toFinding } from '@core/format';
import { PACKS } from '@core/packs';
import { analyze } from '@core/pipeline';
import { collapsedMessage, toDiagnosticSpec } from '@ext/diagnostic-builder';
import { createDiagnosticFactory, type DiagnosticLike, type LocationLike, type RangeLike, type VscodeApiLike } from '@ext/adapter';
import { publishDiagnostics } from '@ext/diagnostics';
import { MAX_PROJECT_FILES, applyBudget, countProblems, createDebouncer } from '@ext/scan-service';
import { statusText } from '@ext/status-text';
import { buildSuppressionEdit } from '@ext/suppression-edit';

const ROOT = process.cwd();

describe('状态栏四态（03_Design §4.1）', () => {
  it('idle / found / scanning / over-budget', () => {
    expect(statusText({ state: 'idle', rules: 3, problems: 0 })).toBe('SAST · 3 规则 · 0 问题');
    expect(statusText({ state: 'found', rules: 3, problems: 2 })).toBe('SAST · 3 规则 · 2 问题');
    expect(statusText({ state: 'scanning', rules: 3, problems: 0 })).toBe('SAST · 扫描中…');
    expect(statusText({ state: 'over-budget', rules: 3, problems: 0 })).toBe('SAST · 文件过多，已限 2000');
  });
});

describe('抑制注释插入（光标位置必须准）', () => {
  it('保留原缩进，光标落在「— 」之后', () => {
    const spec = buildSuppressionEdit('hardcoded-secret', '    const k = 1;', 7);
    expect(spec.insertLine).toBe(7);
    expect(spec.text).toBe('    // sast-ignore-next-line: hardcoded-secret — ');
    expect(spec.cursorOffset).toBe(spec.text.length);
    expect(spec.text.endsWith('— ')).toBe(true);
  });

  it('顶层代码无缩进时不凭空加空格', () => {
    const spec = buildSuppressionEdit('unsafe-html-injection', 'el.innerHTML = v;', 0);
    expect(spec.text.startsWith('// sast-ignore-next-line:')).toBe(true);
  });
});

describe('防抖（PRD §6.2：400ms，只重扫变更文档）', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('同一文件连续触发只跑最后一次', () => {
    const d = createDebouncer(400);
    const run = vi.fn();
    d.schedule('a.ts', run);
    d.schedule('a.ts', run);
    d.schedule('a.ts', run);
    expect(d.pendingCount()).toBe(1);
    vi.advanceTimersByTime(399);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('不同文件互不影响', () => {
    const d = createDebouncer(400);
    const a = vi.fn();
    const b = vi.fn();
    d.schedule('a.ts', a);
    d.schedule('b.ts', b);
    vi.advanceTimersByTime(400);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(1);
  });
});

describe('扫描预算（PRD §7）', () => {
  it('超过 2000 截断并标记 over-budget', () => {
    const files = Array.from({ length: MAX_PROJECT_FILES + 1 }, (_, i) => `f${String(i)}.ts`);
    const result = applyBudget(files);
    expect(result.files).toHaveLength(MAX_PROJECT_FILES);
    expect(result.overBudget).toBe(true);
    expect(result.skipped).toBe(1);
  });

  it('元诊断不计入"问题数"', () => {
    const findings = [
      { ruleId: 'hardcoded-secret', severity: 'error' as const, kind: 'security' as const, file: 'a', range: { line: 0, character: 0, endLine: 0, endCharacter: 1 }, snippet: '', rationale: '', fix: '', docUrl: '' },
      { ruleId: 'invalid-suppression', severity: 'warning' as const, kind: 'meta' as const, file: 'a', range: { line: 0, character: 0, endLine: 0, endCharacter: 1 }, snippet: '', rationale: '', fix: '', docUrl: '' },
    ];
    expect(countProblems(findings)).toBe(1);
  });
});

describe('扫描范围（PRD §6.1）', () => {
  it('强制排除不可关', () => {
    for (const p of ['node_modules/x/index.js', 'dist/app.js', '.git/config', 'package-lock.json', 'src/a.min.js', 'out/b.ts']) {
      expect(isHardExcluded(p)).toBe(true);
    }
    expect(isHardExcluded('src/app.ts')).toBe(false);
  });

  it('尊重 .gitignore（含否定规则）', () => {
    const filter = createPathFilter(['build/', '*.log', '!keep.log', 'src/generated/'].join('\n'));
    expect(filter.accepts('build/x.ts')).toBe(false);
    expect(filter.accepts('debug.log')).toBe(false);
    expect(filter.accepts('keep.log')).toBe(true);
    expect(filter.accepts('src/generated/a.ts')).toBe(false);
    expect(filter.accepts('src/app.ts')).toBe(true);
  });
});

/* ---------------- 接线测试：真实相对路径 → 诊断对象 ---------------- */

class FakeRange implements RangeLike {
  start: { line: number; character: number };
  end: { line: number; character: number };
  constructor(sl: number, sc: number, el: number, ec: number) {
    this.start = { line: sl, character: sc };
    this.end = { line: el, character: ec };
  }
}

class FakeDiagnostic implements DiagnosticLike {
  range: RangeLike;
  message: string;
  severity: number;
  code?: string;
  codeDescription?: { href: unknown };
  source?: string;
  relatedInformation?: unknown[];
  constructor(range: RangeLike, message: string, severity: number) {
    this.range = range;
    this.message = message;
    this.severity = severity;
  }
}

class FakeLocation implements LocationLike {
  uri: unknown;
  range: RangeLike;
  constructor(uri: unknown, range: RangeLike) {
    this.uri = uri;
    this.range = range;
  }
}

const api: VscodeApiLike = {
  Range: FakeRange,
  Diagnostic: FakeDiagnostic,
  DiagnosticSeverity: { Error: 0, Warning: 1 },
  DiagnosticRelatedInformation: class {
    constructor(
      public location: LocationLike,
      public message: string,
    ) {}
  },
  Location: FakeLocation,
  Uri: { file: (p: string) => ({ fsPath: p }) },
};

describe('接线：VS Code 相对路径（无前导 /）→ vscode.Diagnostic', () => {
  // 这是第三次同类洞的兜底（前两次：语料目录、相对路径形态）
  it('.github/workflows/ci.yml 这种相对路径，能一路走到 Diagnostic.range', () => {
    const rel = '.github/workflows/ci.yml';
    const text = readFileSync(join(ROOT, 'fixtures/ci-privilege-escalation/pos/.github/workflows/f-01-checkout-head-sha.yml'), 'utf8');
    const result = analyze(rel, text);
    const raw = result.findings.find((f) => f.ruleId === 'ci-privilege-escalation');
    expect(raw).toBeDefined();

    const finding = toFinding(raw!, rel);
    expect(finding).not.toBeNull();

    const spec = toDiagnosticSpec(finding!);
    const diagnostic = createDiagnosticFactory(api)(spec) as FakeDiagnostic;

    // 断言到 Diagnostic 实例：range 落在 trigger 行（0 基 2 = 第 3 行 `pull_request_target:`）
    expect(diagnostic.range.start.line).toBe(2);
    expect(diagnostic.range.start.character).toBe(0);
    expect(diagnostic.code).toBe('ci-privilege-escalation');
    expect(diagnostic.source).toBe('sast');
    expect(diagnostic.severity).toBe(0); // Error
    expect((diagnostic.codeDescription?.href as { fsPath: string }).fsPath).toBe('docs/rules/ci-privilege-escalation.md');
  });

  it('折叠诊断：message 用折叠文案，relatedInformation 条数 = N-1', () => {
    const rel = 'src/components/List.tsx';
    const body = Array.from({ length: 4 }, (_, i) => `export function f${String(i)}(el: HTMLElement, v: string) { el.innerHTML = v; }`).join('\n');
    const result = analyze(rel, body);
    const raw = result.findings.find((f) => f.ruleId === 'unsafe-html-injection');
    expect(raw?.related).toHaveLength(3);

    const finding = toFinding(raw!, rel)!;
    expect(finding.related).toHaveLength(3);
    const spec = toDiagnosticSpec(finding);
    expect(spec.message).toBe(collapsedMessage(finding));
    expect(spec.message).toContain('该文件有 4 处 HTML 注入（首个：第 1 行）');

    const secretCollapsed = collapsedMessage({
      ...finding,
      ruleId: 'hardcoded-secret',
    });
    expect(secretCollapsed).toBe('该文件有 4 处硬编码密钥（首个：第 1 行）');

    const diagnostic = createDiagnosticFactory(api)(spec) as FakeDiagnostic;
    expect(diagnostic.relatedInformation).toHaveLength(3);
    expect(diagnostic.severity).toBe(1); // Warning
  });

  it('publishDiagnostics 支持自定义 UriResolvers 解析工作区文件与规则文档路径', () => {
    const setCalls: { uri: unknown; diagnostics: DiagnosticLike[] }[] = [];
    const collection = {
      set: (uri: unknown, diagnostics: DiagnosticLike[]) => setCalls.push({ uri, diagnostics }),
      delete: () => {},
      clear: () => {},
      dispose: () => {},
    };
    const rel = 'src/components/List.tsx';
    const body = Array.from({ length: 4 }, (_, i) => `export function f${String(i)}(el: HTMLElement, v: string) { el.innerHTML = v; }`).join('\n');
    const finding = toFinding(analyze(rel, body).findings[0]!, rel)!;
    const spec = toDiagnosticSpec(finding);

    publishDiagnostics(api, collection, [spec], [rel], {
      file: (p) => api.Uri.file(`/ws/${p}`),
      doc: (p) => api.Uri.file(`/ext/${p}`),
    });

    expect(setCalls).toHaveLength(1);
    expect((setCalls[0]?.uri as { fsPath: string }).fsPath).toBe('/ws/src/components/List.tsx');
    expect((setCalls[0]?.diagnostics[0]?.codeDescription?.href as { fsPath: string }).fsPath).toBe('/ext/docs/rules/unsafe-html-injection.md');
  });

  it('每条已注册规则都有对应文档，且不含禁用词「可能存在」', () => {
    const ruleIds = [
      ...new Set([...PACKS.flatMap((pack) => pack.rules.map((rule) => rule.id)), 'invalid-suppression']),
    ];
    for (const id of ruleIds) {
      const docPath = join(ROOT, 'docs', 'rules', `${id}.md`);
      expect(existsSync(docPath), `缺少文档：${id}.md`).toBe(true);
      expect(readFileSync(docPath, 'utf8')).not.toContain('可能存在');
    }
  });
});
