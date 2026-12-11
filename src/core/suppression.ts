import type { RawFinding, SuppressedFinding } from './types';

/**
 * 行内抑制（PRD §5）
 *
 * 语法：`// sast-ignore-next-line: <ruleId> — <理由必填>`（YAML 用 `#`）
 * 硬要求：
 *   1. **理由必填**——为空则抑制不生效，并额外报 `invalid-suppression`（元诊断）
 *   2. 元诊断本身**不可被抑制**（否则自我吞噬：无理由抑制先被抑制掉，就永远不报）
 *   3. 执行顺序：**先解析、先判无效，再应用抑制**（@Pixel 验收项）
 */

export const DIRECTIVE_KEY = 'sast-ignore-next-line:';
export const INVALID_SUPPRESSION_ID = 'invalid-suppression';
export const INVALID_SUPPRESSION_MESSAGE = '抑制指令缺少理由，本次抑制已忽略';

export interface ParsedDirective {
  ruleId: string;
  reason: string;
  /** 注释所在行（0 基） */
  line: number;
  raw: string;
  valid: boolean;
}

/** 分隔符：优先 em dash（PRD 示例），兼容 ` - ` */
function splitRuleAndReason(rest: string): { ruleId: string; reason: string } | null {
  const emDash = rest.indexOf('—');
  if (emDash >= 0) {
    return { ruleId: rest.slice(0, emDash).trim(), reason: rest.slice(emDash + 1).trim() };
  }
  const spacedDash = rest.indexOf(' - ');
  if (spacedDash >= 0) {
    return { ruleId: rest.slice(0, spacedDash).trim(), reason: rest.slice(spacedDash + 3).trim() };
  }
  return null;
}

export function parseDirectives(text: string): ParsedDirective[] {
  const out: ParsedDirective[] = [];
  const lines = text.split('\n');
  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i] ?? '';
    const trimmed = raw.trim();
    if (!trimmed.startsWith('//') && !trimmed.startsWith('#')) continue;
    const at = trimmed.indexOf(DIRECTIVE_KEY);
    if (at < 0) continue;
    const rest = trimmed.slice(at + DIRECTIVE_KEY.length);
    const split = splitRuleAndReason(rest);
    if (split === null || split.ruleId === '' || split.reason === '') {
      out.push({
        ruleId: split?.ruleId ?? '',
        reason: '',
        line: i,
        raw: trimmed,
        valid: false,
      });
      continue;
    }
    out.push({ ruleId: split.ruleId, reason: split.reason, line: i, raw: trimmed, valid: true });
  }
  return out;
}

/**
 * 应用抑制。**只作用于安全命中**；`invalid-suppression` 等元诊断永不参与。
 * 抑制必须写在命中行的**紧邻上一行**（next-line 语义）。
 */
export function applySuppressions(
  findings: RawFinding[],
  directives: ParsedDirective[],
  file: string,
): { kept: RawFinding[]; suppressed: SuppressedFinding[] } {
  const byLine = new Map<number, ParsedDirective>();
  for (const d of directives) {
    if (d.valid) byLine.set(d.line, d);
  }

  const kept: RawFinding[] = [];
  const suppressed: SuppressedFinding[] = [];
  for (const finding of findings) {
    if (finding.ruleId === INVALID_SUPPRESSION_ID) {
      kept.push(finding);
      continue;
    }
    const directive = byLine.get(finding.range.line - 1);
    if (directive !== undefined && directive.ruleId === finding.ruleId) {
      suppressed.push({ ruleId: finding.ruleId, file, line: finding.range.line, reason: directive.reason });
      continue;
    }
    kept.push(finding);
  }
  return { kept, suppressed };
}
