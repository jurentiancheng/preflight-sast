/**
 * 证据脱敏（PRD §10 / v1.3，P0 安全约束）
 *
 * 两条同时成立才合格：
 *   1. 不能泄露明文（fail-closed：判断不了就整段打码）
 *   2. 不能退化成"一行星号"——必须保留**结构特征**让用户自证（@Pixel 验收项 19）
 *
 * 规则：
 *   - 单行 token   → 前 4 + `****` + 后 4（`AKIA****9986`）
 *   - 含账密 URI   → 保留协议/用户名/主机，密码打码（`postgres://admin:****@10.0.1.5:5432/db`）
 *   - PEM / 多行   → 保留 header 行 + `****（共 N 行）`（header 是格式标记，不是秘密）
 *   - `****` 恒为 4 个字符，不按真实长度输出（长度也是信息）
 *   - 禁止空串；极短值无结构可保留，才退化成 `****`
 */

const MASK = '****';
const PEM_HEADER = '-----BEGIN';
const CRED_URI_RE = /^([a-z][a-z0-9+.-]*:\/\/[^:\s/@]+:)([^@\s]+)(@.+)$/i;
const AUTH_SCHEME_RE = /^(Bearer|Basic)\s+(.+)$/i;

/** 前 4 + **** + 后 4；长度 ≤ 8 时整串打码（只露一半仍可猜） */
export function maskSecret(secret: string): string {
  if (secret.length <= 8) return MASK;
  return `${secret.slice(0, 4)}${MASK}${secret.slice(-4)}`;
}

/**
 * 脱敏。**返回值不使用原文引号**：报告里展示的是"值"而不是"代码"，
 * 引号会让 PEM 的 header 行看起来像被截断的字符串。
 */
export function redactSecret(raw: string, secret: string): string {
  const value = secret === '' ? raw : secret;
  const isPem = value.includes(PEM_HEADER);
  const hasLineBreak = value.includes('\n');

  // 多行 / PEM：保留 header + 行数（结构特征），正文整块打码
  if (isPem || hasLineBreak) {
    const parts = value.split('\n');
    const first = (parts[0] ?? '').trim();
    const count = parts.length;
    const head = isPem && first !== '' ? first : maskSecret(first);
    return `${head}\n${MASK}（共 ${String(count)} 行）`;
  }

  // 含账密连接串：保留协议/用户名/主机，只打码密码段
  const uriMatch = CRED_URI_RE.exec(value);
  if (uriMatch !== null) {
    return `${uriMatch[1] ?? ''}${MASK}${uriMatch[3] ?? ''}`;
  }

  // Bearer / Basic 认证串：保留认证方案，对 token 部分脱敏
  const authMatch = AUTH_SCHEME_RE.exec(value);
  if (authMatch !== null) {
    return `${authMatch[1] ?? ''} ${maskSecret(authMatch[2] ?? '')}`;
  }

  return maskSecret(value);
}
