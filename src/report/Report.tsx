import type { Finding, ReportIssue, ReportProps, SuppressedFinding } from '@core/types';
import { FindingCard } from './FindingCard';
import { ruleTitle } from './rule-titles';
import './styles/tokens.css';
import './styles/report.css';

export interface ReportViewProps extends ReportProps {
  /** 打开文件（webview 由宿主注入；静态页传 undefined） */
  onOpenFile?: (file: string, line: number) => void;
  /** 打开规则文档（webview 由宿主注入；静态页传 undefined） */
  onOpenDoc?: (docUrl: string) => void;
  /** 截图模式：锁 1280×900、只展开首条（03_Design §3.4） */
  shot?: boolean;
}

const MAX_ISSUE_ROWS = 5;

const isSecurity = (f: Finding): boolean => (f.kind ?? 'security') === 'security';

function IssueBlock({ issues }: { issues: ReportIssue[] }): JSX.Element | null {
  const overBudget = issues.filter((i) => i.kind === 'over-budget');
  const parseErrors = issues.filter((i) => i.kind === 'parse-error');
  const tooLarge = issues.filter((i) => i.kind === 'too-large');
  const crashes = issues.filter((i) => i.kind === 'pack-crash');
  if (issues.length === 0) return null;

  const rows = [...parseErrors, ...tooLarge, ...crashes].slice(0, MAX_ISSUE_ROWS);
  const restCount = parseErrors.length + tooLarge.length + crashes.length - rows.length;

  return (
    <section className="rpt-section" data-testid="issues">
      {overBudget.map((i) => (
        <div className="rpt-notice" key={`ob-${i.message}`}>
          <div className="rpt-notice-title">本次未扫描全部文件</div>
          <div>{i.message}</div>
        </div>
      ))}
      {rows.length > 0 && (
        <>
          <h2 className="rpt-section-title">未能检查 ({String(parseErrors.length + tooLarge.length + crashes.length)})</h2>
          <p className="rpt-section-note">
            这些文件没有被完整检查，<strong>不等于</strong>没有问题
          </p>
          {rows.map((issue, index) => (
            <div className="rpt-row" key={`${issue.kind}-${String(index)}`}>
              <span className="rpt-row-file">
                {issue.file ?? '—'}
                {issue.line !== undefined ? `:${String(issue.line + 1)}` : ''}
              </span>
              <span>
                {issue.message}
                {issue.detail !== undefined && issue.detail !== '' ? (
                  <span className="rpt-detail">原始错误：{issue.detail}</span>
                ) : null}
              </span>
            </div>
          ))}
          {restCount > 0 && <button type="button" className="rpt-more">查看全部 {String(restCount + rows.length)} 条</button>}
        </>
      )}
    </section>
  );
}

function SuppressedBlock({ items }: { items: SuppressedFinding[] }): JSX.Element | null {
  if (items.length === 0) return null;
  return (
    <section className="rpt-section" data-testid="suppressed">
      <h2 className="rpt-section-title">已抑制 ({String(items.length)})</h2>
      <p className="rpt-section-note">这些位置用行内注释主动忽略，理由如下</p>
      {items.map((item) => (
        <div className="rpt-row" key={`${item.file}-${String(item.line)}-${item.ruleId}`}>
          <span className="rpt-row-file">{item.file}:{String(item.line + 1)}</span>
          <span>{ruleTitle(item.ruleId)}</span>
          <span className="rpt-reason">{item.reason}</span>
        </div>
      ))}
    </section>
  );
}

function MetaBlock({ items, onOpenFile }: { items: Finding[]; onOpenFile?: ReportViewProps['onOpenFile'] }): JSX.Element | null {
  if (items.length === 0) return null;
  return (
    <section className="rpt-section" data-testid="meta">
      <h2 className="rpt-section-title">配置提示 ({String(items.length)})</h2>
      <p className="rpt-section-note">这些提示帮你保持抑制注释有效</p>
      {items.map((item) => (
        <div className="rpt-row" key={`${item.file}-${String(item.range.line)}`}>
          <span className="rpt-sev rpt-sev--note">⚙ 提示</span>
          <button type="button" className="rpt-loc" onClick={() => onOpenFile?.(item.file, item.range.line + 1)}>
            {item.file}:{String(item.range.line + 1)}
          </button>
          <span>{item.rationale}</span>
        </div>
      ))}
    </section>
  );
}

