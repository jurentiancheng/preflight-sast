/**
 * 规则中文名（面向用户，不出现裸 ruleId —— 03_Design §1 铁律 3）
 *
 * 刻意**不从 `@core/packs` 取**：那里会连带把 @babel/parser 拉进报告包（+300KB），
 * 而报告页要单独打成可双击的 `report-demo.html`。
 */
export const RULE_TITLES: Record<string, string> = {
  'hardcoded-secret': '硬编码密钥',
  'unsafe-html-injection': 'HTML 注入',
  'command-injection': '命令注入',
  'insecure-code-execution': '动态代码执行',
  'sql-injection': 'SQL 注入',
  'secret-in-logs': '凭据写入日志',
  'weak-crypto': '弱加密与可预测随机',
  'tls-verify-disabled': '关闭 TLS 校验',
  'committed-secret-file': '凭据文件入库',
  'ci-privilege-escalation': 'CI 提权',
  'config-secret-leak': '配置文件凭据泄露',
  'invalid-suppression': '无效抑制',
};

export function ruleTitle(ruleId: string): string {
  return RULE_TITLES[ruleId] ?? ruleId;
}
