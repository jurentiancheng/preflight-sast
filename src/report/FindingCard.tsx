import type { Finding } from '@core/types';
import { ruleTitle } from './rule-titles';

export interface FindingCardProps {
  finding: Finding;
  /** 展开/折叠：截图模式只展开首条，普通模式全展开 */
  expanded: boolean;
  onOpenFile?: (file: string, line: number) => void;
  onOpenDoc?: (docUrl: string) => void;
}

const SEVERITY_LABEL: Record<Finding['severity'], string> = { error: 'Error', warning: 'Warning' };
/** 三重编码：图形 + 文字 + 颜色（只靠颜色在色弱/投影下失效） */
const SEVERITY_GLYPH: Record<Finding['severity'], string> = { error: '●', warning: '▲' };

export function FindingCard({ finding, expanded, onOpenFile, onOpenDoc }: FindingCardProps): JSX.Element {
  const line = finding.range.line + 1; // Range 是 0 基，展示是 1 基
  const related = finding.related ?? [];
  return (
    <article className="rpt-card">
      <div className="rpt-card-head">
        <span className={`rpt-sev rpt-sev--${finding.severity}`}>
          {SEVERITY_GLYPH[finding.severity]} {SEVERITY_LABEL[finding.severity]}
        </span>
        <span className="rpt-card-title">{ruleTitle(finding.ruleId)}</span>
        <button
          type="button"
          className="rpt-loc"
          onClick={() => onOpenFile?.(finding.file, line)}
          title="在编辑器中打开"
        >
          {finding.file}:{line}:{finding.range.character + 1}
        </button>
      </div>

      <pre className="rpt-code">{finding.snippet}</pre>

      {expanded && (
        <>
          <div className="rpt-field">
            <span className="rpt-field-key">为什么</span>
            <p className="rpt-field-val">{finding.rationale}</p>
          </div>
          <div className="rpt-field">
            <span className="rpt-field-key">怎么修</span>
            <p className="rpt-field-val">{finding.fix}</p>
          </div>
          <div className="rpt-field">
            <span className="rpt-field-key">规则说明</span>
            {onOpenDoc !== undefined ? (
              <button
                type="button"
                className="rpt-doc-link"
                onClick={() => onOpenDoc(finding.docUrl)}
                title="查看规则详细文档"
              >
                {finding.docUrl}
              </button>
            ) : (
              <p className="rpt-field-val">{finding.docUrl}</p>
            )}
          </div>
        </>
      )}

      {related.length > 0 && (
        <div className="rpt-related">
          另有 {related.length} 处同规则命中（首个：第 {String(related[0]?.line !== undefined ? related[0].line + 1 : line)} 行）
        </div>
      )}
    </article>
  );
}
