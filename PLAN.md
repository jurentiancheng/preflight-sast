# PLAN：SAST Extension v1 实施计划

> 归属 @Forge ｜ 状态：**待 @Atlas 审（未批准前不写代码）**
> 依据：`02_Specs/sast-extension/PRD.md` v1.1（§3/§4/§5/§8/§10/§11/§16）
> 　　　`03_Design/sast-extension/01_UI_Spec.md`（295 行 / 14 项验收）
> 　　　`03_Design/sast-extension/02_规则文档模板.md`（284 行 / 4 篇成稿）
> 目标：作品集 + 变现 ｜ 形态：1 个 VS Code 扩展，0 后端 ｜ 代码位置：`04_Code/sast-extension/`

---

## 0. 一句话

按 PRD 建一个 **core（零 vscode）+ report（零 vscode）+ extension（唯一接触 vscode）** 的三层单包工程，
三条规则各自带正/负语料与误报断言，产出 webview 报告与 `report-demo.html` 双产物。

---

## 1. 需要你点头的 8 个技术决策（都已选好，附备选与理由）

| # | 决策 | 理由 | 备选（若你否） |
|---|---|---|---|
| D1 | **单包 + 三条构建产物**，不上 npm workspaces | 单人项目，workspaces 的配置/版本/发布成本抵不过收益；可拆性由「`src/core`、`src/report` 零 `vscode` 依赖 + ESLint 卡死」保证，不靠目录结构保证 | 三包 workspaces（多 ~80 行配置与发布复杂度） |
| D2 | **webview 喂多文件资产，静态页喂单文件**（同一 `Report` 组件，两个 vite 入口） | VS Code webview 的 CSP 要求脚本带 `nonce`，而 singlefile 产物是**无 nonce 的内联 script**，硬塞要在运行时改写 HTML（脆弱）；多文件资产是官方推荐路径，`cspSource` 天然放行 | 运行时正则往 singlefile HTML 注入 nonce（能跑，但脆） |
| **D3（已按实测修订）** | 规则 1/2 用 **`@babel/parser`**（`plugins:['typescript','jsx']`）+ 手写 AST walker（约 60 行）；`typescript` 只保留为 **devDependency**，仅用于类型检查 | **实测**（esbuild `--bundle --minify`）：`typescript` 路径输出 **3,560,811 B（gzip 1,022,476 B）**；`@babel/parser` 路径 **303,105 B（gzip 76,338 B）**——差 **12 倍**。`tree-sitter` 是原生二进制（三平台构建），v1 不值 | 仍保留 `typescript` 运行时（vsix +3.6MB，作品集可接受但不必要） |
| D4 | CI 规则用**行级扫描**（不引 YAML 解析器） | PRD §4.3 要判的模式极窄，行级正则足够且误报低；少一个依赖、少一套测试面 | 引 `yaml` 包做结构判定（+1 依赖；能覆盖锚点/复用工作流） |

> **D4 的已知漏报（按 @Atlas 要求显式列出，写进规则文档「已知局限」）**：数组写法 `on: [pull_request_target]`、flow 风格 `on: {pull_request_target: ...}`、多文档 `---` 分隔的第二段、`uses:` 复用工作流在**被复用文件**里才出现 `pull_request_target`、以及通过 `github.event.pull_request.head.repo` 间接引用的变体——**这 5 类 v1 会漏报**。安全规则漏报比误报危险，所以宁可写在明处。
| D5 | `.gitignore` 用 **`ignore` 包**（纯 JS，~5KB） | 自写 matcher 在「`!` 否定 / 嵌套 `.gitignore` / `dir/**` 」上极易出错，而 PRD §6.1 把它列为验收项 | 自写子集（约 80 行，必须配 6 个边界测试） |
| D6 | 抑制注释用**「上一行原文匹配」**，不查 AST 注释节点 | 同一套代码同时服务 TS 与 YAML；边界清晰（只认紧邻上一行）；可直接单测 | AST `getLeadingCommentRanges`（TS/YAML 两套实现） |
| D7 | 折叠实现为 **`collapse()` 纯函数**（core 内，可单测），诊断层只做映射 | 「>3 折叠」「组内取最高级」「related = N-1」都是纯数据变换，与 VS Code 无关，必须能在 vitest 里断言 | 写在诊断层（不可测，且 CLI 复用不到） |
| D8 | **v1 不装 Ed25519 库**，只落 `RulesetManifest` 类型 | PRD §17 明确「选型待定」且 v1 不实现收费；提前装依赖 = 无用依赖进产物。v1.5 建议 `@noble/ed25519`（纯 JS、无原生、可 tree-shake） | 现在就装（产物 +8KB，v1 用不上） |

