import { isAstNode, memberPropertyName, propertyKeyName, rangeOf, walk, type AstNode } from '../../ast';
import { SENSITIVE_KEY_RE } from '../../secret-patterns';
import type { RawFinding, RuleDefinition, ScanContext } from '../../types';

/**
 * 规则：secret-in-logs（凭据写入日志）
 *
 * 大模型加的调试输出经常把 Token / 密码 / Authorization 头直接打到 stdout 或日志平台，
 * 日志的可见范围通常比仓库大得多（CI 日志、容器日志、集中式日志平台、工单截图）。
 * 只认「参数本身是敏感值」的调用，`console.log(user)` 这类整体对象不报，控制噪声。
 */

const LOGGER_OBJECT = /^(?:console|logger|log|winston|pino|bunyan|signale)$/i;
const LOG_METHODS = new Set(['log', 'info', 'warn', 'error', 'debug', 'trace', 'verbose', 'fatal', 'http']);

/** 以 password / token / secret / authorization 结尾的标识符或属性名 */
const SENSITIVE_NAME_RE =
  /(?:password|passwd|passphrase|pwd|secret|token|credential|credentials|authorization|cookie|privatekey|apikey|accesskey|secretkey|sessionid|jwt)$/i;

function isSecretName(name: string): boolean {
  return SENSITIVE_NAME_RE.test(name.replace(/[_-]/g, '')) || SENSITIVE_KEY_RE.test(name);
}

/** 找出参数里指向敏感值的那个子节点（模板串 / 对象简写 / 成员访问都算） */
function secretRef(node: unknown): AstNode | null {
  if (!isAstNode(node)) return null;

  if (node.type === 'Identifier' && typeof node.name === 'string' && isSecretName(node.name)) return node;

  if (node.type === 'MemberExpression') {
    const prop = memberPropertyName(node);
    return prop !== null && isSecretName(prop) ? node : null;
  }

  if (node.type === 'ObjectExpression') {
    for (const prop of Array.isArray(node.properties) ? node.properties : []) {
      if (!isAstNode(prop) || prop.type !== 'ObjectProperty') continue;
      const key = propertyKeyName(prop);
      if (key !== null && isSecretName(key)) return prop;
    }
    return null;
  }

  if (node.type === 'TemplateLiteral') {
    for (const expr of Array.isArray(node.expressions) ? node.expressions : []) {
      const hit = secretRef(expr);
      if (hit !== null) return hit;
    }
  }

  return null;
}

export const secretInLogs: RuleDefinition = {
  id: 'secret-in-logs',
  severity: 'warning',
  title: '凭据写入日志',
  rationale:
    '日志会被 CI、容器运行时和日志平台长期留存，权限往往比代码仓库宽得多；写进去的 Token 与密码等于对运维、外包和任何能看日志的人公开。',
  fix: '删除这行调试输出；确需记录时只打印标识符（如用户 ID、Token 前缀），或先做掩码。',
  docUrl: 'docs/rules/secret-in-logs.md',
  scan(ctx: ScanContext): RawFinding[] {
    const findings: RawFinding[] = [];
    if (!isAstNode(ctx.ast)) return findings;

    walk(ctx.ast, (node) => {
      if (node.type !== 'CallExpression' || !isAstNode(node.callee) || !Array.isArray(node.arguments)) return;
      if (node.callee.type !== 'MemberExpression' || !isAstNode(node.callee.object)) return;

      const obj = node.callee.object;
      if (obj.type !== 'Identifier' || typeof obj.name !== 'string' || !LOGGER_OBJECT.test(obj.name)) return;

      const method = memberPropertyName(node.callee);
      if (method === null || !LOG_METHODS.has(method)) return;

      for (const arg of node.arguments) {
        const hit = secretRef(arg);
        if (hit === null) continue;
        const raw = hit.start !== null && hit.end !== null ? ctx.text.slice(hit.start, hit.end) : '';
        findings.push({
          ruleId: secretInLogs.id,
          range: rangeOf(hit),
          rawSnippet: raw.slice(0, 160),
          rawContext: `${obj.name}.${method}`,
        });
        break;
      }
    });

    return findings;
  },
};
