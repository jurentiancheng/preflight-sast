import { findRule } from './packs';
import { INVALID_SUPPRESSION_ID } from './suppression';
import type { Finding, FindingKind, RawFinding } from './types';

/**
 * RawFinding → Finding（PRD §8）：补 severity / 文案 / docUrl，并**统一脱敏**。
 * 脱敏放在这条唯一出口上，保证诊断、报告、静态页、CLI 四个面拿到的都是掩码后的片段。
 */
export function toFinding(raw: RawFinding, file: string): Finding | null {
  const rule = findRule(raw.ruleId);
  const isMeta = raw.ruleId === INVALID_SUPPRESSION_ID;
  const severity = rule?.severity ?? 'warning';
  const kind: FindingKind = isMeta ? 'meta' : 'security';

  let snippet = raw.rawSnippet;
  if (rule?.redact !== undefined) {
    snippet = rule.redact(raw.rawSnippet, raw.match ?? raw.rawSnippet);
  }

  // 高熵可疑串：把判定依据（熵值）附在证据上——"我说有就有"不叫可自证
  if (rule !== undefined && raw.rawContext !== undefined && raw.rawContext.startsWith('疑似密钥')) {
    snippet = `${snippet}\n// ${raw.rawContext}`;
  }

  const finding: Finding = {
    ruleId: raw.ruleId,
    severity,
    kind,
    file,
    range: raw.range,
    snippet,
    rationale: rule?.rationale ?? '抑制指令缺少理由，本次抑制已忽略；请补上原因以便审计。',
    fix:
      rule?.fix ??
      `在 ruleId 后用破折号补上原因：${raw.rawSnippet} — 测试夹具中的假密钥`,
    docUrl: rule?.docUrl ?? 'docs/rules/invalid-suppression.md',
  };
  if (raw.related !== undefined && raw.related.length > 0) finding.related = raw.related;
  return finding;
}