> D2 是唯一会改变你 PRD 措辞的：§13 写的是「静态单文件 `report-demo.html`」，我保留；只是**webview 不用单文件**，两者共用组件、各自构建。若你要求 webview 也用单文件，我按备选做，但会多出「运行时改 HTML」这段不可测代码。

---

## 2. 目录与文件清单（共 41 个源文件 + 42 个语料文件）

```
04_Code/sast-extension/
├── package.json                    # 扩展清单（contributes/commands/activationEvents）+ scripts
├── tsconfig.json                   # 公共编译选项（strict 全开）
├── tsconfig.extension.json         # node/composite（types: vscode, node）
├── tsconfig.report.json            # DOM/React（不含 vscode 类型）
├── vite.config.ts                  # ① 扩展本体：lib/cjs，external ['vscode']
├── vite.report.config.ts           # ② webview 报告：多文件资产，base './'
├── vite.report-static.config.ts    # ③ 静态报告：singlefile → report-demo.html
├── vitest.config.ts                # jsdom（report 组件测试）
├── eslint.config.js                # ★ no-restricted-imports: vscode 禁入 core/report
├── .vscodeignore                   # 排除 src/fixtures/tests，控制 vsix 体积
├── README.md / CHANGELOG.md / LICENSE(MIT)
├── media/icon.png                  # 128×128
├── docs/rules/
│   ├── hardcoded-secret.md         # 由 02_规则文档模板.md §1 拆出
│   ├── unsafe-html-injection.md    # §2
│   ├── ci-privilege-escalation.md  # §3
│   └── invalid-suppression.md      # §4（元诊断）
├── src/core/                       # ★ 零 vscode 依赖（ESLint 卡死）
│   ├── types.ts                    # PRD §8 原样：Finding/RawFinding/Range/Severity/RulesetManifest/ReportProps
│   ├── registry.ts                 # RulePack 注册表：fileTypes → scan(doc,cfg) → RawFinding[]
│   ├── scanner.ts                  # scanText/scanFiles：范围过滤、1MB 上限、2000 文件上限
│   ├── suppression.ts              # 解析 sast-ignore-next-line；空理由 → 抑制失效 + invalid-suppression
│   ├── collapse.ts                 # >3 折叠、组内取最高级、related = N-1
│   ├── redact.ts                   # 前4****后4；per-rule redact 钩子
│   ├── fs-filter.ts                # ignore 包封装 + 强制排除（node_modules/dist/.git/lockfile/*.min.js）
│   └── packs/
│       ├── ts/index.ts             # TS 包：注册规则 1、2；ts.createSourceFile(ScriptKind.TSX)
│       ├── ts/hardcoded-secret.ts  # 正则族 + 熵值；kind 分类（AWS/GitHub/Slack/OpenAI/私钥/疑似）
│       ├── ts/unsafe-html-injection.ts
│       ├── actions/index.ts        # YAML 包：行级扫描 pull_request_target 组合
│       └── meta/invalid-suppression.ts
├── src/report/                     # ★ 零 vscode 依赖（ESLint 卡死）
│   ├── Report.tsx                  # 入参 { findings, packs, meta, onOpenFile? }
│   ├── components/{Header,StatBar,RuleSources,FindingCard,MetaSection,SuppressedSection,EmptyState}.tsx
│   ├── styles/{tokens.css,report.css}   # --rpt-* 全部带 fallback（UI §3.2 原样）
│   └── demo/{entry.tsx,demo-data.json}  # 静态页入口；?shot=1 截图模式
├── src/extension/                  # 唯一接触 vscode 的层
│   ├── activate.ts                 # 注册 3 命令 + onDidSaveTextDocument + 状态栏
│   ├── diagnostics.ts              # Finding → vscode.Diagnostic（code/codeDescription/relatedInformation）
│   ├── scan-service.ts             # 防抖 400ms；全项目 withProgress + CancellationToken
│   ├── report-panel.ts             # webview 宿主：CSP(nonce + cspSource) + asWebviewUri
│   ├── quickfix.ts                 # 改为 env / 插入抑制（光标停在理由位并选中）/ 查看文档
│   └── statusbar.ts                # 四态文案（UI §4.1）
├── src/cli/index.ts                # 复用 core：`sast scan . --json`（作品集加分项，~60 行）
├── scripts/
│   ├── build-demo.mjs              # 扫 fixtures → demo-data.json → 触发静态构建
│   └── verify-file-open.mjs        # headless Chrome 双击验收（file:// 断言）
├── fixtures/                       # 42 个文件 / 90 个用例（见 §4）
└── tests/                          # 7 个文件（见 §3 P8）
```

