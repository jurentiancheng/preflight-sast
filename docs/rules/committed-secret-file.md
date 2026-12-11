# 凭据文件入库 · `committed-secret-file`

> 严重度 **error** ｜ 规则包 配置与脚本凭据包 ｜ 自 v0.3

## 为什么有这条规则

`.env`、`id_rsa`、`*.pem`、`*.jks`、`.pgpass`、`.npmrc` 这类文件的唯一用途就是存放凭据。它们被纳入版本控制的一刻起，凭据就进入了 Git 对象库：即使下一次提交把它删掉，`git log -p` 仍然取得到原文。

**判据是文件名，不是内容**：Preflight 扫描前已按 `.gitignore` 过滤，所以这类文件只要被扫到，就说明它没有被忽略——也就是「会被提交进仓库」。内容层的明文凭据由 `config-secret-leak` 另行提示，两条规则给出的动作不同：这条负责「别提交」，那条负责「换掉」。

## ❌ 反例

```
project/
  .env                 ← 未写入 .gitignore，被 git add
  keys/prod.pem        ← 私钥直接放在仓库里
  .npmrc               ← 里面带 //registry.npmjs.org/:_authToken=...
```

**为什么错**：克隆仓库、拉取 CI 制品、访问代码托管备份的任何人，都拿到了可用的私钥、Token 或数据库口令。

## ✅ 正例

```gitignore
.env
.env.*
!.env.example
*.pem
*.jks
.netrc
.npmrc
```

仓库内只保留 `.env.example`（占位值），真实文件留在开发者本机或 Secrets 管理系统。

## 已知误报场景

| 场景 | 你确实需要这样写时 |
|---|---|
| 测试用的无权限假证书（如 `fixtures/fake.pem`） | `# sast-ignore-next-line: committed-secret-file — 测试用自签证书，无私钥意义` |
| 公开的包签名公钥被命名为 `*.pem` | 同上，或在 `preflight.exclude` 中排除该目录 |

## 修复

1. `git rm --cached <file>` 并加入 `.gitignore`（文件本身留在本地）。
2. **轮换**该文件里的所有凭据：私钥重新签发，Token 在平台吊销重建。
3. 用 `git log --all -- <file>` 确认历史提交范围；已推送的仓库按平台流程做历史清理。

## 相关

- CWE-312: Cleartext Storage of Sensitive Information
- CWE-798: Use of Hard-coded Credentials
- 姊妹规则：`config-secret-leak`（内容层的明文凭据）
