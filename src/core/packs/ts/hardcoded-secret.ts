import { isAstNode, literalText, memberPropertyName, propertyKeyName, rangeOf, walk, type AstNode } from '../../ast';
import { redactSecret } from '../../redact';
import { classifyNamedSecret, classifySecretValue } from '../../secret-patterns';
import type { RawFinding, RuleDefinition, ScanContext } from '../../types';

/** 提取变量赋值 / 对象属性上下文中的敏感键名（仅限直接字面量赋初值，不误伤拼接表达式） */
function contextPairs(ast: AstNode): { keyName: string; valueNode: AstNode; text: string }[] {
  const out: { keyName: string; valueNode: AstNode; text: string }[] = [];
  walk(ast, (node) => {
    if (node.type === 'VariableDeclarator' && isAstNode(node.id) && node.id.type === 'Identifier' && typeof node.id.name === 'string') {
      const text = literalText(node.init);
      if (text !== null && isAstNode(node.init)) {
        out.push({ keyName: node.id.name, valueNode: node.init, text });
      }
      return;
    }

    if (node.type === 'ObjectProperty') {
      const keyName = propertyKeyName(node);
      const text = literalText(node.value);
      if (keyName !== null && text !== null && isAstNode(node.value)) {
        out.push({ keyName, valueNode: node.value, text });
      }
      return;
    }

    if (node.type === 'AssignmentExpression' && node.operator === '=' && isAstNode(node.left)) {
      const keyName =
        node.left.type === 'Identifier' && typeof node.left.name === 'string'
          ? node.left.name
          : memberPropertyName(node.left);
      const text = literalText(node.right);
      if (keyName !== null && text !== null && isAstNode(node.right)) {
        out.push({ keyName, valueNode: node.right, text });
      }
    }
  });
  return out;
}

export const hardcodedSecret: RuleDefinition = {
  id: 'hardcoded-secret',
  severity: 'error',
  title: '硬编码密钥',
  rationale: '任何能读到仓库的人（含 fork、CI 日志、备份）都拿到了这把钥匙；在吊销前它一直是有效凭证。',
  fix: '改为从环境变量或 secrets 注入（如 process.env.X）；若已提交过，立即在服务商控制台吊销并轮换——删掉代码不等于作废。',
  docUrl: 'docs/rules/hardcoded-secret.md',
  redact: redactSecret,
  scan(ctx: ScanContext): RawFinding[] {
    const findings: RawFinding[] = [];
    if (!isAstNode(ctx.ast)) return findings; // 未解析 = 未检查，由 scanner 出 parse-error，不在这里假装没问题

    const seen = new Set<string>();
    const pushFinding = (node: AstNode, text: string, kind: string): void => {
      const key = `${String(node.start)}:${String(node.end)}`;
      if (seen.has(key)) return;
      seen.add(key);
      const raw = node.start !== null && node.end !== null ? ctx.text.slice(node.start, node.end) : text;
      findings.push({
        ruleId: hardcodedSecret.id,
        range: rangeOf(node),
        rawSnippet: raw,
        match: text,
        rawContext: kind,
      });
    };

    // 1) 上下文敏感键名（抓大模型生成的服务器密码、DB 密码、短密码、API Secret 等）
    for (const { keyName, valueNode, text } of contextPairs(ctx.ast)) {
      const kind = classifyNamedSecret(keyName, text);
      if (kind !== null) pushFinding(valueNode, text, kind);
    }

    // 2) 全量字符串字面量特征匹配（AI Token / 云密钥 / 私钥 / 含账密连接串 / 高熵串）
    walk(ctx.ast, (node) => {
      const text = literalText(node);
      if (text === null) return;
      const kind = classifySecretValue(text);
      if (kind !== null) pushFinding(node, text, kind);
    });

    return findings;
  },
};