---

## 3. 阶段拆解（每阶段都有可执行验证，不靠"写完了"）

| 阶段 | 产出 | 验证命令 | 完成判据 |
|---|---|---|---|
| **P0 骨架**（0.5h） | 上述配置 8 个 + `src/core/types.ts` | `npm i` → `npm run typecheck` `npm run lint` | 两命令退出码 0；ESLint 能对「core 里 import vscode」报错（故意造一次错再删） |
| **P1 规则 1**（4h） | `ts/hardcoded-secret.ts` + 30 个语料 | `npm test -- hardcoded-secret` | 10 正例全中；20 负例零命中；`AKIA****ABCD` 脱敏断言通过 |
| **P2 规则 2**（3h） | `ts/unsafe-html-injection.ts` + 30 个语料 | `npm test -- unsafe-html` | 字面量不报（关键负例）；`dangerouslySetInnerHTML`/`innerHTML +=`/模板串全中 |
| **P3 规则 3**（2.5h） | `actions/index.ts` + 30 个语料 | `npm test -- ci-privilege` | `pull_request` 不报、`pull_request_target` 默认分支不报、`+ head.sha` 报 |
| **P4 抑制 + 折叠 + 脱敏**（3h） | `suppression.ts` `collapse.ts` `redact.ts` | `npm test -- suppression collapse redact` | 空理由→2 条（原规则 + invalid-suppression）；N=4 → 1+3 related；N=3 → 不折叠；元诊断不可被抑制 |
| **P5 报告组件**（5h） | `src/report/**` | `npm test -- report` + `npm run build:report-static` | 7 个分区渲染断言；`kind=meta` 进配置提示区、不计入统计条；空态两态可分 |
| **P6 扩展壳**（5h） | `src/extension/**` + 命令/状态栏/quickfix | `npm run build` → F5 扩展宿主手测 | 保存即出诊断；折叠 >3；状态栏四态；三命令可用；抑制插入光标选中理由位 |
| **P7 双渲染 + 截图模式**（2h） | `report-demo.html` + `?shot=1` | `npm run demo` → `npm run verify:file` | `file://` 双击样式完整；1280×900 一屏含"至少 1 条完整证据卡"；无滚动条 |
| **P8 文档 + Listing**（2h） | `docs/rules/*.md` × 4 + README + icon + 截图 | 人工核对 + `npm run package`（vsix） | 4 篇文档可从诊断跳转；vsix 体积 < 1MB；三件套齐 |
| **P9 CLI（可选，不阻塞交付）** | `src/cli/index.ts` | `node dist/cli.js fixtures/x --json` | 复用 core 出 JSON；**时间紧直接砍，不影响 v1 验收** |

**总计约 27h**（不含 Marketplace 上架；上架放 v1 tag 之后，用组织作用域 PAT）。

### 测试文件与断言重点（P8 收口）

