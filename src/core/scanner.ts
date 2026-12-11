import { parseTsx, type AstNode } from './ast';
import { packsFor } from './packs';
import type { RawFinding, ReportIssue, ScanContext, ScanResult } from './types';

/** 单文件上限（PRD §7）：超过则不解析，记 too-large，绝不当"没问题" */
export const MAX_FILE_BYTES = 1024 * 1024;

/**
 * 扫描一段文本（纯函数、零 IO、零 vscode）——CLI 与扩展共用同一条路径。
 * 「未检查」与「已检查且无问题」在这里就必须可区分（PRD v1.2）：解析失败 → issues[]。
 */
export function scanText(file: string, text: string): ScanResult {
  const issues: ReportIssue[] = [];
  const findings: RawFinding[] = [];

  if (Buffer.byteLength(text, 'utf8') > MAX_FILE_BYTES) {
    return {
      findings,
      issues: [{ kind: 'too-large', message: '文件超过 1 MB，已跳过', file }],
      scannedFiles: 0,
      skippedFiles: 1,
    };
  }

  const packs = packsFor(file);
  if (packs.length === 0) {
    return { findings, issues, scannedFiles: 0, skippedFiles: 0 };
  }

  const needsAst = packs.some((pack) => pack.needsAst);
  let ast: AstNode | null = null;
  if (needsAst) {
    const parsed = parseTsx(text);
    if (parsed.ok) {
      ast = parsed.ast;
    } else {
      issues.push({
        kind: 'parse-error',
        file,
        line: parsed.line - 1,
        // 主文案纯中文（@pixel §3.6 定稿）；英文原文进 detail，只显示在折叠小字与日志里
        message: `第 ${String(parsed.line)} 行语法错误，无法解析该文件`,
        detail: parsed.message,
      });
    }
  }

  for (const pack of packs) {
    if (pack.needsAst && ast === null) continue; // 未检查 ≠ 无问题
    try {
      const ctx: ScanContext = { file, text, ast };
      for (const rule of pack.rules) {
        findings.push(...rule.scan(ctx));
      }
    } catch (error) {
      issues.push({
        kind: 'pack-crash',
        packId: pack.id,
        file,
        message: `${pack.title} 执行失败，该包结果不完整：${(error as Error).message}`,
      });
    }
  }

  return { findings, issues, scannedFiles: 1, skippedFiles: 0 };
}
