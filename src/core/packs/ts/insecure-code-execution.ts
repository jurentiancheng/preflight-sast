import { isAstNode, isStaticString, rangeOf, walk } from '../../ast';
import type { RawFinding, RuleDefinition, ScanContext } from '../../types';

/**
 * 规则 5：insecure-code-execution（动态代码执行）
 *
 * 覆盖大模型在处理表达式求值、动态规则、插件加载时误用的 eval(x) / new Function(x)。
 * 仅当传入非常量表达式时报警，字面量不触发。
 */
export const insecureCodeExecution: RuleDefinition = {
  id: 'insecure-code-execution',
  severity: 'warning',
  title: '动态代码执行',
  rationale: 'eval 与 new Function 会把字符串当成可执行 JS 运行；一旦输入受到外部参数或接口响应影响，即构成任意代码执行漏洞。',
  fix: '用 JSON.parse、策略映射表或白名单表达式解析器替代 eval / new Function。',
  docUrl: 'docs/rules/insecure-code-execution.md',
  scan(ctx: ScanContext): RawFinding[] {
    const findings: RawFinding[] = [];
    if (ctx.ast === null) return findings;

    walk(ctx.ast, (node) => {
      if (node.type === 'CallExpression' && isAstNode(node.callee) && node.callee.type === 'Identifier' && node.callee.name === 'eval') {
        if (!Array.isArray(node.arguments) || node.arguments.length === 0 || isStaticString(node.arguments[0])) return;
        const raw = node.start !== null && node.end !== null ? ctx.text.slice(node.start, node.end) : 'eval';
        findings.push({
          ruleId: insecureCodeExecution.id,
          range: rangeOf(node),
          rawSnippet: raw,
          rawContext: 'eval',
        });
        return;
      }

      if (node.type === 'NewExpression' && isAstNode(node.callee) && node.callee.type === 'Identifier' && node.callee.name === 'Function') {
        if (!Array.isArray(node.arguments) || node.arguments.length === 0) return;
        if (node.arguments.every((arg) => isStaticString(arg))) return;
        const raw = node.start !== null && node.end !== null ? ctx.text.slice(node.start, node.end) : 'new Function';
        findings.push({
          ruleId: insecureCodeExecution.id,
          range: rangeOf(node),
          rawSnippet: raw,
          rawContext: 'new Function',
        });
      }
    });

    return findings;
  },
};
