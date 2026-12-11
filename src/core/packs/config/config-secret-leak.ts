import { redactSecret } from '../../redact';
import { SECRET_PATTERNS, classifyNamedSecret, classifySecretValue } from '../../secret-patterns';
import type { RawFinding, RuleDefinition, ScanContext } from '../../types';

/**
 * 配置文件 / 环境变量 / 脚本凭据扫描（config-secret-leak）
 *
 * 专门拦截大模型批量生成代码时经常一并写入配置、脚本里的：
 *   - 大模型 API Token（OpenAI / Anthropic / OpenRouter / Groq / HuggingFace / Gemini）
 *   - 服务器 SSH / 数据库连接串（postgres:// / mysql:// / mongodb:// / redis:// / ssh://）
 *   - 敏感配置键（OPENAI_API_KEY / DB_PASSWORD / SSH_PASS / MODEL_TOKEN 等）
 */

const KV_ASSIGN_RE = /^[ \t]*(?:export[ \t]+)?["']?([A-Za-z_][A-Za-z0-9_.-]*)["']?[ \t]*(?::|=)[ \t]*(.+?)[ \t]*,?[ \t]*$/;
const QUOTED_LITERAL_RE = /(["'`])((?:\\.|(?!\1).)+)\1/g;

function stripQuotes(raw: string): { value: string; quoted: boolean } {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return { value: trimmed.slice(1, -1), quoted: true };
  }
  return { value: trimmed, quoted: false };
}

/** 仅用于无引号表达式守卫：排除 os.getenv(...) / process.env.X / $VAR 等动态取值 */
function looksLikeCodeExpression(raw: string): boolean {
  return raw.startsWith('$') || /[()[\]{}]/.test(raw) || /^process\.env\./.test(raw);
}

function scanPatternMatches(lineText: string): { match: string; kind: string; startCol: number } | null {
  for (const { re, kind } of SECRET_PATTERNS) {
    re.lastIndex = 0;
    const m = re.exec(lineText);
    if (m !== null && m[0] !== undefined) {
      // 跳过占位符（如 AKIAXXXXXXXXXXXXXXXX / user:pass@localhost）
      if (classifySecretValue(m[0]) === kind) {
        return { match: m[0], kind, startCol: m.index };
      }
    }
  }
  return null;
}

export const configSecretLeak: RuleDefinition = {
  id: 'config-secret-leak',
  severity: 'error',
  title: '配置文件凭据泄露',
  rationale: '配置、环境变量文件或部署脚本中的模型 Token、服务器密码一旦提交进仓库，任何拉取仓库或查看 CI 制品的人都能直接接管账号或数据库。',
  fix: '将真实凭据移入本地被 .gitignore 忽略的 .env 或 CI Secrets；仓库内只保留 .env.example 占位模板，并立即轮换已泄露凭据。',
  docUrl: 'docs/rules/config-secret-leak.md',
  redact: redactSecret,
  scan(ctx: ScanContext): RawFinding[] {
    const findings: RawFinding[] = [];
    const lines = ctx.text.split('\n');

    for (let i = 0; i < lines.length; i += 1) {
      const rawLine = lines[i] ?? '';
      const trimmed = rawLine.trim();
      if (trimmed === '' || trimmed.startsWith('#') || trimmed.startsWith('//')) continue;

      // 跳过行尾注释（但保留连接串中的 `#`? URL fragment 一般不在凭据段；仅去掉 ` # ` 前导空格注释）
      const codePart = rawLine.replace(/[ \t]+#.*$/, '');

      // 1) 强特征模式（AI Token / 云密钥 / 私钥 / 含账密 URI / Bearer）
      const pat = scanPatternMatches(codePart);
      if (pat !== null) {
        findings.push({
          ruleId: configSecretLeak.id,
          range: { line: i, character: pat.startCol, endLine: i, endCharacter: pat.startCol + pat.match.length },
          rawSnippet: pat.match,
          match: pat.match,
          rawContext: pat.kind,
        });
        continue;
      }

      // 2) 引号字面量里的高熵可疑串
      let quotedHit: { match: string; kind: string; startCol: number } | null = null;
      QUOTED_LITERAL_RE.lastIndex = 0;
      let qm: RegExpExecArray | null;
      while ((qm = QUOTED_LITERAL_RE.exec(codePart)) !== null) {
        const inner = qm[2] ?? '';
        const kind = classifySecretValue(inner);
        if (kind !== null) {
          quotedHit = { match: inner, kind, startCol: qm.index };
          break;
        }
      }
      if (quotedHit !== null) {
        findings.push({
          ruleId: configSecretLeak.id,
          range: { line: i, character: quotedHit.startCol, endLine: i, endCharacter: quotedHit.startCol + quotedHit.match.length },
          rawSnippet: quotedHit.match,
          match: quotedHit.match,
          rawContext: quotedHit.kind,
        });
        continue;
      }

      // 3) KEY=VALUE / "key": "value" / key: value 上下文敏感字段（抓服务器密码、SSH/DB 密码等）
      const kv = KV_ASSIGN_RE.exec(codePart);
      if (kv === null) continue;
      const keyName = kv[1] ?? '';
      const rhsRaw = kv[2] ?? '';
      const { value, quoted } = stripQuotes(rhsRaw);
      if (!quoted && looksLikeCodeExpression(value)) continue;
      const kind = classifyNamedSecret(keyName, value);
      if (kind !== null) {
        const startCol = Math.max(0, rawLine.indexOf(value));
        findings.push({
          ruleId: configSecretLeak.id,
          range: { line: i, character: startCol, endLine: i, endCharacter: startCol + value.length },
          rawSnippet: value,
          match: value,
          rawContext: kind,
        });
      }
    }

    return findings;
  },
};
