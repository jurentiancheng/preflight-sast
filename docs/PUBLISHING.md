# 发布到 VS Code Marketplace（官方插件库）

> 扩展 ID：`preflight-security.preflight-sast`
> 源码：<https://github.com/jurentiancheng/preflight-sast>
> 命令都在 `04_Code/sast-extension` 下执行（该目录已是指向 GitHub 的独立仓库）

## 0. 名称与可用性（2026-12-11 实测）

| 项 | 值 | 状态 |
|---|---|---|
| publisher | `preflight-security` | **未占用** —— `marketplace.visualstudio.com/publishers/preflight-security` 返回 404（同法查 `ms-python` 返回 200，说明该判断有效） |
| name | `preflight-sast` | 市场无同名扩展（gallery 按 name 精确查询 0 条） |
| 永久 ID | `preflight-security.preflight-sast` | 发布后不可改 |
| 市场页 | `https://marketplace.visualstudio.com/items?itemName=preflight-security.preflight-sast` | 发布后生效 |

**为什么用 `preflight-security` 而不是个人 ID**：publisher 是命名空间，不是产品名。它描述能力（提交前安全快检）而不绑定个人账号，后续 `preflight-secrets`、`preflight-ci` 可挂在同一 publisher 下共享信任与安装量。可用性只在「创建那一刻」有效，先建先得。

## 1. 创建 publisher

1. 打开 <https://marketplace.visualstudio.com/manage>，用 Microsoft 账号登录（建议与 VS Code 同一账号）
2. 首次进入会要求创建 publisher：
   - **ID**：`preflight-security` —— 必须与 `package.json` 的 `publisher` 完全一致（小写 + 连字符）
   - **Name**（显示名）：`Preflight Security`
3. 创建后立即生效：<https://marketplace.visualstudio.com/publishers/preflight-security>

ID 创建后不可修改；改 ID 等于换扩展永久 ID，等于重新上架。

## 2. 创建 PAT（唯一容易卡住的一步）

1. 打开 <https://dev.azure.com> 登录（同一微软账号）。没有组织时先建一个免费组织，名字随意、不对外
2. 右上角用户设置 → **Personal access tokens** → **New Token**
3. Name `preflight-vsce`，Expiration 90 天（到期需重发，设日历提醒）
4. **Organization 选 `All accessible organizations`** —— 选具体组织会 401，最高频失败原因
5. **Scopes**：Custom defined → 勾 **`Marketplace` → `Manage`**（只勾 Acquire 不够）
6. Create 后立刻复制（只显示一次）

## 3. 发布

```bash
cd /Users/liuxuan/Documents/knowledgeBase/knowledge_base/100_Projects/001_OPC/04_Code/sast-extension

npx vsce login preflight-security          # 粘贴第 2 步的 PAT
npm run typecheck && npm run lint && npm test && npm run test:e2e

npx vsce publish --no-dependencies
```

`vsce publish` 依次：执行 `vscode:prepublish`（demo + 两份 vite 构建）→ 按 `.vscodeignore` 过滤（`src/`、`tests/`、`fixtures/`、`scripts/` 不进包）→ 上传 → 进入市场审核。

预期最后一行：`DONE  Published: preflight-security.preflight-sast@0.3.0`

首次发布要过自动扫描与人工审核，通常几分钟到 1～2 天；期间扩展页可能显示 verifying。不带版本参数时发布 `package.json` 里的当前版本。

## 4. 验证线上版本

```bash
code --install-extension preflight-security.preflight-sast
code --list-extensions --show-versions | grep preflight
ls ~/.vscode/extensions/preflight-security.preflight-sast-*/dist/preflight-cli.cjs
```

管理页 <https://marketplace.visualstudio.com/manage> 可看安装量、评分、Q&A 与版本历史；改 README 需重新发布才对外生效。

## 5. 后续版本

```bash
npm version patch -m "chore: release %s"    # 或 minor / major
git push --follow-tags
npx vsce publish --no-dependencies
```

或一步到位（vsce 自己调 `npm version` 建提交与标签，记得随后 push）：

```bash
npx vsce publish --no-dependencies patch
```

CI 里：

```yaml
- run: npx vsce publish --no-dependencies --skip-duplicate -p "$VSCE_PAT"
```

`--skip-duplicate` 让「版本已存在」不报错，重跑流水线安全。

## 6. 失败对照表

| 现象 | 原因 |
|---|---|
| `401 Unauthorized` / `TF400813` | PAT 的 Organization 不是 `All accessible organizations`，或 scope 缺 `Marketplace > Manage`，或 token 过期 |
| `403 Forbidden` / publisher 不存在 | `package.json` 的 `publisher` 与市场注册的 ID 不一致（大小写也要一致） |
| `Extension 'preflight-sast' already exists` | name 被占用；换 name（也就换了永久 ID） |
| 打包时报包含 secret / `.env` | vsce 4.x 内置密钥扫描；本项目已被 `.vscodeignore` 与 `.gitignore` 挡住 |
| README 图片裂开 | 市场不加载本地相对图片；用 HTTPS 绝对地址或 `--baseImagesUrl` |
| 已发布但搜不到 | 审核中；或 displayName / keywords 与搜索词差太远（改 README 与 keywords 后重新发布） |
| 安装后命令面板没有 SAST 命令 | `engines.vscode` 与用户版本不匹配（本项目要求 ≥ 1.85） |

## 7. 第二渠道（可选）

| 目标 | 做法 |
|---|---|
| VSCodium / 内网 IDE（Open VSX） | `npx ovsx publish preflight-sast-0.3.0.vsix -p <openvsx-token>`（先在 <https://open-vsx.org> 用 GitHub 登录并签 Publisher Agreement） |
| 完全离线 / 客户内网 | 直接分发 `preflight-sast-<version>.vsix`：`code --install-extension <file>.vsix` |
| 预发布通道 | `npx vsce publish --pre-release --no-dependencies`，用户需在扩展页手动切到预发布 |

## 8. 上架前自查清单

- [ ] publisher 已创建，且与 `package.json` 的 `publisher` 完全一致
- [ ] `version` 大于线上已有版本
- [ ] CHANGELOG 有对应版本条目
- [ ] README 首屏能回答「是什么 / 拦什么 / 怎么装 / 是否联网」
- [ ] `media/icon.png` 为 128×128 PNG（已满足）
- [ ] `repository` / `homepage` / `bugs` 已指向公开仓库（已满足）
- [ ] 本地 `typecheck` / `lint` / 127 单测 / e2e 7/7 全绿
- [ ] `npx vsce ls --no-dependencies` 中不含 `src/`、`tests/`、`fixtures/`、`scripts/`
- [ ] 包内没有 `.env` 或真实凭据（vsce 会拦，GitHub push protection 也会拦）

## 9. 信任与合规

- **Verified publisher**：publisher 页可做域名验证，企业用户更愿意装。
- **不要加遥测**：本项目的卖点就是离线，任何上报都与 README 的「零网络、不上传源码」冲突。
- **版本语义**：新增 / 收紧规则走 minor，误报修复走 patch；不要用补丁号悄悄加规则。
- **名字撞车提醒**：市场里 `preflight` 一词已有 20+ 个扩展（SF Preflight、AI Preflight、MCP Preflight…）。我们的差异性在「提交前 + 凭据为主 + 零网络 + CLI 闸门」，README 首屏与 keywords 要突出这几点，否则容易被归到「又一个 preflight 工具」。