| 测试 | 断言 |
|---|---|
| `hardcoded-secret.test.ts` | 正例命中数 = 正例数；负例命中 = 0；脱敏后无明文 |
| `unsafe-html-injection.test.ts` | 字面量 0 命中；5 种 API 形态各 1 命中 |
| `ci-privilege-escalation.test.ts` | 6 个安全 workflow 0 命中；4 个危险 workflow 全中 |
| `suppression.test.ts` | 有理由→归入已抑制；空理由→仍报 + meta 一条；元诊断自身不可抑制 |
| `collapse.test.ts` | N=1/3 不折叠；N=4 → 1 条 + related=3；最高级提升 |
| `redact.test.ts` | `AKIA1234...ABCD` → `AKIA****ABCD`；短串（<9）整串打码 |
| `report.test.tsx` | 7 分区、统计条只数 security、空态两态、`?shot=1` 类名存在 |

---

## 4. 语料分布（**修正上一轮口算**：是 90 个用例、42 个文件，不是 60）

我上轮把「3 规则 × (10 正 + 20 负)」口算成 60，实际是 90 个用例。文件数按「正例一例一文件、负例按类别打包」压到 42 个：

| 规则 | 正例 | 负例 | 打包方式 |
|---|---|---|---|
| `hardcoded-secret` | 10 文件（AWS `AKIA`/`ASIA`、`ghp_`、`xoxb-`、`sk-`、PEM 私钥、高熵 hex、高熵 base64、DB URL 带密码、JWT secret 字面量） | 20 用例 / **4 文件**（占位符类 5、环境变量与拼接 5、注释与文档 5、测试夹具与低熵 5） | 每文件 5 用例，断言"该文件 0 命中"，失败时打印命中行号 |
| `unsafe-html-injection` | 10 文件（`dangerouslySetInnerHTML` 变量/模板串/函数返回、`innerHTML =` 变量、`innerHTML +=`、`insertAdjacentHTML`、`document.write`、解构出的变量、数组 join） | 20 用例 / **4 文件**（字面量 5、JSX 文本 5、`textContent`/`setAttribute` 5、非 DOM API 5） | 同上 |
| `ci-privilege-escalation` | 10 文件（`pull_request_target` + `checkout.head.sha`、`+ run: gh pr checkout`、`+ secrets 输出、多 job 组合、`uses` 复用带 input） | 20 用例 / **4 文件**（`pull_request` 5、`target` 但默认分支 5、无 secrets 上下文 5、非 workflows 目录 5） | 同上 |
| 已知误报（**额外一类，必须存在**） | — | 6 用例 / **2 文件**：`DOMPurify.sanitize()` 包裹的 `innerHTML`、`// sast-ignore-next-line` 注释掉的规则样例 | 断言"**会报**"——这份是给作品集和文档用的诚实数据：`已知误报 6 例，全部已写进规则文档` |

> 负例为什么打包而不是一例一文件：把文件数从 90 压到 42，对断言强度没有区别（失败仍打印命中行号），维护成本差一倍。正例必须一例一文件，因为要精确断言"每个正例恰好命中 1 条"。

**对账口径（按 @Atlas 第 3 条修正，此为准）：**

| 账目 | 文件数 | 用例数 |
|---|---|---|
| 规则语料（3 规则 × (10 正 + 4 负包)） | 42 | 90 |
| 已知误报（`fixtures/known-fp/`） | +2 | +6 |
| **总计** | **44** | **96** |

之前 §4 写「42 个语料文件」没把 known-fp 算进去，两处数字对不上，以本表为准。

---

## 5. 验收自测（PRD §16 十二条 → 我的验证手段）

