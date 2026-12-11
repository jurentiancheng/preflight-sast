import { collapse } from './collapse';
import { findRule } from './packs';
import { scanText } from './scanner';
import {
  INVALID_SUPPRESSION_ID,
  INVALID_SUPPRESSION_MESSAGE,
  applySuppressions,
  parseDirectives,
} from './suppression';
import type { AnalysisResult, RawFinding } from './types';

/**
 * 完整分析流水线：扫描 → 解析抑制 → **先判无效抑制** → 应用抑制 → 折叠。
 *
 * 顺序是有意的：无效抑制必须在"应用抑制"之前判定并生成元诊断，
 * 否则一条无理由抑制会先被自己抑制掉、再永远不报（自我吞噬）。
 */
export function analyze(file: string, text: string): AnalysisResult {
  const scanned = scanText(file, text);
  const directives = parseDirectives(text);

  // 1) 无效抑制 → 元诊断（早于抑制应用，且本身永不被抑制）
  const metaFindings: RawFinding[] = directives
    .filter((d) => !d.valid)
    .map((d) => ({
      ruleId: INVALID_SUPPRESSION_ID,
      range: { line: d.line, character: 0, endLine: d.line, endCharacter: Math.max(1, d.raw.length) },
      rawSnippet: d.raw,
      rawContext: INVALID_SUPPRESSION_MESSAGE,
    }));

  // 2) 应用抑制（只作用于安全命中）
  const { kept, suppressed } = applySuppressions(scanned.findings, directives, file);

  // 3) 折叠（元诊断不参与折叠）
  const groups = collapse(kept, (ruleId) => findRule(ruleId)?.severity ?? 'warning');
  const findings: RawFinding[] = [];
  for (const group of groups) {
    if (group.related.length > 0) {
      findings.push({ ...group.primary, related: group.related, collapsedCount: group.count });
    } else {
      findings.push(group.primary);
    }
  }

  return {
    findings: [...findings, ...metaFindings],
    suppressed,
    issues: scanned.issues,
    scannedFiles: scanned.scannedFiles,
    skippedFiles: scanned.skippedFiles,
  };
}
