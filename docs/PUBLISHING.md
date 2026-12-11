# 发布到 VS Code Marketplace（官方插件库）

> 面向本仓库的实操清单。命令都在 `sast-extension/` 下执行。
> 源码仓库：<https://github.com/jurentiancheng/preflight-sast>

## 0. 发布前必须补齐的一件事

| 项 | 现状 | 要做什么 |
|---|---|---|
| `publisher` | `preflight-security`（占位） | 在 Marketplace 注册同名 publisher；**已存在的 ID 无法抢注**，若被占用就改 `package.json` 里的 publisher 与 `vsce login` 的参数 |
| `repository` | ✅ 已指向 <https://github.com/jurentiancheng/preflight-sast> | 无需操作；`homepage` / `bugs` 已同步指向该仓库 |

扩展在市场里的**永久 ID** 是 `<publisher>.<name>`（当前为 `preflight-security.preflight-sast`），发布后不可更改，改名等于重新上架。

发包前自查：

```bash
npm run typecheck && npm run lint && npm test && npm run test:e2e
npx vsce ls --no-dependencies     # 确认 src/tests/fixtures 没被打进去
```

## 1. 注册 publisher

1. 用 Microsoft 账号登录 <https://marketplace.visualstudio.com/manage>
2. **Create publisher**：填 ID（即 `publisher` 字段）、显示名
3. ID 一旦创建就成为扩展 URL 的一部分，且不能改

## 2. 创建 PAT（唯一容易卡住的一步）

1. 打开 <https://dev.azure.com> → 右上角用户设置 → **Personal access tokens** → New Token
2. **Organization 必须选 `All accessible organizations`**（选具体组织会 401，这是最高频的失败原因）
3. **Scopes 选 Custom defined → 勾 `Marketplace` → `Manage`**（只勾 Acquire 不够）
4. 有效期按需（CI 用建议 90 天并设提醒），复制 token（只显示一次）

## 3. 登录并发布

```bash
npx vsce login preflight-security      # 粘贴上一步的 PAT
npx vsce publish --no-dependencies
```

`vsce publish` 会自动：

- 执行 `vscode:prepublish` → `npm run demo && npm run build`（产出 `dist/extension.js` + `dist/preflight-cli.cjs`）
- 按 `.vscodeignore` 过滤（`src/`、`tests/`、`fixtures/`、`scripts/`、`*.ts` 不会进包）
- 上传并递增版本（也可显式指定：`vsce publish patch|minor|major` 或 `vsce publish 0.3.1`）

## 4. 发布后核对

- 市场页：`https://marketplace.visualstudio.com/items?itemName=preflight-security.preflight-sast`
- 管理页可看安装量、评分、Q&A、版本历史；可编辑 README（改完需重新发布才生效）
- 直接用市场版验证一遍安装与 CLI：

```bash
code --install-extension preflight-security.preflight-sast
ls ~/.vscode/extensions/preflight-security.preflight-sast-*/dist/preflight-cli.cjs
```

## 5. 后续版本

```bash
npm version patch        # 或 minor / major
npm run test:e2e         # 用新版本号重新打包并跑真实宿主验证
npx vsce publish --no-dependencies --skip-duplicate
```

CI 里推荐：

```yaml
- run: npx vsce publish --no-dependencies --skip-duplicate -p "$VSCE_PAT"
```

`--skip-duplicate` 让「版本已存在」不报错，重跑流水线安全。

## 6. 常见失败原因

| 现象 | 原因 |
|---|---|
| `401 Unauthorized` / `TF400813` | PAT 的 Organization 不是 `All accessible organizations`，或 scope 没有 `Marketplace > Manage`，或 token 过期 |
| `403 Forbidden` / publisher 不存在 | `package.json` 的 `publisher` 与市场里注册的 ID 不一致 |
| `Extension 'x' already exists` | `name` 被占用；换 `name`（也就换了永久 ID） |
| 打包时提示包含 secret / `.env` | vsce 4.x 内置密钥扫描；确认没有把 `.env` 放进包（本项目已被 `.vscodeignore` 与 `.gitignore` 挡住） |
| README 图片裂开 | 市场不加载本地相对图片；图片走 HTTPS 绝对地址，或用 `--baseImagesUrl` 指向公开仓库 |
| 安装后命令面板没有 SAST 命令 | `engines.vscode` 与用户版本不匹配（本项目要求 ≥ 1.85） |

## 7. 第二渠道（可选）

| 目标 | 做法 |
|---|---|
| VSCodium / 内网 IDE（Open VSX） | `npx ovsx publish preflight-sast-0.3.0.vsix -p <openvsx-token>`（先在 <https://open-vsx.org> 用 GitHub 登录并签 Publisher Agreement） |
| 完全离线 / 客户内网 | 直接分发 `preflight-sast-<version>.vsix`：`code --install-extension <file>.vsix` |
| 预发布通道 | `npx vsce publish --pre-release --no-dependencies`，用户需在扩展页选择「切换到预发布版本」 |

## 8. 信任与合规建议

- **verification**：市场支持域名验证（publisher 页 → Verified publisher），企业用户更愿意装。
- **README 首页信息**：一句话价值主张、规则表、隐私声明（「零网络、不上传源码」）——这三项直接影响安装转化，当前 README 已具备。
- **CHANGELOG 与版本语义**：规则语义变化（新增/收紧）用小版本号，误报修复用补丁号，别用补丁号悄悄加规则。
- **不要在扩展里做遥测**：本项目的卖点就是离线，任何上报都会与 README 的承诺冲突。
