# 硬编码密钥 · `hardcoded-secret`

> 严重度 **error** ｜ 规则包 JS / TS ｜ 自 v0.1

## 为什么有这条规则

硬编码凭据是泄露最快的一类问题：代码一旦推到远端，凭据就等于公开——fork、CI 日志、镜像层、备份、离职交接的副本都会带着它。尤其在 AI 批量生成代码场景下，大模型 API Token（OpenAI / Anthropic / Gemini / HuggingFace 等）、服务器 SSH 密码、数据库连接串极易混入源码并被一键提交。

本规则结合**特征/高熵匹配**与**变量/字段上下文分析**（如 `password` / `dbPass` / `sshPassword` / `apiKey` / `modelToken`），在不做跨文件数据流的前提下把误报压到最低。

## ❌ 反例

```ts
const s3 = new S3Client({
  region: 'ap-northeast-1',
  credentials: {
    accessKeyId: '«redacted:AKIA…»',
    secretAccessKey: '«redacted:aws-secret-access-key»',
  },
});
```

**为什么错**：任何能读仓库的人（含 fork、CI 日志、备份）都拿到了这把钥匙；在吊销前它一直是有效凭证，而绝大多数团队**不会**为一次"手滑提交"去轮换密钥。

## ✅ 正例

```ts
const s3 = new S3Client({
  region: process.env.AWS_REGION,
  credentials: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID!,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY!,
  },
});
```

**为什么对**：凭据在运行时注入，仓库里只有变量名；轮换只需改 CI/部署侧配置，不用改代码。

## 已知误报场景

| 场景 | 你确实需要这样写时 |
|---|---|
| 测试夹具里的假密钥（形如 `AKIA` 开头的固定样例） | `// sast-ignore-next-line: hardcoded-secret — 测试夹具，非真实凭据` |
| 文档/示例代码中的脱敏串 | 文件在 `*.md` 与 `examples/` 下，本规则v1 默认不扫 |
| 数据脱敏用的掩码常量（如 `'****************'`） | 熵值不达阈值，不会命中；若命中用抑制注释 |

> 注：`*.test.*` / `*.spec.*` / `**/fixtures/**` / `**/examples/**` 已在 v1 默认排除（PRD §4.1），通常不需要手写抑制。

## 修复

1. **先止血**：立刻去服务商控制台**吊销**这把密钥并重新签发——删掉代码不等于作废，历史提交里仍有。
2. 再改代码：改为环境变量或 secrets 注入；本地开发用 `.env`（已在 `.gitignore` 中）。
3. 最后查一遍：`git log -S 'AKIA'` 看是否还有其他提交点。

## 相关

- CWE-798: Use of Hard-coded Credentials
- 姊妹规则：`ci-privilege-escalation`（CI 里泄露的 secrets 同样靠这类规则拦截）
