import { isAstNode, memberPropertyName, rangeOf, walk } from '../../ast';
import type { RawFinding, RuleDefinition, ScanContext } from '../../types';

/**
 * 规则：sql-injection（SQL 注入）
 *
 * 大模型写 CRUD 时最顺手的写法就是把变量插进模板串：`db.query(`... WHERE id = ${id}`)`。
 * 参数化查询是唯一正解，这里只抓「SQL 语句里混进了非字面量」的调用。
 *
 * 判据：被调方法属于常见查询入口；实参不是纯字面量；且静态部分含有 SQL 关键字。
 * 三个条件同时满足才报，避免把 querySelector / array.find 之类的重名方法算进来。
 */

const SQL_CALLS = new Set(['query', 'execute', 'raw', '$queryRaw', '$executeRaw']);
const UNSAFE_CALLS = new Set(['$queryRawUnsafe', '$executeRawUnsafe', 'queryRawUnsafe', 'executeRawUnsafe']);
const SQL_KEYWORDS = /\b(?:select|insert|update|delete|from|where|values|join|order\s+by|group\s+by|limit|into|set)\b/i;

/** 纯字面量拼接（'a' + 'b'）仍然是常量，不算注入 */
function isFullyConstant(node: unknown): boolean {
  if (!isAstNode(node)) return false;
  if (node.type === 'StringLiteral' || node.type === 'NumericLiteral') return true;
  if (node.type === 'TemplateLiteral') return Array.isArray(node.expressions) && node.expressions.length === 0;
  if (node.type === 'BinaryExpression' && node.operator === '+') {
    return isFullyConstant(node.left) && isFullyConstant(node.right);
  }
  return false;
}

/** 收集语句里的静态文本片段（模板串的 quasis + 字符串字面量） */
function staticText(node: unknown): string {
  const parts: string[] = [];
  walk(node, (n) => {
    if (n.type === 'StringLiteral' && typeof n.value === 'string') parts.push(n.value);
    if (n.type === 'TemplateElement') {
      const value = n.value;
      if (typeof value === 'object' && value !== null && typeof (value as { cooked?: unknown }).cooked === 'string') {
        parts.push((value as { cooked: string }).cooked);
      }
    }
  });
  return parts.join(' ');
}

export const sqlInjection: RuleDefinition = {
  id: 'sql-injection',
  severity: 'error',
  title: 'SQL 注入',
  rationale:
    'SQL 语句里拼进的变量只要来自请求参数、URL 或接口返回，攻击者就能改写查询条件，读出整张表甚至用堆叠语句改库。',
  fix: '改用参数化查询（占位符 + 参数数组，如 db.query("... WHERE id = ?", [id])）；动态表名/排序字段走白名单映射，不要拼接。',
  docUrl: 'docs/rules/sql-injection.md',
  scan(ctx: ScanContext): RawFinding[] {
    const findings: RawFinding[] = [];
    if (!isAstNode(ctx.ast)) return findings;

    walk(ctx.ast, (node) => {
      if (node.type !== 'CallExpression' || !isAstNode(node.callee) || !Array.isArray(node.arguments)) return;
      if (node.callee.type !== 'MemberExpression') return;
      const method = memberPropertyName(node.callee);
      if (method === null || node.arguments.length === 0) return;

      const sqlArg = node.arguments[0];
      if (isFullyConstant(sqlArg)) return;

      const unsafeByName = UNSAFE_CALLS.has(method);
      if (!unsafeByName) {
        if (!SQL_CALLS.has(method)) return;
        if (!SQL_KEYWORDS.test(staticText(sqlArg))) return;
      }

      const raw = node.start !== null && node.end !== null ? ctx.text.slice(node.start, node.end) : method;
      findings.push({
        ruleId: sqlInjection.id,
        range: rangeOf(node),
        rawSnippet: raw.slice(0, 200),
        rawContext: method,
      });
    });

    return findings;
  },
};
