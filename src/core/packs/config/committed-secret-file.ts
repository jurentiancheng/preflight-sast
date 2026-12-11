import type { RawFinding, RuleDefinition, ScanContext } from '../../types';

/**
 * 规则：committed-secret-file（凭据文件入库）
 *
 * 判据是**文件名**而不是内容：这类文件只要出现在扫描范围内，就说明它没被 .gitignore 挡住
 * （扫描前已按 .gitignore 过滤），也就是「会被提交进仓库」。
 * 内容层由 config-secret-leak 负责，两条规则各自给出一条可执行动作：先别提交，再轮换。
 */

const SENSITIVE_FILE_RE =
  /^(?:\.env(?:\.[^./]+)?|\.netrc|\.pgpass|\.npmrc|\.pypirc|\.htpasswd|id_(?:rsa|dsa|ecdsa|ed25519)|.+\.(?:pem|key|p12|pfx|jks|keystore|ovpn|ppk))$/i;

export function isSensitiveFileName(file: string): boolean {
  const base = file.split('\\').join('/').split('/').pop() ?? '';
  return SENSITIVE_FILE_RE.test(base);
}

export const committedSecretFile: RuleDefinition = {
  id: 'committed-secret-file',
  severity: 'error',
  title: '凭据文件入库',
  rationale:
    '这类文件里放的是可直接使用的私钥、口令或 Token；一旦提交，它就会永久留在 Git 历史里，即使后续删除也能被任何人取出。',
  fix: '把该文件加入 .gitignore 并从暂存区移除（git rm --cached），仓库内只保留 .env.example 模板；已提交过的凭据立即在服务商控制台吊销并轮换。',
  docUrl: 'docs/rules/committed-secret-file.md',
  scan(ctx: ScanContext): RawFinding[] {
    if (!isSensitiveFileName(ctx.file)) return [];
    const firstLine = ctx.text.split('\n')[0] ?? '';
    return [
      {
        ruleId: 'committed-secret-file',
        range: { line: 0, character: 0, endLine: 0, endCharacter: Math.max(1, firstLine.length) },
        rawSnippet: ctx.file.split('/').pop() ?? ctx.file,
      },
    ];
  },
};