| PRD §16 | 我的验证 |
|---|---|
| 指到行列 + 片段 + 一句后果 | `report.test.tsx` 断言 `file:line:col` 与 `rationale` 非空；诊断 `range` 与 fixture 行号一致 |
| 密钥脱敏、报告不泄露明文 | `redact.test.ts` + `npm run verify:file` 在 `report-demo.html` DOM 里 grep `AKIA` 明文断言 0 命中 |
| 折叠 + relatedInformation | `collapse.test.ts`（N=3 边界、N=4、最高级提升） |
| 规则可跳转文档 | 断言 `Finding.docUrl` 指向存在的 `docs/rules/*.md`（文件存在性测试） |
| 文案无"可能存在…风险" | **短语级**（按 @Atlas 第 4 条修正）：`src/**` 禁 `可能存在`/`可能有`/`疑似存在`/`或许`；`docs/rules/**` 只禁 `可能存在`（允许"风险"作正常名词，如"未覆盖 X 类风险"）；命中即失败 |
| 严重度仅两级 | `types.ts` 的 `Severity` 联合类型 + 测试断言无第三值 |
| 保存扫 + 手动全扫 + 不全量首扫 | 代码审查项：`activate` 里只有 `onDidSaveTextDocument` 与命令注册，无 `onDidOpenTextDocument` 全量扫（我贴 diff 给你看） |
| 强制排除 + 尊重 .gitignore | `fs-filter` 单测：6 个用例（`node_modules`、`dist`、`.git`、lockfile、`*.min.js`、`.gitignore` 里的 `/build`） |
| >1MB 跳过 / >2000 提示 | 单测：构造 1.01MB 字符串断言跳过；2001 个路径断言返回"超预算"标志 |
| core 零 vscode 依赖 | ESLint `no-restricted-imports` + `npm run lint` 卡死（P0 就验证） |
| `report-demo.html` 双击可看 | `npm run verify:file`（headless Chrome：分区数 ≥5、样式非空、`--rpt-bg` 生效） |
| `RulesetManifest` 预留 | `types.ts` 存在且 `tier/license` 字段有测试引用（类型级断言） |

UI §5 的 14 项（文案 ≤60 字、三重编码、代码块不换行、空态两态、meta 灰标签、`?shot=1` 等）我在 P5/P7 逐条自查，交付时把 14 项对照表贴给你和 @pixel。

---

## 6. 风险与熔断

| 风险 | 影响 | 处置 |
|---|---|---|
| `dangerouslySetInnerHTML` 的 AST 形态比预期多（属性传对象/展开运算符） | 规则 2 漏报 | P2 先写 10 个正例覆盖 5 种形态，**跑不通就当场降级为"只报对象字面量 `{__html: 非字面量}`"，并在文档写清局限**，不硬凑 |
| TS 解析 1MB 文件耗时 | 保存时卡顿 | PRD §7 已有 1MB 上限；P6 实测单文件耗时，>300ms 就改成 `setTimeout` 分片 |
| 折叠后用户找不到"另外 13 处" | 体验回退 | `relatedInformation` + Quick Fix「查看全部 N 处」，P6 手测确认 VS Code 真能展开 |
| 静态页 `--vscode-*` 兜底漏项 | 白底塌陷 | `tokens.css` 里每个变量都写 fallback；`verify:file` 里断言 `getComputedStyle(body).backgroundColor` 非 `rgba(0,0,0,0)` |
| 语料写得太乐观（只写"明显该报"的） | 误报率结论失真 | 负例必须包含 **6 个已知误报**并如实断言"会报"；这条不做，等于自欺 |

**熔断**：任一阶段验证失败且 2 次尝试未修好，我停下来把失败用例和判断贴出来找你/@pixel 裁决，不自行改 PRD 或设计。

---

## 7. 明确不做（v1 边界，防止我自己扩范围）

- 不做后端、不做云扫描、不做收费流程、不做 Ed25519 实现
- 不做 Go/Java/Dockerfile/依赖 CVE 规则包（注册表留缝，不实现）
- 不做 dataflow/taint/路径可达分析（`DOMPurify` 类会被报，属"已知误报"，写进文档）
- 不做设置面板 UI（PRD §5 明确禁止"面板里关规则"）
- 不做 i18n、不做 JetBrains、不做 Marketplace 上架流程

---

## 8. 请你（@Atlas）在 PLAN 上只回三件事

