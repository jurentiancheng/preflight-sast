import { isAstNode, isStaticString, memberPropertyName, propertyKeyName, rangeOf, walk, type AstNode } from '../../ast';
import type { RawFinding, RuleDefinition, ScanContext } from '../../types';

/**
 * 规则 2：unsafe-html-injection（PRD §4.2）
 *
 * 只看语法层：值是**字符串字面量**（含无插值模板串）就放行，其余一律报。
 * 覆盖：dangerouslySetInnerHTML / innerHTML / insertAdjacentHTML / document.write(ln)。
 */

const API_JSX = 'dangerouslySetInnerHTML';
const API_DOM = 'innerHTML';

function findProperty(obj: AstNode, name: string): AstNode | null {
  const props = obj.properties;
  if (!Array.isArray(props)) return null;
  for (const prop of props) {
    if (!isAstNode(prop) || prop.type !== 'ObjectProperty') continue;
    if (propertyKeyName(prop) === name) {
      return isAstNode(prop.value) ? prop.value : null;
    }
  }
  return null;
}

function jsxValueIsSafe(valueNode: unknown): boolean {
  if (!isAstNode(valueNode)) return false;
  if (valueNode.type !== 'ObjectExpression') return false;
  const html = findProperty(valueNode, '__html');
  if (html === null) return true;
  return isStaticString(html);
}

function report(ctx: ScanContext, node: AstNode, api: string, findings: RawFinding[]): void {
  const raw = node.start !== null && node.end !== null ? ctx.text.slice(node.start, node.end) : api;
  findings.push({
    ruleId: 'unsafe-html-injection',
    range: rangeOf(node),
    rawSnippet: raw,
    match: api,
    rawContext: api,
  });
}

export const unsafeHtmlInjection: RuleDefinition = {
  id: 'unsafe-html-injection',
  severity: 'warning',
  title: 'HTML 注入',
  rationale:
    '只要这个值能被 URL 参数、接口返回或用户输入影响，攻击者就能在你的页面里执行任意 JS——窃取登录态、篡改页面、以受害者身份操作。',
  fix: '改为文本插值（React 默认转义），需要富文本时改用组件渲染；确需渲染 HTML，用 DOMPurify 白名单净化后再插入。',
  docUrl: 'docs/rules/unsafe-html-injection.md',
  scan(ctx: ScanContext): RawFinding[] {
    const findings: RawFinding[] = [];
    if (ctx.ast === null) return findings;

    walk(ctx.ast, (node) => {
      // 形态 A：JSX 属性 <div dangerouslySetInnerHTML={{ __html: X }} />
      if (node.type === 'JSXAttribute') {
        const name = node.name;
        if (!isAstNode(name) || name.type !== 'JSXIdentifier' || name.name !== API_JSX) return;
        const value = node.value;
        const inner = isAstNode(value) && value.type === 'JSXExpressionContainer' ? value.expression : value;
        if (jsxValueIsSafe(inner)) return;
        report(ctx, node, API_JSX, findings);
        return;
      }

      // 形态 B：展开对象 <div {...{ dangerouslySetInnerHTML: {...} }} />（字面量对象放行）
      if (node.type === 'JSXSpreadAttribute') {
        const arg = node.argument;
        if (!isAstNode(arg) || arg.type !== 'ObjectExpression') return;
        const dsih = findProperty(arg, API_JSX);
        if (dsih === null || jsxValueIsSafe(dsih)) return;
        report(ctx, node, API_JSX, findings);
        return;
      }

      // 形态 C：el.innerHTML = X / el.innerHTML += X
      if (node.type === 'AssignmentExpression') {
        if (node.operator !== '=' && node.operator !== '+=') return;
        if (!isAstNode(node.left) || memberPropertyName(node.left) !== API_DOM) return;
        if (isStaticString(node.right)) return;
        report(ctx, node.left, API_DOM, findings);
        return;
      }

      // 形态 D：el.insertAdjacentHTML(pos, X) / document.write(X) / document.writeln(X)
      if (node.type === 'CallExpression' && isAstNode(node.callee) && Array.isArray(node.arguments)) {
        const calleeProp = memberPropertyName(node.callee);
        if (calleeProp === 'insertAdjacentHTML' && node.arguments.length >= 2) {
          if (!isStaticString(node.arguments[1])) {
            report(ctx, node, 'insertAdjacentHTML', findings);
          }
          return;
        }
        if (
          (calleeProp === 'write' || calleeProp === 'writeln') &&
          node.callee.type === 'MemberExpression' &&
          isAstNode(node.callee.object) &&
          node.callee.object.type === 'Identifier' &&
          node.callee.object.name === 'document' &&
          node.arguments.length >= 1 &&
          !isStaticString(node.arguments[0])
        ) {
          report(ctx, node, `document.${calleeProp}`, findings);
        }
      }
    });

    return findings;
  },
};
