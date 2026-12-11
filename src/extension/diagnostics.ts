import type { DiagnosticLike, UriResolvers, VscodeApiLike } from './adapter';
import { createDiagnosticFactory } from './adapter';
import type { DiagnosticSpec } from './diagnostic-builder';

export interface CollectionLike {
  set(uri: unknown, diagnostics: DiagnosticLike[]): void;
  delete(uri: unknown): void;
  clear(): void;
  dispose(): void;
}

/**
 * 把一批 spec 按文件发布到 DiagnosticCollection。
 * 关键：**只更新本次涉及的文件**（delete 旧集合再 set），否则旧告警会永远留在面板里。
 */
export function publishDiagnostics(
  api: VscodeApiLike,
  collection: CollectionLike,
  specs: DiagnosticSpec[],
  touchedFiles: string[],
  resolvers?: UriResolvers,
): void {
  const factory = createDiagnosticFactory(api, resolvers);
  const resolveFile = resolvers?.file ?? ((p: string) => api.Uri.file(p));
  const byFile = new Map<string, DiagnosticSpec[]>();
  for (const spec of specs) {
    const list = byFile.get(spec.file);
    if (list === undefined) byFile.set(spec.file, [spec]);
    else list.push(spec);
  }
  for (const file of touchedFiles) {
    collection.set(resolveFile(file), (byFile.get(file) ?? []).map(factory));
  }
}