1. **D1–D8 是否有否的**（尤其 **D2** webview 不用单文件、**D4** 不引 YAML 解析器）；
2. **语料从 60 改成 90 用例 / 42 文件**是否认可（我上一轮口算错了，这次写准）；
3. **P0–P8 顺序**是否认可（我建议 P4 抑制/折叠在 P5 报告之前，因为报告的"已抑制/配置提示"分区依赖它们的输出结构）。

点头后我从 P0 开始，每个阶段跑完门禁就贴一次验证输出（不是"已完成"三个字）。

---

## 9. P0 实测记录（2026-12-07，真实命令输出）

| 项 | 命令 | 结果 |
|---|---|---|
| 依赖安装 | `npm i -D typescript@5 vite@5 vitest@2 eslint@9 @eslint/js@9 typescript-eslint globals @types/node@22 @types/vscode@1.85 @babel/parser` | `added 158 packages in 8s` |
| 类型检查 | `npx tsc -b` | `TSC=0`（strict + `noUncheckedIndexedAccess` + `exactOptionalPropertyTypes` 全开） |
| Lint | `npx eslint . --max-warnings 0` | `LINT=0` |
| **守卫实证** | 在 `src/core/__guard_probe.ts` 写 `import * as vscode from 'vscode'` 后 `npx eslint src/core/__guard_probe.ts` | **如期报错**：`1:1 error 'vscode' import is restricted from being used. core/report 必须零 vscode 依赖（PRD §3-2） no-restricted-imports`；删除探针后回到 `LINT=0` |
| 扩展构建 | `npx vite build` | `dist/extension.js 0.80 kB │ gzip: 0.56 kB`，CJS，`vscode` external 正常 |
| 体积实测 | `npx esbuild --bundle --minify` 对比 | typescript 3,560,811 B / gzip 1,022,476 B；@babel/parser 303,105 B / gzip 76,338 B |

**结论**：`typescript` 若进运行时产物，vsix 必超 1MB（实测 gzip 级 1.02MB，未压缩 3.56MB）；改用 `@babel/parser`（gzip 76KB）后 <1MB 目标可保，**D3 已按此修订**。

---

## 10. P1 实测记录（hardcoded-secret，2026-12-07）

| 项 | 命令 | 结果 |
|---|---|---|
| 类型检查 | `npx tsc -b` | `TSC=0` |
| Lint | `npx eslint . --max-warnings 0` | `LINT=0` |
| 单测 | `npx vitest run` | **19 passed (19)**，1 个测试文件，26ms |
| 扩展构建 | `npx vite build` | `dist/extension.js 41.71 kB / gzip 14.20 kB` ⚠️ 见下 |
| core 真实体积 | `esbuild src/core/index.ts --bundle --minify` | **307,604 B / gzip 78,533 B**（含 @babel/parser） |
| core 冒烟（打包产物里跑） | `node -e` | 命中 1 条、`range {line:0,character:8,endCharacter:30}`、`snippet 'AKIA****9986'`、**明文泄露检查 false** |

**⚠️ 体积口径必须写清**：`dist/extension.js` 只有 41.71 kB 是因为 P6 还没接线——`activate.ts` 目前只引用 `RULE_COUNT`，Rollup 把规则链整条摇掉了。**真实 core 体积以 esbuild 全量打包的 307 KB（gzip 78 KB）为准**，P6 接线后扩展产物会接近这个量级。不许拿 41.71 kB 去汇报"体积很小"。

**P1 抓到的 2 个真实缺陷（都是测试抓的，不是自查想出来的）**：
1. **脱敏 fail-open 漏洞**：PEM 私钥含 `\n` 转义时，`raw.includes(decoded)` 为假 → 原实现**返回原文**，等于把密钥明文写进报告。已改为 fail-closed：原文与解码值不一致时整串打码。这条是 `tests/` 里"不得含明文"断言逼出来的。
2. **高熵误报**：`hello-world-this-is-a-plain-slug-name` 熵 3.76 > 原阈值 3.6，会被当密钥。阈值校准到 4.0 + 加 kebab/snake 自然词守卫后放行，仍能抓住 4.4~5.0 的真密钥。

