import { isAstNode, isStaticString, memberPropertyName, propertyKeyName, rangeOf, walk, type AstNode } from '../../ast';
import type { RawFinding, RuleDefinition, ScanContext } from '../../types';

/**
 * 规则 4：command-injection（命令注入）
 *
 * 覆盖大模型写脚本 / CLI / 后端接口时高频引入的 shell 命令注入：
 *   1. exec(cmd) / execSync(cmd) 首参不是静态字符串字面量
 *   2. spawn / spawnSync / execFile / execFileSync 显式开启 { shell: true } 且命令或参数非常量
 */

const SHELL_EXEC_APIS = new Set(['exec', 'execSync']);
const SPAWN_APIS = new Set(['spawn', 'spawnSync', 'execFile', 'execFileSync']);

function calleeShortName(callee: AstNode): string | null {
  if (callee.type === 'Identifier' && typeof callee.name === 'string') return callee.name;
  return memberPropertyName(callee);
}

/** 仅认 child_process 常见调用对象或直接解构导入（排除 regExp.exec(str)） */
function isLikelyProcessExec(callee: AstNode, args: unknown[]): boolean {
  if (callee.type === 'Identifier') return true;
  if (callee.type !== 'MemberExpression' || !isAstNode(callee.object)) return false;
  // child_process.exec / cp.execSync / nodeChildProcess.exec
  if (callee.object.type === 'Identifier' && typeof callee.object.name === 'string') {
    const obj = callee.object.name;
    // 排除正则对象变量 regex.exec(input) / re.exec(text)
    if (/(?:re|reg|regex|regexp|pattern|matcher)$/i.test(obj) && args.length === 1) return false;
    return true;
  }
  return false;
}

function hasShellTrue(arg: unknown): boolean {
  if (!isAstNode(arg) || arg.type !== 'ObjectExpression' || !Array.isArray(arg.properties)) return false;
  for (const prop of arg.properties) {
    if (!isAstNode(prop) || prop.type !== 'ObjectProperty') continue;
    if (propertyKeyName(prop) === 'shell' && isAstNode(prop.value) && prop.value.type === 'BooleanLiteral') {
      return prop.value.value === true;
    }
  }
  return false;
}

function arrayHasDynamicElement(node: unknown): boolean {
  if (!isAstNode(node) || node.type !== 'ArrayExpression' || !Array.isArray(node.elements)) return true;
  return node.elements.some((el) => !isStaticString(el));
}

export const commandInjection: RuleDefinition = {
  id: 'command-injection',
  severity: 'error',
  title: '命令注入',
  rationale: '将外部输入或变量拼入 Shell 命令后，攻击者只需注入分号、管道符或反引号即可在宿主机执行任意系统命令。',
  fix: '改用 execFile / spawn（保持 shell: false）并将命令与参数拆分为数组传入；避免把变量拼进 Shell 字符串。',
  docUrl: 'docs/rules/command-injection.md',
  scan(ctx: ScanContext): RawFinding[] {
    const findings: RawFinding[] = [];
    if (ctx.ast === null) return findings;

    walk(ctx.ast, (node) => {
      if (node.type !== 'CallExpression' || !isAstNode(node.callee) || !Array.isArray(node.arguments)) return;
      const name = calleeShortName(node.callee);
      if (name === null) return;

      // 1) exec(cmd) / execSync(cmd)
      if (SHELL_EXEC_APIS.has(name) && node.arguments.length >= 1) {
        if (name === 'exec' && !isLikelyProcessExec(node.callee, node.arguments)) return;
        const cmdArg = node.arguments[0];
        if (!isStaticString(cmdArg)) {
          const raw = node.start !== null && node.end !== null ? ctx.text.slice(node.start, node.end) : name;
          findings.push({
            ruleId: commandInjection.id,
            range: rangeOf(node),
            rawSnippet: raw,
            rawContext: name,
          });
        }
        return;
      }

      // 2) spawn / execFile(..., { shell: true })
      if (SPAWN_APIS.has(name) && node.arguments.length >= 2) {
        const lastArg = node.arguments[node.arguments.length - 1];
        const maybeOpts = node.arguments.length >= 3 ? node.arguments[2] : lastArg;
        if (!hasShellTrue(maybeOpts) && !hasShellTrue(lastArg)) return;
        const cmdDynamic = !isStaticString(node.arguments[0]);
        const argsDynamic = node.arguments.length >= 2 && node.arguments[1] !== maybeOpts && arrayHasDynamicElement(node.arguments[1]);
        if (cmdDynamic || argsDynamic) {
          const raw = node.start !== null && node.end !== null ? ctx.text.slice(node.start, node.end) : name;
          findings.push({
            ruleId: commandInjection.id,
            range: rangeOf(node),
            rawSnippet: raw,
            rawContext: `${name} (shell: true)`,
          });
        }
      }
    });

    return findings;
  },
};
