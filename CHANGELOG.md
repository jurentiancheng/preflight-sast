# Changelog

## [0.3.0] - 2026-12-11

### Added

- 新增 5 条规则：`sql-injection`、`secret-in-logs`、`weak-crypto`、`tls-verify-disabled`、`committed-secret-file`。
- 新增 **命令行 `preflight`**（`dist/preflight-cli.cjs`）：无参数检查 Git 暂存区，带路径只查指定文件；有 `error` 时退出码 1，可直接接 `pre-commit` 钩子或 CI。
- 凭据特征库补齐国内云与 SaaS：阿里云 AccessKey、腾讯云 SecretId、百度云 API Key、Azure 存储密钥、DigitalOcean、Discord Webhook、Stripe Webhook、SendGrid、Mailgun、Twilio。
- 配置包覆盖扩展到 `.properties` / `.ps1` / `.bat` / `.tf` / `.tfvars` / `.xml` / `.ipynb` / `.pm` 之外的 `.pem` / `*.key` / `*.jks` / `.npmrc` / `.netrc` / `.pgpass` / Dockerfile / Makefile 等。
- 新增 `onStartupFinished` 激活事件，任意文件类型保存时都能触发扫描。

### Changed

- 规则总数按 `ruleId` 去重（`tls-verify-disabled` 同时挂在源码包与配置包）；状态栏显示 11 条规则。
- README 重写：威胁模型、规则速查表、CLI 与 pre-commit 接入、脱敏规则、隐私说明、已知局限、与 gitleaks / detect-secrets / ESLint 的差异。
- 测试扩展到 127 条：新增规则的正负例、CLI 退出码、规则注册与中文名一致性、文档存在性校验改为按注册表遍历。

### Fixed

- 修复 `hardcoded-secret` 在 `ctx.ast` 为 `unknown` 时的类型错误（`tsc -b` 未能通过）。

## [0.1.0] - 2026-12-11

### Added
- 正式定名为 **Preflight — Pre-Commit Security Check**，新增 `128×128` 扩展图标（`media/icon.png`）。
- TS/TSX 规则包：`hardcoded-secret`（硬编码密钥）与 `unsafe-html-injection`（HTML 注入）。
- GitHub Actions 规则包：`ci-privilege-escalation`（`pull_request_target` 提权检测）。
- 行内抑制注释 `sast-ignore-next-line` 与元诊断 `invalid-suppression`（理由缺失时抑制不生效）。
- 同文件同规则 `> 3` 处自动折叠与 `relatedInformation` 关联定位。
- 交互式 Webview 安全报告、Quick Fix（插入抑制注释 / 打开规则文档）及命令面板三命令。
