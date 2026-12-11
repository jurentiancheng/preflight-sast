# 凭据写入日志 · `secret-in-logs`

> 严重度 **warning** ｜ 规则包 JS / TS 规则包 ｜ 自 v0.3

## 为什么有这条规则

大模型为了「方便你调试」，经常补一行 `console.log` 把请求上下文整个打出来。日志的可见范围通常比仓库大得多：CI 日志、容器 stdout、集中式日志平台、工单截图，都能被运维、外包和任何有日志权限的人看到。一个 Token 写进日志，就等于它对这些人公开。

规则只认**参数本身是敏感值**的调用（`password`、`apiKey`、`req.headers.authorization`、`{ token }`），`console.log(user)` 这类整体对象不报——宁可少报，也不要让开发者对日志告警脱敏。

## ❌ 反例

```ts
console.log('login payload', payload, password);
console.log(`token=${apiKey}`);
console.error(req.headers.authorization);
logger.debug({ token });
```

**为什么错**：这些值会原样落到日志里并被长期留存，而轮换 Token 时没人会想到去清历史日志。

## ✅ 正例

```ts
console.log('login payload', { userId: payload.userId });
console.log(`token=${mask(apiKey)}`);        // 只打印前 4 后 4
console.log('auth header length', req.headers.authorization?.length);
```

## 已知误报场景

| 场景 | 你确实需要这样写时 |
|---|---|
| 单元测试里断言日志内容 | `// sast-ignore-next-line: secret-in-logs — 测试断言用，值来自夹具` |
| 调试本地一次性脚本（不提交） | 删掉即可；确需保留时加抑制注释 |

## 修复

1. 删除该行调试输出。
2. 需要保留可观测性时，打印标识符（用户 ID、Token 前缀）或做掩码。
3. 若已进入共享日志平台，按日志保留策略清理，并轮换对应凭据。

## 相关

- CWE-532: Insertion of Sensitive Information into Log File
- 姊妹规则：`hardcoded-secret`（值直接写死在源码里）