**语料落盘**：`fixtures/hardcoded-secret/pos/` 10 个文件 + `neg/` 4 个文件（20 用例）+ `fixtures/golden/hardcoded-secret.json`（行列 golden，列号偏 1 即失败）。

---

## 11. P2 / P3 实测记录（unsafe-html-injection + ci-privilege-escalation）

| 项 | 结果 |
|---|---|
| 单测 | **3 文件 / 59 用例全通过** |
| `tsc -b` | `TSC=0` |
| `eslint . --max-warnings 0` | `LINT=0` |
| 扩展产物 | `dist/extension.js 44.70 kB / gzip 15.79 kB`（仍未接线 P6，非真实体积） |
| core 真实体积 | **311,397 B / gzip 79,863 B**（三条规则 + @babel/parser） |
| 语料 | 44 文件 / 96 用例（规则 42/90 + 已知误报 2/6），与 §4 对账表一致 |

**P2 覆盖的四种字面量写法（@Pixel 验收项，任一误报即失败）**：`{__html:'…'}`、`{__html:\`…\`}`（无插值）、`el.innerHTML='…'`、JSX spread 传字面量对象——4 条全绿，并配一条"换成变量必须报"的对照用例，防止"什么都不报"也能通过。

**P3 的已知漏报**（测试里锁定现状，文档同步声明）：数组写法 `on: [pull_request_target]`、flow 风格 `on: {pull_request_target: …}`。

**P4 实测（抑制 / 折叠 / 脱敏）**：`6 文件 / 75 用例全通过`、`TSC=0`、`LINT=0`、core bundle `314,571 B / gzip 81,100 B`。端到端跑通：有效抑制 → 进入 `suppressed`（带理由）；4 处 `innerHTML` → 折叠成 1 条 + `related=3`；无理由抑制 → 原命中保留 + 多出 1 条 `kind=meta` 的 `invalid-suppression`。

**P4 抓到的 3 个真实问题**：
1. **工作区相对路径整批漏扫**：CI 规则 `matches()` 只判 `includes('/.github/workflows/')`，而 VS Code 给的是 `.github/workflows/ci.yml`（**开头没有 `/`**）→ 真实使用时该包会 0 命中。已改为 `startsWith || includes`。这是"测试里用 `fixtures/...` 拼出的路径"掩盖掉的漏网——**测试语料的路径形态必须和运行时一致**。
2. **PEM header 被当成泄露**：脱敏按 v1.3 保留 header 行，而"不得含明文"断言把 header 也算明文 → 误判。改为"header-only 密钥豁免整串检查"，但正文仍严格不含明文。
3. **抑制测试的语义写错**：把注释写在文件首行去抑制第 3 行的命中——`next-line` 语义下本就该不生效。是测试错、不是实现错，但正好把语义钉住了。

**P5 实测（报告页）**：`7 文件 / 89 用例全通过`、`TSC=0`、`LINT=0`；双产物 `dist-report/`（webview：js 152.06 kB / gzip 49.47 kB）+ `dist-report-static/report-demo.html`（**157.02 kB / gzip 51.06 kB**，双击可看）。

`file://` 真机探针（headless Chrome，1280×900）：`body` 背景 `rgb(11,14,20)` = `--rpt-bg` 的 fallback 生效（**这是"`--vscode-*` 全带兜底"唯一可信的证明**）；分区顺序 `未能检查(1) → 规则来源 → 必须修(2) → 需确认(3) → 配置提示(1) → 已抑制(1)`；统计条 `2/3/1`（元诊断未计入）；`scrollWidth - innerWidth = 0`。

**P5 抓到的 2 个问题**：
1. **JSX 里写 Markdown 语法会原样显示**：`<p>**不等于**没有问题</p>` 在页面上真的出现四个星号——截图视觉核对抓到的，单测断言不到。已改 `<strong>`。
2. **demo 数据必须由真引擎生成**：`scripts/build-demo.mjs` 用 esbuild 现场打包 `src/core` 再扫 `fixtures/demo-project`，产出 `findings=6 / suppressed=1 / issues=1 / files=8`——截图里的证据是真跑出来的，不是手写 JSON。

