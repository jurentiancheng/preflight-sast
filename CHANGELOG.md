# Changelog

## [0.3.0] - 2026-12-11

### Added

- Five new rules: `sql-injection`, `secret-in-logs`, `weak-crypto`, `tls-verify-disabled`, `committed-secret-file`.
- **CLI `preflight`** (`dist/preflight-cli.cjs`): no arguments scans the Git index, explicit paths scan only those files; exits `1` on any error so it can gate `pre-commit` or CI.
- Credential pattern library extended with domestic cloud and SaaS providers: Aliyun AccessKey, Tencent Cloud SecretId, Baidu Cloud API Key, Azure Storage account key, DigitalOcean, Discord webhook, Stripe webhook, SendGrid, Mailgun, Twilio.
- Config pack coverage extended to `.properties` / `.ps1` / `.bat` / `.tf` / `.tfvars` / `.xml` / `.ipynb` / `.rb` / `.php` / `.java` / `.go` / `.pem` / `*.key` / `*.jks` / `.npmrc` / `.netrc` / `.pgpass` / Dockerfile / Makefile.
- `onStartupFinished` activation event, so saving any supported file type triggers a scan.

### Changed

- Rule count is deduplicated by `ruleId` (`tls-verify-disabled` is attached to both the source pack and the config pack); the status bar reports 11 rules.
- README rewritten (now English, with a Simplified Chinese version in `README.zh-CN.md`): threat model, rule table, CLI and pre-commit wiring, redaction rules, privacy, known limitations, comparison with gitleaks / detect-secrets / ESLint.
- Test suite grown to 127 specs: positive and negative cases for the new rules, CLI exit codes, rule-registry consistency, and document-existence checks driven by the registry.

### Fixed

- Type error in `hardcoded-secret` when `ctx.ast` is `unknown` (`tsc -b` did not pass before).

## [0.1.0] - 2026-12-11

### Added

- Named **Preflight — Pre-Commit Security Check**, with a 128×128 extension icon (`media/icon.png`).
- TS/TSX rule pack: `hardcoded-secret` and `unsafe-html-injection`.
- GitHub Actions rule pack: `ci-privilege-escalation` (`pull_request_target` escalation).
- Inline suppression comments (`sast-ignore-next-line`) and the `invalid-suppression` meta diagnostic — a suppression without a reason does not apply.
- Automatic collapsing of more than 3 hits of the same rule in one file, with `relatedInformation` links to the rest.
- Interactive webview report, quick fixes (insert suppression / open rule doc) and three palette commands.
