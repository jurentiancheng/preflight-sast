import type { RawFinding, RuleDefinition, ScanContext } from '../../types';

/**
 * 规则：tls-verify-disabled（关闭 TLS 校验）
 *
 * 大模型生成「先让它能跑通」的连接代码时，最常见的让步就是关掉证书校验。
 * 一旦上线，中间人可以直接解密、篡改流量——服务器账号密码也一并被读走。
 *
 * 行级扫描（不区分语言）：Node / Python / Go / curl / Ansible 覆盖了 LLM 写脚本的绝大多数场景。
 */

const TLS_PATTERNS: readonly { re: RegExp; label: string }[] = [
  { re: /rejectUnauthorized\s*:\s*false/, label: 'rejectUnauthorized: false' },
  { re: /NODE_TLS_REJECT_UNAUTHORIZED\s*[=:]\s*['"]?0/, label: 'NODE_TLS_REJECT_UNAUTHORIZED=0' },
  { re: /strictSSL\s*:\s*false/i, label: 'strictSSL: false' },
  { re: /insecureSkipVerify\s*:\s*true/i, label: 'insecureSkipVerify: true' },
  { re: /\b(?:verify|ssl_verify|verify_ssl|validate_certs|tls_verify)\s*[=:]\s*(?:False|false|['"]?no['"]?|0)\b/i, label: 'verify=false' },
  { re: /\bCERT_NONE\b/, label: 'ssl.CERT_NONE' },
  { re: /_create_unverified_context\s*\(/, label: '未校验证书的 SSL 上下文' },
  { re: /check_hostname\s*=\s*False/, label: 'check_hostname = False' },
  { re: /\bcurl\b[^\n]*\s(?:-k|--insecure)(?:\s|$)/, label: 'curl -k' },
];

export const tlsVerifyDisabled: RuleDefinition = {
  id: 'tls-verify-disabled',
  severity: 'error',
  title: '关闭 TLS 校验',
  rationale:
    '跳过证书校验后，同一个网络里的任何人都能冒充服务端接管连接，你输入的服务器账号、数据库口令与接口 Token 会直接落到中间人手里。',
  fix: '恢复证书校验；自签证书场景改为把 CA 证书配置进信任链（如 NODE_EXTRA_CA_CERTS / REQUESTS_CA_BUNDLE），而不是关掉校验。',
  docUrl: 'docs/rules/tls-verify-disabled.md',
  scan(ctx: ScanContext): RawFinding[] {
    const findings: RawFinding[] = [];
    const lines = ctx.text.split('\n');

    for (let i = 0; i < lines.length; i += 1) {
      const raw = lines[i] ?? '';
      const trimmed = raw.trim();
      if (trimmed === '' || trimmed.startsWith('#') || trimmed.startsWith('//')) continue;
      for (const { re, label } of TLS_PATTERNS) {
        if (!re.test(trimmed)) continue;
        findings.push({
          ruleId: tlsVerifyDisabled.id,
          range: { line: i, character: 0, endLine: i, endCharacter: Math.max(1, raw.length) },
          rawSnippet: trimmed.slice(0, 160),
          rawContext: label,
        });
        break;
      }
    }

    return findings;
  },
};
