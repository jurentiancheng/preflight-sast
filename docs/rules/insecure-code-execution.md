# 动态代码执行 · `insecure-code-execution`

> 严重度 **warning** ｜ 规则包 JS / TS ｜ 自 v0.2

## 为什么有这条规则

大模型在实现公式计算、规则引擎或宽松 JSON 解析时，经常顺手生成 `eval(input)` 或 `new Function(body)`。只要输入能被 URL 参数、表单内容或远端接口影响，攻击者就能以应用权限执行任意 JavaScript 代码。

## ❌ 反例

```ts
export function calcFormula(expr: string) {
  return eval(expr);
}
```

**为什么错**：`eval` 会把任意字符串当作代码解析并执行，即使只想算加减乘除，也足以触发 XSS（浏览器端）或任意命令执行（Node 端）。

## ✅ 正例

```ts
export function parsePayload(raw: string) {
  return JSON.parse(raw);
}
```

**为什么对**：数据解析用 `JSON.parse`，动态路由/策略用 `Map` / `switch` 映射表；复杂数学公式使用纯词法解析器而非脚本求值。

## 已知误报场景

| 场景 | 你确实需要这样写时 |
|---|---|
| 沙箱编译产物或内部 DSL 测试用例 | `// sast-ignore-next-line: insecure-code-execution — 仅限离线构建测试，不接收用户输入` |

## 修复

1. 解析结构化数据一律使用 `JSON.parse`。
2. 动态调度改用函数映射表 `Record<string, Handler>`。
3. 公式求值改用专门的安全表达式解析库（不做任意 JS 求值）。

## 相关

- CWE-95: Improper Neutralization of Directives in Dynamically Evaluated Code ('Eval Injection')