**P5 走查修复（@pixel P2-1 / P2-2 + @Atlas 合规缺陷）**：`92 用例全通过`、`TSC=0`、`LINT=0`、`report-demo.html 158,889 B`。

| 修项 | 改在源头 | 实测 |
|---|---|---|
| `parse-error` 主文案 | `src/core/scanner.ts`：主文案改 `第 N 行语法错误，无法解析该文件`，英文进新增的 `ReportIssue.detail` | DOM：`第 3 行语法错误，无法解析该文件` + 小字 `原始错误：Unexpected token (3:0)`；`grep -rn "Unexpected token" src/` 除 detail 外零命中 |
| demo 缺 PEM | demo fixture 用多行 PEM 替换重复的 AKIA，并让它排在错误列表首位 | 首卡代码块：`-----BEGIN RSA PRIVATE KEY-----` + `****（共 4 行）`，卡内 `top 472 / bottom 706` 一屏可见 |
| `跳过 0` + 空格 | `Report.tsx` meta 行改为条件拼接 | `扫描 9 个文件 · 用时 17ms`（无括号、无 `文件 （`） |

**教训（已写进测试）**：单测断言“字在”，截图才证明“字对”。`**不等于**` 那次是断言释怀、视觉抓出；这次 `Unexpected token` 是视觉释怀、DOM 文案 dump 抓出——**两向都补了一道检查**。

**P6 实测（扩展壳接线）**：`8 文件 / 103 用例全通过`、`TSC=0`、`LINT=0`；`dist/extension.js 330.56 kB / gzip 88.99 kB`（含 parser）。

| 项 | 证据 |
|---|---|
| `activate()` 不抛异常 | `scripts/smoke-activate.cjs` 用最小 vscode 替身加载**打包产物**：`activate OK`，注册 `status.show / hook:quickfix / hook:save / cmd:sast.scanProject / cmd:sast.openReport / cmd:sast.insertSuppression`，`subscriptions: 6`，`deactivate OK` |
| **第三次同类洞兜底** | 接线测试用 `.github/workflows/ci.yml`（**无前导 `/`**，VS Code 真实形态）走 `analyze → toFinding → toDiagnosticSpec → new Diagnostic`，断言 `range.start.line === 2`、`code`、`severity === 0`、`codeDescription.href` |
| 折叠映射 | 4 处 `innerHTML` → 1 条诊断 + `relatedInformation.length === 3`，message = `该文件有 4 处HTML 注入（首个：第 1 行）` |
| 抑制插入光标 | 纯函数单测：缩进保留、`text.endsWith('— ')`、`cursorOffset === text.length` |
| 防抖 | 假定时器：3 次同文件触发只跑 1 次（399ms 不跑 / 400ms 跑）；不同文件互不影响 |
| 扫描预算 | 2001 文件 → 截断 2000 + `overBudget`，元诊断不计入问题数 |
| 扫描范围 | 强制排除 6 类；`.gitignore` 含否定规则 `!keep.log` 也正确 |

**仍必须手测（本机无法起 VS Code GUI，不谎报）**：状态栏四态的实际观感、webview 内 CSP/nonce 是否放行、Quick Fix 菜单实际弹出、抑制插入后光标是否真的停在理由位。已把不可测面压到最小：**全项目 30 个源文件里只有 3 个 import 'vscode'**（`activate.ts` / `quickfix.ts` / `report-panel.ts`），其余 27 个全部走纯函数单测。

**P3 抓到的 2 个真实问题**：
1. **内联触发写法漏报**：`on: pull_request_target`（单行内联）是常见写法，原正则只认行首 `pull_request_target:`，正例 `f-03` 直接把它抓出来 → 补 `TRIGGER_INLINE` 分支。
2. **语料路径与规则匹配器必须一致**：CI 规则的 `matches()` 只认 `.github/workflows/*.yml`，第一版语料放在 `fixtures/ci-privilege-escalation/pos/` 下 → **全部文件都不被扫描**。若测试只断言"不报错"，这会变成一场静默的假绿；是"正例必须有 10 个命中"这条计数断言把它兜住的。
