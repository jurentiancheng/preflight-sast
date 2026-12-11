import { isAstNode, literalText, memberPropertyName, propertyKeyName, rangeOf, walk, type AstNode } from '../../ast';
import { SENSITIVE_KEY_RE } from '../../secret-patterns';
import type { RawFinding, RuleDefinition, ScanContext } from '../../types';

/**
 * 规则：weak-crypto（可预测随机数与弱摘要）
 *
 * 大模型生成「生成邀请码 / 重置密码 / 会话 ID」时最常写 `Math.random().toString(36)`，
 * 以及用 md5 / sha1 存密码。两者都是可被离线爆破的假加密。
 *
 * 三个判据都挂在上下文上（变量名 / 同一行是否出现 password），宁可漏报也不刷屏。
 */

/** 用随机数当凭据的变量名：token / otp / salt / iv / uuid … */
const RANDOM_TARGET_RE =
  /(?:token|secret|session|otp|nonce|salt|uuid|verif|reset|csrf|signature|code)$/i;

const WEAK_HASH_CALLS = new Set(['createHash', 'createHmac']);
const WEAK_HASH_ALGS = new Set(['md5', 'sha1']);
const PASSWORDISH = /pass(?:word|wd)?|secret|credential/i;

function isRandomTarget(name: string): boolean {
  const normalized = name.replace(/[_-]/g, '');
  return RANDOM_TARGET_RE.test(normalized) || SENSITIVE_KEY_RE.test(name);
}

/** 子树里是否调用了 Math.random() */
function hasMathRandom(node: unknown): AstNode | null {
  let hit: AstNode | null = null;
  walk(node, (n) => {
    if (hit !== null) return;
    if (n.type !== 'CallExpression' || !isAstNode(n.callee)) return;
    const callee = n.callee;
    if (callee.type === 'MemberExpression' && memberPropertyName(callee) === 'random') {
      const object = callee.object;
      if (isAstNode(object) && object.type === 'Identifier' && object.name === 'Math') hit = n;
    }
  });
  return hit;
}

function lineTextAt(ctx: ScanContext, node: AstNode): string {
  if (node.start === null) return '';
  const start = ctx.text.lastIndexOf('\n', node.start) + 1;
  const end = ctx.text.indexOf('\n', node.start);
  return ctx.text.slice(start, end === -1 ? ctx.text.length : end);
}

export const weakCrypto: RuleDefinition = {
  id: 'weak-crypto',
  severity: 'warning',
  title: '弱加密与可预测随机',
  rationale:
    'Math.random 不是密码学随机源，输出可以被推算；md5 / sha1 算密码在普通显卡上每秒可试上亿次。用它们生成的 Token、会话 ID 或密码摘要可以被直接猜出。',
  fix: '用 crypto.randomUUID() 或 crypto.randomBytes(32).toString("hex") 生成凭据；存密码改用 scrypt / bcrypt / argon2。',
  docUrl: 'docs/rules/weak-crypto.md',
  scan(ctx: ScanContext): RawFinding[] {
    const findings: RawFinding[] = [];
    if (!isAstNode(ctx.ast)) return findings;

    const push = (node: AstNode, label: string): void => {
      const raw = node.start !== null && node.end !== null ? ctx.text.slice(node.start, node.end) : label;
      findings.push({
        ruleId: weakCrypto.id,
        range: rangeOf(node),
        rawSnippet: raw.slice(0, 160),
        rawContext: label,
      });
    };

    // A) 变量 / 属性 / 赋值：名字像凭据，初值来自 Math.random()
    const checkAssignment = (keyName: string | null, value: unknown): void => {
      if (keyName === null || !isRandomTarget(keyName)) return;
      const randomCall = hasMathRandom(value);
      if (randomCall !== null) push(randomCall, `Math.random() → ${keyName}`);
    };

    walk(ctx.ast, (node) => {
      if (node.type === 'VariableDeclarator' && isAstNode(node.id) && node.id.type === 'Identifier' && typeof node.id.name === 'string') {
        checkAssignment(node.id.name, node.init);
        return;
      }
      if (node.type === 'ObjectProperty') {
        checkAssignment(propertyKeyName(node), node.value);
        return;
      }
      if (node.type === 'AssignmentExpression' && node.operator === '=' && isAstNode(node.left)) {
        const name =
          node.left.type === 'Identifier' && typeof node.left.name === 'string'
            ? node.left.name
            : memberPropertyName(node.left);
        checkAssignment(name, node.right);
      }
    });

    // B) md5 / sha1 出现在 password 相关代码行  C) 无 IV 的 createCipher
    walk(ctx.ast, (node) => {
      if (node.type !== 'CallExpression' || !isAstNode(node.callee) || !Array.isArray(node.arguments)) return;
      if (node.callee.type !== 'MemberExpression') return;
      const method = memberPropertyName(node.callee);
      if (method === null) return;

      if (method === 'createCipher' || method === 'createDecipher') {
        push(node, `${method}（无 IV，已废弃）`);
        return;
      }

      if (!WEAK_HASH_CALLS.has(method)) return;
      const alg = literalText(node.arguments[0]);
      if (alg === null || !WEAK_HASH_ALGS.has(alg.toLowerCase())) return;
      if (!PASSWORDISH.test(lineTextAt(ctx, node))) return;
      push(node, `${method}('${alg}') 用于口令`);
    });

    return findings;
  },
};
