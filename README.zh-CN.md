# Preflight — 提交前安全快检

[English](https://github.com/jurentiancheng/preflight-sast/blob/main/README.md)

**在 `git commit` 之前，把 AI 生成代码里混进来的模型 Token、服务器账密和高危写法拦在本地。**

- **纯离线**：零后端、零遥测、不联网、不上传任何源码；规则在本地进程内跑。
- **零配置可用**：装完即扫，不需要写规则文件，也不需要接任何平台。
- **指到行列**：报告给出精确位置、证据片段、后果与修复方向；同文件同规则超过 3 处自动折叠。
- **证据自动脱敏**：单行密钥显示 `AKIA****9986`，连接串只打码密码段，PEM 只保留头行。
- **双形态**：VS Code 扩展（诊断 + 交互式报告）+ 命令行（`git commit` 真拦截、可进 CI）。

---

## 为什么需要它

大模型批量生成代码有三个固定泄露路径，人工 review 恰恰最容易漏掉它们：

1. **模型 Token 落进配置**：`OPENAI_API_KEY=sk-...`、`ANTHROPIC_API_KEY`、阿里云 / 腾讯云 AccessKey 被写进 `.env`、`config.json`、`docker-compose.yml`、MCP 配置。
2. **服务器账密落进脚本**：`SSH_PASSWORD=`、`postgres://admin:pass@10.0.1.5/prod`、`AWS_SECRET` 写进部署脚本与 notebook。
3. **「先让它跑通」的妥协**：关掉 TLS 校验、把变量拼进 SQL / shell、用 `eval` 求值、用 `Math.random()` 生成重置令牌。

这些都不是「改起来很麻烦的架构问题」，而是一次 `git push` 之后无法收回的事实：**删掉代码不等于作废凭据**。Preflight 的目标是让它们在离开你的机器之前就变成一条可执行的修复项。

---

## 拦什么

3 个规则包 / 11 条规则 + 1 条元诊断。

| 规则 ID | 中文名 | 严重度 | 覆盖文件 | 拦什么 |
|---|---|---|---|---|
| `hardcoded-secret` | 硬编码密钥 | error | JS / TS / JSX / TSX | 源码里的 API Key、私钥、含账密连接串、高熵串 |
| `config-secret-leak` | 配置文件凭据泄露 | error | `.env`、json / yaml / toml / ini / properties / sh / ps1 / py / rb / php / java / go / tf / ipynb / xml | 配置、脚本、基础设施文件里的 Token 与服务器账密 |
| `committed-secret-file` | 凭据文件入库 | error | `.env`、`id_rsa`、`*.pem`、`*.key`、`*.jks`、`.npmrc` 等 | 没被 `.gitignore` 挡住的凭据文件本身 |
| `sql-injection` | SQL 注入 | error | JS / TS | SQL 语句里拼进非字面量 |
| `command-injection` | 命令注入 | error | JS / TS | `exec(变量)`、`spawn(..., { shell: true })` 拼变量 |
| `unsafe-html-injection` | HTML 注入 | warning | JS / TS / TSX | `innerHTML`、`dangerouslySetInnerHTML` 等写入非常量 |
| `insecure-code-execution` | 动态代码执行 | warning | JS / TS | `eval(变量)`、`new Function(变量)` |
| `secret-in-logs` | 凭据写入日志 | warning | JS / TS | `console.log(password)`、`logger.info(token)` |
| `weak-crypto` | 弱加密与可预测随机 | warning | JS / TS | `Math.random()` 生成凭据、md5/sha1 存密码、无 IV 的 `createCipher` |
| `tls-verify-disabled` | 关闭 TLS 校验 | error | JS / TS + 配置脚本 + Go / Python / Java / Terraform | `rejectUnauthorized: false`、`verify=False`、`curl -k`、`NODE_TLS_REJECT_UNAUTHORIZED=0` |
| `ci-privilege-escalation` | CI 提权 | error | `.github/workflows/*.yml` | `pull_request_target` + PR 可控上下文 |
| `invalid-suppression` | 无效抑制（元诊断） | warning | 全部已扫文件 | 没写理由的 `sast-ignore-next-line`，抑制不生效 |

每条规则都有独立文档（含反例、正例、误报处理）：`docs/rules/<ruleId>.md`，诊断里点「规则文档」直接打开。

---

## 安装

**VSIX（本地安装）**

```bash
code --install-extension preflight-sast-0.3.0.vsix
```

或在 VS Code 里 `扩展 → … → 从 VSIX 安装`。

**从源码构建**

```bash
npm install
npm run build        # 扩展 + CLI 一起构建到 dist/
npm run package      # 打 .vsix
```

环境要求：VS Code ≥ 1.85、Node ≥ 18。

---

## 在编辑器里用

| 动作 | 怎么触发 |
|---|---|
| 保存即扫 | 保存 `.ts/.tsx/.js/.jsx/.yml/.json/.py/.sh/.env/.pem/…` 时自动防抖扫描当前文件（400ms），不阻塞编辑 |
| 扫描暂存区 | 源代码管理面板标题栏的盾牌按钮，或 `SAST: 扫描 Git 暂存区 (Pre-Commit)` |
| 扫描全项目 | `SAST: 扫描整个项目`（尊重 `.gitignore`，强制跳过 `node_modules`/`dist`/`.git`/lockfile/`*.min.js`） |
| 看报告 | 点右下角状态栏 `SAST · 11 规则 · N 问题`，或 `SAST: 打开报告` |
| 跳转 / 修复 | 报告行一键跳转；问题悬停的 Quick Fix 可「插入抑制注释」或「打开规则文档」 |

**可审计抑制**：误报用注释抑制，但必须写理由，否则抑制不生效并额外报一条 `invalid-suppression`。

```ts
// sast-ignore-next-line: hardcoded-secret — 测试夹具中的假密钥
const key = 'AKIA...';
```

```yaml
# sast-ignore-next-line: ci-privilege-escalation — 该步骤只读取 PR 标题
```

---

## 在终端里用（真正拦住 commit）

`npm run build` 会额外产出 `dist/preflight-cli.cjs`。无参数时检查 Git 暂存区，带路径时只查这些文件：

```bash
$ node dist/preflight-cli.cjs
Preflight 安全快检 · 2 个文件

  error  src/config/aws.ts:3:16  硬编码密钥
          AKIA****9986
   warn  src/components/Rich.tsx:2:32  HTML 注入
          dangerouslySetInnerHTML={{ __html: html }}

1 个错误，1 个警告
已在提交前拦下：修复 error 后重试；确属误报可用 `// sast-ignore-next-line: <ruleId> — 理由` 抑制。
```

退出码：有 `error` → `1`（阻塞提交），只有 `warning` / 无问题 → `0`。

**接入 Git hook**（不需要装任何依赖）：

```bash
cat > .git/hooks/pre-commit <<'EOF'
#!/bin/sh
node ./.preflight/preflight-cli.cjs
EOF
chmod +x .git/hooks/pre-commit
```

把 `dist/preflight-cli.cjs` 复制到仓库内的 `.preflight/`（并保留在版本库里），团队就都有了同一道闸门；也可以用 Husky 的 `.husky/pre-commit` 指向同一个文件。装了扩展的话，CLI 在 `~/.vscode/extensions/preflight-security.preflight-sast-0.3.0/dist/preflight-cli.cjs`。

---

## 证据脱敏（Fail-Closed）

报告与诊断里永远不出现可用凭据：

| 形态 | 展示 | 说明 |
|---|---|---|
| 单行 Token | `AKIA****9986` | 前 4 + `****` + 后 4；长度 ≤ 8 整串打码 |
| 含账密连接串 | `postgres://admin:****@10.0.1.5:5432/db` | 保留协议 / 用户名 / 主机，只打码密码 |
| `Bearer` / `Basic` | `Bearer ****` | 保留认证方案 |
| PEM / 多行私钥 | `-----BEGIN RSA PRIVATE KEY-----` + `****（共 27 行）` | 头行是格式标记不是秘密，正文整块打码 |

`****` 恒为 4 个字符——长度本身也是信息。判断不出结构时整串打码，宁可少给线索。

---

## 配置项

| 配置 | 默认 | 说明 |
|---|---|---|
| `preflight.scanOnSave` | `true` | 保存时防抖扫描当前文件 |
| `preflight.exclude` | `[]` | 额外忽略路径，gitignore 语法（如 `fixtures/**`） |

`.env.example` / `.env.sample` / `.env.template`、`package.json`、`tsconfig*.json` 默认不扫；被 `.gitignore` 忽略的文件在全项目与暂存区扫描中自动跳过。

---

## 隐私与权限

- 不发起任何网络请求，不写任何文件，不读工作区之外的内容。
- 扫描结果只存在内存里，关掉窗口即消失。
- 唯一读取的仓库文件是 `.gitignore`；CLI 额外调用本地 `git diff --cached --name-only`。
- 不需要任何账号、License 或后端服务。

---

## 已知局限

这些是设计选择，不是待修的 bug；请按此调整使用预期：

- **不做跨函数数据流（Taint）分析**：`DOMPurify.sanitize()` 包装后仍会报 HTML 注入；SQL 在别处拼好后传入 `db.query(sql)` 不会被识别。都可用抑制注释注明理由。
- **配置包是行级扫描**：`.py` / `.go` / `.java` / `.tf` 等按「键名 + 字面量 + 模式」判定，不解析语法树，多行赋值可能漏报；长哈希 / base64 常量可能误报，用抑制注释处理。
- **base64 编码的凭据不还原**：K8s `Secret.data` 里的 base64 口令不会被解出来比对。
- **GitHub Actions 规则是轻量行级判定**：数组式 `on: [pull_request_target]`、flow 风格、多文档 YAML 第二段、`uses:` 复用工作流内部触发暂不覆盖。
- **预算**：单文件 > 1 MB 或全项目 > 2000 个文件时跳过，并在报告「未能检查」区显式列出——**没扫到 ≠ 没问题**。
- **不做历史扫描**：已提交进 Git 历史的凭据由 `git log -S` 或平台侧 secret scanning 负责。

---

## 和别的工具什么关系

| 工具 | 差异 |
|---|---|
| gitleaks / trufflehog | 擅长全历史与高召回，但输出面向安全团队；Preflight 面向「提交这一刻」，报告带后果句与修复动作，且内置注入 / 弱加密规则 |
| detect-secrets | 只有凭据类规则，无语义规则、无编辑器内交互 |
| ESLint 安全插件 | 只覆盖 JS/TS，装一堆插件才成型；Preflight 覆盖配置、脚本、CI，零配置起步 |
| Snyk / Semgrep | 需要联网或账号；Preflight 完全离线，适合内网与客户环境 |

---

## 开发

```bash
npm run typecheck   # tsc -b
npm run lint        # eslint --max-warnings 0
npm test            # vitest（126 条用例）
npm run build       # dist/extension.js + dist/preflight-cli.cjs
npm run demo        # 生成可双击的 report-demo.html
```

```
src/core/            零依赖扫描内核（纯函数，扩展与 CLI 共用）
  packs/ts/          AST 规则（凭据 / 注入 / 动态执行 / 日志 / 弱加密）
  packs/config/      行级规则（配置凭据 / 凭据文件 / TLS）
  packs/actions/     GitHub Actions 规则
  secret-patterns.ts 凭据特征库与熵判定（两类规则共用，避免口径漂移）
src/extension/       VS Code 适配层（诊断 / 报告 / Quick Fix / 状态栏）
src/report/          Webview 报告（React，可单独打包成静态页）
src/cli/             pre-commit 命令行
docs/rules/          每条规则的说明（Quick Fix 直接打开）
```

新增规则：在对应 `packs/*/index.ts` 注册一个 `RuleDefinition`，补 `docs/rules/<id>.md`，再在 `src/extension/rule-titles.ts` 与 `src/report/rule-titles.ts` 加中文名——`tests/extension.test.ts` 会校验「每条规则都有文档」。

发布到官方插件库的完整步骤（publisher / PAT / 渠道 / 常见失败原因）见 `docs/PUBLISHING.md`。

---

## 许可证

MIT
