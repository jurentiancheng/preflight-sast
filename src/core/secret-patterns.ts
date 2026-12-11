/**
 * 密钥 / 模型 Token / 服务器账密识别引擎（AST 规则与配置文件规则共用同一套模式，避免口径漂移）。
 *
 * 重点覆盖大模型批量生成代码最常混入的三类凭据：
 *   1. 大模型与云平台 API Key（OpenAI / Anthropic / OpenRouter / Groq / HuggingFace / Gemini / AWS / GitHub 等）
 *   2. 含账号密码的连接串（PostgreSQL / MySQL / MongoDB / Redis / AMQP / SSH / FTP / HTTP Basic Auth）
 *   3. 敏感字段/变量直接赋值的服务器密码与密钥（password / sshPass / dbPassword / modelToken / jwtSecret 等）
 */

export interface SecretPattern {
  readonly re: RegExp;
  readonly kind: string;
}

export const SECRET_PATTERNS: readonly SecretPattern[] = [
  // 大模型与 AI 平台 Token（具体前缀优先于通用 sk-）
  { re: /\bsk-ant-(?:api\d+-)?[A-Za-z0-9_-]{20,}/g, kind: 'Anthropic API Key' },
  { re: /\bsk-or-v1-[A-Za-z0-9]{20,}/g, kind: 'OpenRouter API Key' },
  { re: /\bsk-(?:proj-|svcacct-|admin-)?[A-Za-z0-9_-]{20,}/g, kind: 'OpenAI / 模型 API Key' },
  { re: /\bgsk_[A-Za-z0-9]{20,}/g, kind: 'Groq API Key' },
  { re: /\bhf_[A-Za-z0-9]{20,}/g, kind: 'HuggingFace Token' },
  { re: /\br8_[A-Za-z0-9]{20,}/g, kind: 'Replicate API Token' },
  { re: /\bAIza[0-9A-Za-z_-]{35}/g, kind: 'Google / Gemini API Key' },

  // 云厂商与代码托管平台
  { re: /AKIA[0-9A-Z]{16}/g, kind: 'AWS 访问密钥' },
  { re: /ASIA[0-9A-Z]{16}/g, kind: 'AWS 临时访问密钥' },
  { re: /\bLTAI[A-Za-z0-9]{12,24}\b/g, kind: '阿里云 AccessKey' },
  { re: /\bAKID[A-Za-z0-9]{13,40}\b/g, kind: '腾讯云 SecretId' },
  { re: /\bbce-v3\/ALTAK-[A-Za-z0-9]+\/[A-Za-z0-9]+\b/g, kind: '百度云 API Key' },
  { re: /AccountKey=[A-Za-z0-9+/=]{30,}/g, kind: 'Azure 存储账户密钥' },
  { re: /\bdop_v1_[a-f0-9]{64}\b/g, kind: 'DigitalOcean Token' },
  { re: /\bghp_[A-Za-z0-9]{36}/g, kind: 'GitHub token' },
  { re: /github_pat_[A-Za-z0-9_]{22,}/g, kind: 'GitHub token' },
  { re: /gh[ousr]_[A-Za-z0-9]{36}/g, kind: 'GitHub token' },
  { re: /\bglpat-[A-Za-z0-9_-]{20,}/g, kind: 'GitLab token' },
  { re: /xox[abprs]-[A-Za-z0-9-]{10,}/g, kind: 'Slack token' },
  { re: /https:\/\/discord(?:app)?\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]{30,}/g, kind: 'Discord Webhook' },
  { re: /\b[sr]k_live_[0-9A-Za-z]{16,}/g, kind: 'Stripe 密钥' },
  { re: /\bwhsec_[A-Za-z0-9]{20,}/g, kind: 'Stripe Webhook 密钥' },
  { re: /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/g, kind: 'SendGrid API Key' },
  { re: /\bkey-[0-9a-f]{32}\b/g, kind: 'Mailgun API Key' },
  { re: /\bSK[0-9a-f]{32}\b/g, kind: 'Twilio API Key' },
  { re: /\bnpm_[A-Za-z0-9]{30,}/g, kind: 'npm Token' },
  { re: /\bpypi-[A-Za-z0-9_-]{30,}/g, kind: 'PyPI Token' },
  { re: /\b[0-9]{8,10}:AA[A-Za-z0-9_-]{33}\b/g, kind: 'Telegram Bot Token' },
  { re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g, kind: 'JWT Token' },

  // 私钥与含账密连接串 / 内联认证头
  { re: /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP |ENCRYPTED )?PRIVATE KEY-----/g, kind: '私钥' },
  {
    re: /(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\+srv)?|redis|rediss|amqp|amqps|ftp|ftps|sftp|ssh|https?):\/\/[^:\s/@"'`<>]+:[^@\s"'`<>]+@[^\s"'`<>]+/gi,
    kind: '含账号密码的连接串',
  },
  {
    re: /\b(?:Bearer|Basic)\s+[A-Za-z0-9+/=._-]{16,}\b/g,
    kind: '硬编码认证凭据',
  },
];

/** 占位符 / 示例值：命中即不算密钥（PRD §4.1「不触发」） */
export const PLACEHOLDER_RE =
  /(?:x{4,}|X{4,}|\*{4,}|your[-_]?|example|placeholder|dummy|fake|sample|changeme|replace[-_]?me|todo|fixme|token[-_]?here|pass(?:word)?[-_]?here|<[^>]+>|\$\{[^}]+\})/i;

/** 仅由连接串占位用户名/密码组成的常见模板（如 user:pass@localhost） */
const URI_PLACEHOLDER_CRED_RE = /:\/\/(?:user(?:name)?|admin|root|postgres|mysql|mongo|redis):(?:pass(?:word)?|pwd|secret|123456|changeme)@(?:localhost|127\.0\.0\.1|example\.com|db|host)\b/i;

/** 敏感变量 / 配置键名（覆盖服务器账号密码、数据库密码、大模型 Token） */
export const SENSITIVE_KEY_RE =
  /^(?:.*[_-])?(?:pass(?:word|wd|phrase)?|pwd|secret(?:_?key)?|api_?key|access_?key|auth_?token|bearer_?token|refresh_?token|model_?(?:key|token)|llm_?(?:key|token)|openai_?(?:api_?)?key|anthropic_?(?:api_?)?key|deepseek_?(?:api_?)?key|gemini_?(?:api_?)?key|ssh_?(?:pass(?:word)?|key)|db_?(?:pass(?:word)?)|mysql_?(?:pass(?:word)?)|postgres_?(?:pass(?:word)?)|redis_?(?:pass(?:word)?)|root_?pass(?:word)?|admin_?(?:pass(?:word)?)|jwt_?secret|private_?key|client_?secret|signing_?secret|encryption_?key|credentials?)$|(?:password|passwd|pwd|passphrase|secretKey|apiSecret|apiKey|accessKey|authToken|bearerToken|refreshToken|modelToken|modelKey|llmKey|llmToken|openaiKey|anthropicKey|deepseekKey|sshPassword|sshPass|dbPassword|dbPass|rootPassword|adminPassword|jwtSecret|privateKey|clientSecret|signingSecret|encryptionKey)$/i;

/** 明显不是凭据值的变量值：环境变量名引用、纯前缀存根、纯路径/URL、自然语言标签 */
const ENV_NAME_LIKE = /^[A-Z][A-Z0-9_]{2,}$/;
const STUB_PREFIX = /^[A-Za-z0-9]+[-_]$/;
const REPEATED_CHAR = /^(.)\1+$/;
const PLAIN_URL_NO_CREDS = /^https?:\/\/[^:@\s]+(?:\/[^\s]*)?$/i;

const GENERIC_MIN_LEN = 20;
/** 熵阈值实测校准：4.0 可放行 kebab-case 命名（~3.76），仍能抓住 4.4~5.0 的真密钥 */
const GENERIC_ENTROPY_MIN = 4.0;
const NATURAL_WORDS = /^[a-z]+(?:[-_][a-z]+){2,}$/;
const GENERIC_CHARSET = /^[A-Za-z0-9+/=_-]+$/;
const SEQUENTIAL = /(?:0123456789|abcdefghij|ABCDEFGHIJ|qwerty)/;

export function shannonEntropy(value: string): number {
  const freq = new Map<string, number>();
  for (const ch of value) freq.set(ch, (freq.get(ch) ?? 0) + 1);
  let entropy = 0;
  for (const count of freq.values()) {
    const p = count / value.length;
    entropy -= p * Math.log2(p);
  }
  return entropy;
}

export function isPlaceholderValue(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed === '') return true;
  if (PLACEHOLDER_RE.test(trimmed)) return true;
  if (URI_PLACEHOLDER_CRED_RE.test(trimmed)) return true;
  return false;
}

/** 根据字符串字面量自身特征分类（不依赖变量名上下文） */
export function classifySecretValue(value: string): string | null {
  if (isPlaceholderValue(value)) return null;
  for (const { re, kind } of SECRET_PATTERNS) {
    re.lastIndex = 0;
    if (re.test(value)) return kind;
  }
  if (
    value.length >= GENERIC_MIN_LEN &&
    GENERIC_CHARSET.test(value) &&
    !SEQUENTIAL.test(value) &&
    !NATURAL_WORDS.test(value) &&
    !REPEATED_CHAR.test(value) &&
    shannonEntropy(value) >= GENERIC_ENTROPY_MIN
  ) {
    return '疑似密钥（高熵串）';
  }
  return null;
}

/** 结合键/变量名上下文判断（能抓住短密码、含特殊符号的服务器密码等） */
export function classifyNamedSecret(keyName: string, value: string): string | null {
  const byValue = classifySecretValue(value);
  if (byValue !== null) return byValue;

  if (!SENSITIVE_KEY_RE.test(keyName)) return null;
  const trimmed = value.trim();
  if (trimmed.length < 6) return null;
  if (isPlaceholderValue(trimmed)) return null;
  if (ENV_NAME_LIKE.test(trimmed)) return null;
  if (STUB_PREFIX.test(trimmed)) return null;
  if (REPEATED_CHAR.test(trimmed)) return null;
  if (PLAIN_URL_NO_CREDS.test(trimmed)) return null;
  if (trimmed.toLowerCase() === keyName.toLowerCase()) return null;
  // 含空格的自然语言句子（如提示文案 "Enter your password"）通常不是密码，除非有 password 前缀的短语外基本不会是密钥
  if (/\s/.test(trimmed)) return null;

  if (/pass|pwd/i.test(keyName)) return '硬编码密码';
  return '硬编码凭据/Token';
}
