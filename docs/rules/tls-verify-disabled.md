# 关闭 TLS 校验 · `tls-verify-disabled`

> 严重度 **error** ｜ 规则包 配置与脚本凭据包 / JS·TS 规则包 ｜ 自 v0.3

## 为什么有这条规则

证书报错时，最快的「让它跑通」就是关掉校验——这正是大模型生成连接代码时的默认让步。代价是连接失去身份认证：同一网络里任何人都能冒充服务端接管 TLS，用户输入的服务器账号、数据库口令、接口 Token 全部经过攻击者的机器。

规则同时覆盖 JS·TS 源码与配置、脚本、基础设施文件（`.yml` / `.py` / `.go` / `.java` / `.tf` …），按**行**判定，避免为多语言各写一套解析器。

## ❌ 反例

```ts
const agent = new https.Agent({ rejectUnauthorized: false });
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';
```

```python
requests.get(url, verify=False)
ctx = ssl._create_unverified_context()
```

```yaml
# ansible
validate_certs: false
```

```bash
curl -k https://internal.example.com/admin
```

**为什么错**：以上每一行都让「证书无效」变成「继续连接」，中间人可以解密全部流量。

## ✅ 正例

```ts
const agent = new https.Agent({ ca: readFileSync('certs/internal-ca.pem') });
```

```bash
export NODE_EXTRA_CA_CERTS=/etc/ssl/internal-ca.pem
export REQUESTS_CA_BUNDLE=/etc/ssl/internal-ca.pem
```

自签证书场景把 CA 加进信任链，而不是关掉校验。

## 已知误报场景

| 场景 | 你确实需要这样写时 |
|---|---|
| 本地对接自签测试服务的集成测试 | `// sast-ignore-next-line: tls-verify-disabled — 本地自签测试服务，仅测试环境` |
| 明确只读公网公开数据的一次性脚本 | 同上，并写清「不含任何凭据」 |

## 修复

1. 恢复校验。
2. 需要信任内网自签证书时，把 CA 证书随项目发布并配置到信任链（Node / Python / Go / 系统证书库各有开关）。
3. 检查这段代码是否已在生产运行过：关闭校验期间传输的口令与 Token 视为已泄露，应轮换。

## 相关

- CWE-295: Improper Certificate Validation
- 姊妹规则：`config-secret-leak`（同样出现在这些文件里的明文口令）
