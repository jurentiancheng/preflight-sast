/**
 * 唯一契约（PRD §8 v1.2）——core / report / webview / cli 共用。
 * 本文件不 import 任何运行时模块，保证零依赖。
 *
 * Range 语义（与 vscode.Range 一致，避免转换期 off-by-one）：
 *   line / endLine          —— 0 基
 *   character / endCharacter —— 0 基
 *   报告页展示时才 +1，引擎与测试一律用 0 基。
 */

export type Severity = 'error' | 'warning';
export type FindingKind = 'security' | 'meta';

export interface Range {
  line: number;
  character: number;
  endLine: number;
  endCharacter: number;
}

export interface RawFinding {
  ruleId: string;
  range: Range;
  rawSnippet: string;
  rawContext?: string;
  /** 内部字段（不对外序列化）：命中的原文（如密钥本身），供脱敏时精确替换 */
  match?: string;
  /** 折叠后其余命中的位置（N-1 条），诊断挂 relatedInformation 用 */
  related?: Range[];
  /** 折叠前的命中总数（>1 才折叠） */
  collapsedCount?: number;
}

export interface Finding {
  ruleId: string;
  severity: Severity;
  /** 默认 security；invalid-suppression 等元诊断标 meta，不计入命中统计（PRD v1.1） */
  kind?: FindingKind;
  file: string;
  range: Range;
  /** 已脱敏（PRD §10） */
  snippet: string;
  /** 后果句：陈述 + 条件，禁「可能存在…风险」（PRD §12） */
  rationale: string;
  fix: string;
  docUrl: string;
  /** 折叠后其余命中位置（PRD §11） */
  related?: Range[];
}

/** 扫描异常（PRD v1.2 §8）——「未检查」必须可见，禁静默跳过 */
export type IssueKind = 'parse-error' | 'too-large' | 'over-budget' | 'pack-crash';

export interface ReportIssue {
  kind: IssueKind;
  /** 面向用户：纯中文、≤30 字、不含文件名（PRD v1.5 §8） */
  message: string;
  /** 原始技术信息（如解析器英文报错）：只进报告折叠小字与日志，**不进主文案** */
  detail?: string;
  file?: string;
  packId?: string;
  /** 0 基行号，便于直接跳转 */
  line?: number;
}

export interface RulesetManifest {
  id: string;
  version: string;
  tier: 'free' | 'pro';
  /** 离线签名 license 串，v1 不用（PRD §14） */
  license?: string;
  rules: string[];
}

export interface ReportPack {
  id: string;
  title: string;
  rulesCount: number;
  installed: boolean;
}

export interface ReportMeta {
  scannedFiles: number;
  /** 统计条分母「扫描 N（跳过 M）」 */
  skippedFiles: number;
  scannedAt: string;
  durationMs: number;
  version: string;
}

export interface ReportProps {
  /** 活跃命中（安全 + 元诊断）；**已抑制的不在这里**（PRD v1.4） */
  findings: Finding[];
  /** 被行内注释主动忽略的命中，单独渲染"已抑制"区，不进统计条 */
  suppressed: SuppressedFinding[];
  packs: ReportPack[];
  issues: ReportIssue[];
  meta: ReportMeta;
}

/** 单次扫描结果（core → 适配层） */
export interface ScanResult {
  findings: RawFinding[];
  issues: ReportIssue[];
  scannedFiles: number;
  skippedFiles: number;
}

/** 被行内注释主动忽略的命中（报告「已抑制」区块的数据源） */
export interface SuppressedFinding {
  ruleId: string;
  file: string;
  /** 命中行（0 基） */
  line: number;
  /** 用户写的理由（保证可审计） */
  reason: string;
}

/** scan + 抑制 + 折叠 之后的完整分析结果 */
export interface AnalysisResult extends ScanResult {
  suppressed: SuppressedFinding[];
}

/* ---------- 规则包契约（PRD §3-1：文件类型 → 规则包 注册表） ---------- */

export interface ScanContext {
  file: string;
  text: string;
  /** 解析失败时为 null；规则必须**跳过**而不是当作「没问题」（PRD v1.2） */
  ast: unknown;
}

export interface RuleDefinition {
  id: string;
  severity: Severity;
  /** 中文名（用户可见；报告分组与折叠文案用） */
  title: string;
  rationale: string;
  fix: string;
  docUrl: string;
  /** 证据脱敏（PRD §10 P0）；缺省为原文 */
  redact?: (raw: string, match: string) => string;
  scan(ctx: ScanContext): RawFinding[];
}

export interface RulePack {
  id: string;
  title: string;
  /** 命中即由该包处理 */
  matches(file: string): boolean;
  /** 是否需要 AST：决定解析失败是否产生 parse-error */
  needsAst: boolean;
  rules: RuleDefinition[];
}
