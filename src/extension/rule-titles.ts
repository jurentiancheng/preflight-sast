/** 扩展侧规则中文名（与报告侧同源同值；不 import @core/packs 以免把 parser 拖进报告包） */
export const RULE_TITLES_FOR_EXTENSION: Record<string, string> = {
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
