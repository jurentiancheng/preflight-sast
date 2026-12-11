# SQL 注入 · `sql-injection`

> 严重度 **error** ｜ 规则包 JS / TS 规则包 ｜ 自 v0.3

## 为什么有这条规则

大模型写 CRUD 的默认形态是把变量插进 SQL 模板串。参数化查询难写一点点，拼接字符串却「看起来更直观」，于是注入成了生成代码里最高频的真实漏洞。这类代码一旦上线，一条 `?id=1 OR 1=1` 就能翻完整张表。

三条判据同时满足才报，避免把 `querySelector`、`array.query` 之类的重名方法算进来：

1. 被调方法属于常见查询入口（`query` / `execute` / `raw` / `$queryRaw` …）；
2. 实参不是纯字面量（`'a' + 'b'` 这种常量拼接仍算安全）；
3. 静态部分含有 SQL 关键字（`select` / `insert` / `update` / `delete` / `where` …）。

`$queryRawUnsafe` / `$executeRawUnsafe` 按名称即视为不安全：传变量就报。

## ❌ 反例

```ts
db.query(`SELECT * FROM users WHERE id = ${id}`);
pool.query('SELECT * FROM t WHERE name = "' + name + '"');
prisma.$queryRawUnsafe(`SELECT * FROM ${table}`);
```

**为什么错**：变量直接成为 SQL 语法的一部分，攻击者可以改写查询结构，而不是提供一个值。

## ✅ 正例

```ts
db.query('SELECT * FROM users WHERE id = ?', [id]);
prisma.user.findMany({ where: { id } });                 // ORM 自带参数化
const sort = SORTABLE[req.query.sort] ?? 'id';           // 动态标识符走白名单
db.query(`SELECT * FROM users ORDER BY ${sort}`);
```

## 已知误报场景

| 场景 | 你确实需要这样写时 |
|---|---|
| 表名 / 排序字段来自白名单映射（不是用户原文） | `// sast-ignore-next-line: sql-injection — 取值来自 SORTABLE 白名单` |
| 迁移脚本拼接固定常量 | 常量拼接本身不会报；确需豁免时同上 |

> 注：本规则不做跨函数数据流分析。语句在别处拼好后传入 `db.query(sql)` 的情况不会被识别——这类写法请在评审时人工确认。

## 修复

1. 改为占位符 + 参数数组（各驱动写法不同：`?` / `$1` / `:name`）。
2. 动态表名、排序、列名走白名单映射，绝不拼接用户原文。
3. 数据库账号按最小权限授权，去掉多余的 `DROP` / 跨库权限，缩小注入后的破坏面。

## 相关

- CWE-89: SQL Injection
- 姊妹规则：`command-injection`（同一类「拼接即执行」的缺陷）