export function Report({ findings, suppressed, packs, issues, meta, onOpenFile, onOpenDoc, shot = false }: ReportViewProps): JSX.Element {
  const security = findings.filter(isSecurity);
  const errors = security.filter((f) => f.severity === 'error');
  const warnings = security.filter((f) => f.severity === 'warning');
  const metaFindings = findings.filter((f) => f.kind === 'meta');
  const passed = security.length === 0 && metaFindings.length === 0 && issues.length === 0;
  const noFiles = meta.scannedFiles === 0;

  const group = (list: Finding[], title: string, forceExpandFirst: boolean) =>
    list.length === 0 ? null : (
      <section className="rpt-section" data-testid={`group-${title}`}>
        <h2 className="rpt-section-title">
          {title} ({String(list.length)})
        </h2>
        {list.map((finding, index) => (
          <FindingCard
            key={`${finding.file}-${String(finding.range.line)}-${finding.ruleId}`}
            finding={finding}
            expanded={!(shot && forceExpandFirst && index > 0)}
            {...(onOpenFile !== undefined ? { onOpenFile } : {})}
            {...(onOpenDoc !== undefined ? { onOpenDoc } : {})}
          />
        ))}
      </section>
    );

  return (
    <div className="rpt">
      <header className="rpt-head">
        <div>
          <h1 className="rpt-title">安全快检报告</h1>
          <p className="rpt-meta">
            {`v${meta.version} · 生成于 ${meta.scannedAt} · 扫描 ${String(meta.scannedFiles)} 个文件${
              meta.skippedFiles > 0 ? `（跳过 ${String(meta.skippedFiles)}）` : ''
            } · 用时 ${String(meta.durationMs)}ms`}
          </p>
        </div>
        {passed && <span className="rpt-pass">✓ 全部通过</span>}
      </header>

      <section className="rpt-stats" data-testid="stats">
        <div className="rpt-stat rpt-stat--error">
          <div className="rpt-stat-num">{String(errors.length)}</div>
          <div className="rpt-stat-label">个必须修</div>
        </div>
        <div className="rpt-stat rpt-stat--warning">
          <div className="rpt-stat-num">{String(warnings.length)}</div>
          <div className="rpt-stat-label">个需确认</div>
        </div>
        <div className="rpt-stat">
          <div className="rpt-stat-num">{String(suppressed.length)}</div>
          <div className="rpt-stat-label">个已抑制</div>
        </div>
      </section>

      <IssueBlock issues={issues} />

      <section className="rpt-section" data-testid="packs">
        <h2 className="rpt-section-title">规则来源</h2>
        <div className="rpt-packs">
          {packs.map((pack) => (
            <div className="rpt-pack" key={pack.id}>
              <div className="rpt-pack-name">
                {pack.title}
                <span className="rpt-badge rpt-badge--on">已启用</span>
              </div>
              <div className="rpt-pack-sub">{String(pack.rulesCount)} 条规则</div>
            </div>
          ))}
        </div>
      </section>

      {noFiles ? (
        <section className="rpt-section" data-testid="empty-nofiles">
          <div className="rpt-empty">
            <div className="rpt-empty-title">没有匹配的文件</div>
            <div className="rpt-empty-sub">支持 JS/TS、.env/JSON/YAML/脚本配置与 .github/workflows/*.yml，检查是否在项目根目录打开</div>
          </div>
        </section>
      ) : (
        <>
          {group(errors, '必须修 · Error', true)}
          {group(warnings, '需确认 · Warning', false)}
          <MetaBlock items={metaFindings} {...(onOpenFile !== undefined ? { onOpenFile } : {})} />
          <SuppressedBlock items={suppressed} />
          {passed && (
            <section className="rpt-section" data-testid="empty-pass">
              <div className="rpt-empty">
                <div className="rpt-empty-title">没有发现问题</div>
                <div className="rpt-empty-sub">扫描了 {String(meta.scannedFiles)} 个文件，{String(packs.reduce((n, p) => n + p.rulesCount, 0))} 条规则全部通过</div>
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
