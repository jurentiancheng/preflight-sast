# Preflight — Pre-Commit Security Check

[中文说明](https://github.com/jurentiancheng/preflight-sast/blob/main/README.zh-CN.md)

**Stop model tokens, server passwords and AI "just make it run" shortcuts before they reach `git commit`.**

Preflight is a 100% offline security check for AI-generated codebases. It runs in the editor and on the command line, points at the exact `file:line:col`, and shows redacted evidence — never the credential itself.

![MIT](https://img.shields.io/badge/license-MIT-blue) ![offline](https://img.shields.io/badge/network-none-success) ![rules](https://img.shields.io/badge/rules-11-informational)

- **Offline by design** — no backend, no telemetry, no network calls, no source code ever leaves the machine.
- **Zero configuration** — install and it scans; no rule files, no platform to connect.
- **Pinpoint evidence** — every finding carries position, redacted snippet, consequence and fix; more than 3 hits of the same rule in one file collapse into one entry.
- **Fail-closed redaction** — `AKIA****9986`, connection strings with only the password masked, PEM bodies replaced by a line count.
- **Two front ends** — VS Code extension (diagnostics + interactive report) and a CLI that actually blocks `git commit`.

---

## Why this exists

AI coding assistants fail on credentials in three predictable ways, and human review is exactly where those get missed:

1. **Model tokens land in config** — `OPENAI_API_KEY=sk-...`, `ANTHROPIC_API_KEY`, Aliyun / Tencent Cloud access keys written into `.env`, `config.json`, `docker-compose.yml` or MCP configs.
2. **Server credentials land in scripts** — `SSH_PASSWORD=`, `postgres://admin:***@10.0.1.5/prod`, cloud secrets pasted into deploy scripts and notebooks.
3. **"Make it run" compromises** — TLS verification disabled, variables concatenated into SQL or shell commands, `eval` on user input, `Math.random()` for password-reset tokens.

None of these are architectural problems. They are facts that become irreversible the moment you `git push`: **deleting the line does not revoke the key.** Preflight turns them into an actionable fix while the code is still on your machine.

---

## What it catches

3 rule packs — 11 rules plus 1 meta diagnostic.

| Rule | Severity | Files | Catches |
|---|---|---|---|
| `hardcoded-secret` | error | JS / TS / JSX / TSX | API keys, private keys, credentialed URLs, high-entropy strings in source |
| `config-secret-leak` | error | `.env`, json/yaml/toml/ini/properties, sh/ps1/bat, py/rb/php/java/go, tf/tfvars, xml, ipynb | Tokens and server passwords in config, scripts and infra files |
| `committed-secret-file` | error | `.env`, `id_rsa`, `*.pem`, `*.key`, `*.jks`, `.npmrc`, … | The credential file itself, when it is not covered by `.gitignore` |
| `sql-injection` | error | JS / TS | Non-literal values interpolated into SQL (`db.query` with a template string) |
| `command-injection` | error | JS / TS | `exec(variable)`, `spawn(…, { shell: true })` with non-constant arguments |
| `unsafe-html-injection` | warning | JS / TS / TSX | `innerHTML`, `dangerouslySetInnerHTML`, `document.write` with non-constant values |
| `insecure-code-execution` | warning | JS / TS | `eval(variable)`, `new Function(variable)` |
| `secret-in-logs` | warning | JS / TS | `console.log(password)`, `logger.info(token)`, `{ token }` shorthand |
| `weak-crypto` | warning | JS / TS | `Math.random()` for tokens, md5/sha1 for passwords, `createCipher` without an IV |
| `tls-verify-disabled` | error | JS / TS + config, scripts, Go / Python / Java / Terraform | `rejectUnauthorized: false`, `verify=False`, `curl -k`, `NODE_TLS_REJECT_UNAUTHORIZED=0` |
| `ci-privilege-escalation` | error | `.github/workflows/*.yml` | `pull_request_target` combined with PR-controlled context |
| `invalid-suppression` | warning | any scanned file | A `sast-ignore-next-line` without a reason — the suppression does not apply |

Each rule ships its own document with bad/good examples and a false-positive recipe. The "Rule docs" quick fix opens it next to the finding.

---

## See it in action

![Preflight report panel](https://raw.githubusercontent.com/jurentiancheng/preflight-sast/main/docs/img/report-panel.png)

The webview report groups findings by severity, shows the exact position, the consequence of leaving it, and the fix — with the evidence masked and files that could not be checked listed separately ("not scanned" is never reported as "clean").

---

## Quick start

### Install

- **From the Marketplace** — search for **Preflight** in the Extensions view.
- **From a VSIX** — `code --install-extension preflight-sast-0.3.0.vsix`
- **From source**

```bash
npm install
npm run build      # dist/extension.js + dist/preflight-cli.cjs
npm run package    # preflight-sast-<version>.vsix
```

### In the editor

| Action | How |
|---|---|
| Scan on save | Saving a `.ts/.tsx/.js/.jsx/.yml/.json/.py/.sh/.env/.pem/…` file scans it (400 ms debounce, non-blocking) |
| Scan staged files | Shield button in the Source Control title bar, or command `sast.scanStaged` |
| Scan the project | Command `sast.scanProject` — respects `.gitignore`, always skips `node_modules`/`dist`/`.git`/lockfiles/`*.min.js` |
| Open the report | Click the status bar item, or command `sast.openReport` |
| Jump or fix | Click any report row; the diagnostic quick fix inserts a suppression or opens the rule doc |

### On the command line (the actual commit gate)

Editor diagnostics are advice — `git commit` still goes through. `npm run build` also emits `dist/preflight-cli.cjs`, which exits `1` on any error:

```bash
$ node dist/preflight-cli.cjs          # no args = staged files
Preflight 安全快检 · 2 个文件

  error  src/config/aws.ts:3:16  硬编码密钥
          AKIA****9986
   warn  src/components/Rich.tsx:2:32  HTML 注入
          dangerouslySetInnerHTML={{ __html: html }}

1 个错误，1 个警告
已在提交前拦下：修复 error 后重试；确属误报可用 `// sast-ignore-next-line: <ruleId> — 理由` 抑制。
```

Pass explicit paths to check only those files: `node dist/preflight-cli.cjs src/a.ts config/b.yml`.

Wire it into Git — no dependencies required:

```bash
mkdir -p .preflight && cp ~/.vscode/extensions/preflight-security.preflight-sast-*/dist/preflight-cli.cjs .preflight/
cat > .git/hooks/pre-commit <<'EOF'
#!/bin/sh
node ./.preflight/preflight-cli.cjs
EOF
chmod +x .git/hooks/pre-commit
```

The same file works from Husky's `.husky/pre-commit`, or from CI (`--skip-duplicate` makes retries safe).

---

## Evidence is redacted, fail-closed

Nothing usable ever appears in a report, a diagnostic or a log line:

| Form | Shown as | Notes |
|---|---|---|
| Single-line token | `AKIA****9986` | first 4 + `****` + last 4; 8 chars or fewer are fully masked |
| Credentialed URL | `postgres://admin:****@10.0.1.5:5432/db` | scheme/user/host kept, password masked |
| `Bearer` / `Basic` | `Bearer ****` | scheme kept |
| PEM / multi-line key | `-----BEGIN RSA PRIVATE KEY-----` + `**** (4 lines)` | header is a format marker, body masked entirely |

`****` is always exactly 4 characters — length is information too. If the structure cannot be determined, the whole value is masked.

---

## Suppress with an audit trail

False positives are suppressed with a comment, and the comment **must carry a reason** — otherwise the suppression does not apply and an `invalid-suppression` finding is raised (that meta finding cannot itself be suppressed).

```ts
// sast-ignore-next-line: hardcoded-secret — fixture key, revoked and not used anywhere
const key = 'AKIA...';
```

```yaml
# sast-ignore-next-line: ci-privilege-escalation — this step only reads the PR title
```

Suppressed findings are counted separately in the report, so nothing disappears silently.

---

## Settings

| Setting | Default | Meaning |
|---|---|---|
| `preflight.scanOnSave` | `true` | Scan the active file after save (debounced) |
| `preflight.exclude` | `[]` | Extra paths to ignore, gitignore syntax (e.g. `fixtures/**`) |

`.env.example` / `.env.sample` / `.env.template`, `package.json` and `tsconfig*.json` are never scanned; anything ignored by `.gitignore` is skipped in project and staged scans.

---

## Requirements

- **VS Code** 1.85 or newer.
- **Node.js** 18 or newer (CLI only).
- No account, license key or server.
- **Language note**: the in-editor UI (diagnostics, report, rule documents) and CLI messages are Chinese (Simplified) today — the product is built for teams working in Chinese-language codebases with domestic cloud providers. Rule IDs, file paths, evidence and report structure are language-neutral, and English UI is on the roadmap.

---

## Privacy

- No network requests, no file writes, no reads outside the workspace.
- Findings live in memory and disappear when the window closes.
- The only repository file read is `.gitignore`; the CLI additionally runs a local `git diff --cached --name-only`.
- No analytics, no crash reporting, no phone-home.

---

## Known limitations

These are design choices, not bugs waiting to be fixed:

- **No cross-function taint analysis** — HTML wrapped in `DOMPurify.sanitize()` still reports; SQL built elsewhere and passed as `db.query(sql)` is not detected. Both are suppressible with a reason.
- **The config pack is line-level** — `.py`/`.go`/`.java`/`.tf` are matched by key name plus literal pattern, without a parser; multi-line assignments can be missed and long base64/hash constants can be flagged. Use a suppression comment.
- **Base64 is not decoded** — a password inside a Kubernetes `Secret.data` block is not unwrapped.
- **GitHub Actions rule is line-level** — array form `on: [pull_request_target]`, flow style, second YAML document and `uses:`-reused workflows are not covered.
- **Budget** — files over 1 MB and projects over 2000 files are skipped, and listed under "not checked" in the report. **Not scanned is not the same as clean.**
- **No history scan** — credentials already in Git history are the job of `git log -S` or platform secret scanning.

---

## How it compares

| Tool | Difference |
|---|---|
| gitleaks / trufflehog | Strong on full history and recall, output aimed at security teams; Preflight targets the commit moment, explains consequences, and includes injection and crypto rules |
| detect-secrets | Credential rules only, no semantic rules, no editor integration |
| ESLint security plugins | JS/TS only and needs a stack of plugins; Preflight covers config, scripts and CI out of the box |
| Snyk / Semgrep | Require network or an account; Preflight runs fully offline, which is what internal and customer environments need |

Preflight is not a replacement for a full SAST program. It is a fast, offline gate for the mistakes AI-assisted development produces most often.

---

## Development

```bash
npm run typecheck   # tsc -b
npm run lint        # eslint --max-warnings 0
npm test            # vitest, 127 specs
npm run build       # dist/extension.js + dist/preflight-cli.cjs
npm run test:e2e    # real VS Code extension host, 7 scenarios
npm run demo        # regenerates the standalone report page
```

```
src/core/            dependency-free engine (pure functions, shared by extension and CLI)
  packs/ts/          AST rules (credentials, injection, dynamic execution, logging, crypto)
  packs/config/      line-level rules (config credentials, secret files, TLS)
  packs/actions/     GitHub Actions rules
  secret-patterns.ts shared credential patterns + entropy scoring
src/extension/       VS Code adapter (diagnostics, report, quick fix, status bar)
src/report/          Webview report (React, also buildable as a static page)
src/cli/             pre-commit command line
docs/rules/          one document per rule (opened by the quick fix)
```

Adding a rule: implement a `RuleDefinition`, register it in the matching `packs/*/index.ts`, add `docs/rules/<id>.md`, then add the title to `src/extension/rule-titles.ts` and `src/report/rule-titles.ts`. Tests fail if a registered rule has no document or no title.

---

## Release notes

**0.3.0** — five new rules (`sql-injection`, `secret-in-logs`, `weak-crypto`, `tls-verify-disabled`, `committed-secret-file`), a CLI commit gate, wider config/script coverage across 20+ file types, and additional domestic cloud and SaaS token patterns. See [CHANGELOG.md](https://github.com/jurentiancheng/preflight-sast/blob/main/CHANGELOG.md) for details.

---

## Links

- Source and issues: <https://github.com/jurentiancheng/preflight-sast>
- Publishing notes: [docs/PUBLISHING.md](https://github.com/jurentiancheng/preflight-sast/blob/main/docs/PUBLISHING.md)

## License

[MIT](https://github.com/jurentiancheng/preflight-sast/blob/main/LICENSE)
