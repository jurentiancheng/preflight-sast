# 弱加密与可预测随机 · `weak-crypto`

> 严重度 **warning** ｜ 规则包 JS / TS 规则包 ｜ 自 v0.3

## 为什么有这条规则

生成邀请码、重置密码、会话 ID 时，最省事的写法是 `Math.random().toString(36)`；存密码时，最短的一行是 `createHash('md5')`。两者都不是加密：

- `Math.random()` 不是密码学随机源，V8 的内部状态可以从少量输出反推，攻击者能算出下一个「重置令牌」。
- `md5` / `sha1` 的哈希速度以十亿次/秒计，口令摘要可以被离线爆破；不加盐时还能用彩虹表直接反查。
- `crypto.createCipher()` 没有 IV（自 Node 10 起废弃，Node 22 移除），相同明文永远得到相同密文。

规则挂在上下文上：只有变量名像凭据（`resetToken`、`apiKey`、`verificationCode`）或同一行出现 `password` 才报，`cacheKey = Math.random()` 这类非安全用途不打扰。

## ❌ 反例

```ts
const resetToken = Math.random().toString(36).slice(2);
const payload = { verificationCode: Math.random() };
const hash = crypto.createHash('md5').update(password).digest('hex');
crypto.createCipher('aes192', key);
```

## ✅ 正例

```ts
const resetToken = crypto.randomBytes(32).toString('hex');
const hash = await argon2.hash(password);          // 或 scrypt / bcrypt
const cipher = crypto.createCipheriv('aes-256-gcm', key, crypto.randomBytes(12));
```

## 已知误报场景

| 场景 | 你确实需要这样写时 |
|---|---|
| 用 `Math.random` 做 UI 动画抖动、抽样展示 | 变量名避免出现 token / code / salt 等词即可 |
| 兼容历史数据必须用 md5 校验文件完整性 | `// sast-ignore-next-line: weak-crypto — 仅用于文件校验，不涉及口令` |

## 修复

1. 凭据类随机值改用 `crypto.randomUUID()` 或 `crypto.randomBytes(32)`。
2. 口令摘要换 `argon2` / `scrypt` / `bcrypt`，迁移时对旧 md5 摘要做「登录时再哈希」。
3. 对称加密换 `createCipheriv` 并使用随机 IV（GCM 模式自带完整性校验）。

## 相关

- CWE-338: Use of Cryptographically Weak Pseudo-Random Number Generator
- CWE-328: Use of Weak Hash
- CWE-327: Use of a Broken or Risky Cryptographic Algorithm
