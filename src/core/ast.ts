import { parse } from '@babel/parser';
import type { Range } from './types';

/** 最小 AST 视图：只用得到 type / start / end / loc，不引 @babel/types（省依赖） */
export interface AstNode {
  type: string;
  start: number | null;
  end: number | null;
  loc?: {
    start: { line: number; column: number };
    end: { line: number; column: number };
  } | null;
  [key: string]: unknown;
}

export type ParseResult =
  | { ok: true; ast: AstNode }
  | { ok: false; line: number; column: number; message: string };

const SKIP_KEYS = new Set(['loc', 'leadingComments', 'trailingComments', 'innerComments', 'comments', 'tokens']);

export function isAstNode(value: unknown): value is AstNode {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { type?: unknown }).type === 'string' &&
    'start' in (value as object)
  );
}

/** 解析 JS/TS/JSX/TSX（自动识别 ESM / CommonJS + 装饰器） */
export function parseTsx(text: string): ParseResult {
  try {
    const ast = parse(text, {
      sourceType: 'unambiguous',
      allowReturnOutsideFunction: true,
      plugins: ['typescript', 'jsx', 'decorators-legacy'],
    }) as unknown;
    if (!isAstNode(ast)) {
      return { ok: false, line: 1, column: 0, message: '解析结果不是 AST 节点' };
    }
    return { ok: true, ast };
  } catch (error) {
    const e = error as { loc?: { line?: number; column?: number }; message?: string };
    return {
      ok: false,
      line: e.loc?.line ?? 1,
      column: e.loc?.column ?? 0,
      message: e.message ?? '解析失败',
    };
  }
}

/** 提取静态字符串字面量内容（不含引号）；无插值模板串也视为字面量 */
export function literalText(node: unknown): string | null {
  if (!isAstNode(node)) return null;
  if (node.type === 'StringLiteral' && typeof node.value === 'string') return node.value;
  if (node.type === 'TemplateLiteral') {
    const expressions = node.expressions;
    const quasis = node.quasis;
    if (Array.isArray(expressions) && expressions.length === 0 && Array.isArray(quasis) && quasis.length === 1) {
      const q = quasis[0];
      if (isAstNode(q) && typeof q.value === 'object' && q.value !== null) {
        const cooked = (q.value as { cooked?: unknown }).cooked;
        if (typeof cooked === 'string') return cooked;
      }
    }
  }
  return null;
}

export function isStaticString(node: unknown): boolean {
  return literalText(node) !== null;
}

export function propertyKeyName(prop: AstNode): string | null {
  const key = prop.key;
  if (!isAstNode(key)) return null;
  if (key.type === 'Identifier' && typeof key.name === 'string') return key.name;
  if (key.type === 'StringLiteral' && typeof key.value === 'string') return key.value;
  return null;
}

export function memberPropertyName(node: AstNode): string | null {
  if (node.type !== 'MemberExpression') return null;
  const prop = node.property;
  if (isAstNode(prop) && prop.type === 'Identifier' && typeof prop.name === 'string') return prop.name;
  if (isAstNode(prop) && prop.type === 'StringLiteral' && typeof prop.value === 'string') return prop.value;
  return null;
}

/** 通用深度优先遍历：不依赖 @babel/traverse（省 300KB） */
export function walk(node: unknown, visit: (n: AstNode) => void): void {
  if (node === null || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    for (const child of node) walk(child, visit);
    return;
  }
  const n = node as Record<string, unknown>;
  if (isAstNode(n)) visit(n);
  for (const key of Object.keys(n)) {
    if (SKIP_KEYS.has(key)) continue;
    walk(n[key], visit);
  }
}

/** babel loc（行 1 基 / 列 0 基）→ 我们的 Range（行 0 基 / 列 0 基） */
export function rangeOf(node: AstNode): Range {
  const loc = node.loc;
  if (loc == null) {
    return { line: 0, character: 0, endLine: 0, endCharacter: 0 };
  }
  return {
    line: loc.start.line - 1,
    character: loc.start.column,
    endLine: loc.end.line - 1,
    endCharacter: loc.end.column,
  };
}
