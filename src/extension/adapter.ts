import type { DiagnosticSpec } from './diagnostic-builder';

/**
 * DiagnosticSpec → vscode.Diagnostic。
 *
 * vscode API 以**依赖注入**形式传入：这样单测能用最小替身跑通"构造 + 字段赋值"，
 * 不用起 VS Code 宿主；同时 `src/core` 与 `src/report` 仍然零 vscode 依赖。
 */

export interface RangeLike {
  start: { line: number; character: number };
  end: { line: number; character: number };
}
export interface LocationLike {
  uri: unknown;
  range: RangeLike;
}
export interface DiagnosticLike {
  range: RangeLike;
  message: string;
  severity: number;
  /** 放宽为 unknown：vscode 的 `code` 可以是 string | number | {value,target} */
  code?: unknown;
  codeDescription?: { href: unknown };
  source?: string;
  relatedInformation?: unknown[];
}

export interface VscodeApiLike {
  Range: new (sl: number, sc: number, el: number, ec: number) => RangeLike;
  Diagnostic: new (range: RangeLike, message: string, severity: number) => DiagnosticLike;
  DiagnosticSeverity: { Error: number; Warning: number };
  DiagnosticRelatedInformation: new (location: LocationLike, message: string) => unknown;
  Location: new (uri: unknown, range: RangeLike) => LocationLike;
  Uri: { file(path: string): unknown };
}

export interface UriResolvers {
  file?: (rel: string) => unknown;
  doc?: (rel: string) => unknown;
}

export function createDiagnosticFactory(api: VscodeApiLike, resolvers?: UriResolvers): (spec: DiagnosticSpec) => DiagnosticLike {
  const resolveFile = resolvers?.file ?? ((p: string) => api.Uri.file(p));
  const resolveDoc = resolvers?.doc ?? ((p: string) => api.Uri.file(p));
  return (spec) => {
    const range = new api.Range(
      spec.range.start.line,
      spec.range.start.character,
      spec.range.end.line,
      spec.range.end.character,
    );
    const severity = spec.severity === 'error' ? api.DiagnosticSeverity.Error : api.DiagnosticSeverity.Warning;
    const diagnostic = new api.Diagnostic(range, spec.message, severity);
    diagnostic.code = spec.code;
    diagnostic.codeDescription = { href: resolveDoc(spec.codeDescriptionHref) };
    diagnostic.source = 'sast';
    if (spec.related.length > 0) {
      diagnostic.relatedInformation = spec.related.map(
        (item) =>
          new api.DiagnosticRelatedInformation(
            new api.Location(
              resolveFile(item.file),
              new api.Range(item.range.start.line, item.range.start.character, item.range.end.line, item.range.end.character),
            ),
            spec.message,
          ),
      );
    }
    return diagnostic;
  };
}
