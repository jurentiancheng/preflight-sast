import type { Finding } from '@core/types';
import { RULE_TITLES_FOR_EXTENSION } from './rule-titles';

/**
 * Finding → 诊断描述（DiagnosticSpec）。
 *
 * 单独抽出这一层是为了可测：`vscode.Diagnostic` 只能在扩展宿主里构造，
 * 而"折叠文案、relatedInformation 条数、行列 0 基"这些逻辑必须能在单测里断言。
 * 真正 new Diagnostic 的动作在 adapter.ts，15 行，注入 vscode API。
 */
export interface RangeSpec {
  start: { line: number; character: number };
  end: { line: number; character: number };
}

export interface DiagnosticSpec {
  file: string;
  range: RangeSpec;
  message: string;
  severity: 'error' | 'warning';
  code: string;
  codeDescriptionHref: string;
  related: { file: string; range: RangeSpec }[];
}

const toSpec = (f: Finding): RangeSpec => ({
  start: { line: f.range.line, character: f.range.character },
  end: { line: f.range.endLine, character: f.range.endCharacter },
});

/** 折叠文案（PRD §11 / 03_Design §2.5）：`该文件有 N 处 {中文名}（首个：第 X 行）` */
export function collapsedMessage(finding: Finding): string {
  const count = (finding.related?.length ?? 0) + 1;
  const title = RULE_TITLES_FOR_EXTENSION[finding.ruleId] ?? finding.ruleId;
  const sep = /^[A-Za-z0-9]/.test(title) ? ' ' : '';
  return `该文件有 ${String(count)} 处${sep}${title}（首个：第 ${String(finding.range.line + 1)} 行）`;
}

export function toDiagnosticSpec(finding: Finding): DiagnosticSpec {
  const collapsed = (finding.related?.length ?? 0) > 0;
  const message = collapsed ? collapsedMessage(finding) : finding.rationale;
  return {
    file: finding.file,
    range: toSpec(finding),
    message,
    severity: finding.severity,
    code: finding.ruleId,
    codeDescriptionHref: finding.docUrl,
    related: (finding.related ?? []).map((r) => ({
      file: finding.file,
      range: {
        start: { line: r.line, character: r.character },
        end: { line: r.endLine, character: r.endCharacter },
      },
    })),
  };
}
