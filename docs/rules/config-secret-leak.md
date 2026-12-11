# 配置文件凭据泄露 · `config-secret-leak`

> 严重度 **error** ｜ 规则包 配置与脚本凭据包 ｜ 自 v0.2

## 为什么有这条规则

使用 AI 编码工具批量生成项目脚手架、MCP 配置、Docker Compose 或部署脚本时，模型 Token（如 `OPENAI_API_KEY`、`ANTHROPIC_API_KEY`）、服务器 SSH/数据库密码以及带账密的连接串经常被直接写进 `.env`、`config.json`、`docker-compose.yml`、`.py` 或 `.sh` 脚本中并被误提交到 Git 仓库。

## ❌ 反例

```env
OPENAI_API_KEY=«redacted:sk-proj-…»
DATABASE_URL=postgres://admin:****@10.0.1.5:5432/prod
SSH_PASSWORD=«redacted:server-pass»
```

**为什么错**：一旦 `.env` 或配置文件未加入 `.gitignore` 并进入提交历史，仓库协作者、CI 制品或开源克隆方都能直接读取到可登录的模型接口与服务器账号。

## ✅ 正例

```env
# .env.example（提交进仓库的模板）
OPENAI_API_KEY=your-openai-api-key
DATABASE_URL=postgres://user:password@localhost:5432/app
SSH_PASSWORD=changeme
```

**为什么对**：真实密钥只存放在被 `.gitignore` 忽略的本地 `.env` 或 CI/CD Secrets 中，仓库只保存占位模板。

## 已知误报场景

| 场景 | 你确实需要这样写时 |
|---|---|
| 本地开发专用配置中的固定假密码（非模板文件） | `# sast-ignore-next-line: config-secret-leak — 本地测试容器固定口令，不用于生产` |
| 非凭据用途的高熵长哈希值 | `# sast-ignore-next-line: config-secret-leak — 静态文件校验指纹` |

> 注：`.env.example` / `.env.sample` / `.env.template`、`package.json`、`package-lock.json`、`tsconfig*.json` 默认不扫描；被 `.gitignore` 忽略的 `.env` 在全项目扫描时也会自动跳过。

## 修复

1. **先吊销/改密**：立即在模型平台或服务器控制台吊销 Token、修改数据库与 SSH 密码。
2. **清理仓库**：确认 `.env` 已加入 `.gitignore`，从配置文件移至运行时环境变量或 Secrets 管理。
3. **排查历史**：用 `git log -S` 检查是否已推送至远端分支。

## 相关

- CWE-798: Use of Hard-coded Credentials
- 姊妹规则：`hardcoded-secret`（检查 JS/TS 源码内的硬编码密钥）
