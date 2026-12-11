# CI 提权 · `ci-privilege-escalation`

> 严重度 **error** ｜ 规则包 GitHub Actions YAML ｜ 自 v0.1

## 为什么有这条规则

`pull_request_target` 是 GitHub 为"给 PR 打标签/留言"这类场景设计的**特权触发器**：它运行在**基仓库的上下文**里，**能读到 secrets**。一旦你在这种 workflow 里 checkout 了 PR 的代码并执行，就等于把仓库密钥交给任何提 PR 的人——这是公开仓库最经典的供应链入口。

## ❌ 反例

```yaml
on: pull_request_target
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          ref: ${{ github.event.pull_request.head.sha }}   # ← 检出 PR 代码
      - run: npm ci && npm test                             # ← 执行 PR 代码
        env:
          NPM_TOKEN: ${{ secrets.NPM_TOKEN }}               # ← secrets 在场
```

**为什么错**：攻击者只要在 PR 里改 `package.json` 的 `postinstall`，脚本就会在**有 secrets 的 runner** 上执行并外传——PR 本身看起来只是一次正常依赖升级。

## ✅ 正例

```yaml
on: pull_request          # 无 secrets 上下文；fork PR 默认拿不到密钥
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4      # 默认检出 PR 合并引用
      - run: npm ci && npm test
```

**为什么对**：`pull_request` 对 fork 默认不注入 secrets，即使执行 PR 代码也偷不到东西。

> 确需 `pull_request_target` 时（如给 PR 打标签）：**不要 checkout PR 代码**，只用 `github.event.pull_request.number` 这类**不可控元数据**调 API。

## 已知误报场景

| 场景 | 你确实需要这样写时 |
|---|---|
| `pull_request_target` 但只看元数据、不 checkout PR 代码 | **不会命中**（本规则要求同时满足检出/执行条件） |
| 被注释掉的 `# on: pull_request_target` | **不会命中**（行首 `#` 不匹配） |
| 私有仓库、可信任的内部 PR 流程 | `# sast-ignore-next-line: ci-privilege-escalation — 私有仓库，仅内部成员可提 PR` |

## 修复

1. **先止血**：把 workflow 改为 `pull_request`，或立刻移除 secrets 注入并吊销相关 token。
2. 检查历史：是否已有外部 PR 触发过该 workflow（`Actions` 运行记录可按事件类型筛选）。
3. 长期：把"需要 secrets 的检查"与"处理 PR 内容的检查"拆成两个 workflow。

## 相关

- GitHub Security Lab: Preventing pwn requests
- CWE-269: Improper Privilege Management
