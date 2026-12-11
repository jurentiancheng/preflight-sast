import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { toFinding } from '@core/format';
import { maskSecret, redactSecret } from '@core/redact';
import { scanText } from '@core/scanner';

const ROOT = process.cwd();
const read = (rel: string): string => readFileSync(join(ROOT, rel), 'utf8');

interface Golden {
  line: number;
  character: number;
  endLine: number;
  endCharacter: number;
}
const golden = JSON.parse(read('fixtures/golden/hardcoded-secret.json')) as Record<string, Golden>;

describe('hardcoded-secret · 正例（10 个文件，每个恰好 1 条）', () => {
  for (const [file, expected] of Object.entries(golden)) {
    it(`${file} 命中且行列精确`, () => {
      const result = scanText(file, read(file));
      expect(result.issues).toEqual([]);
      expect(result.findings).toHaveLength(1);
      const [finding] = result.findings;
      if (finding === undefined) throw new Error('unreachable');
      expect(finding.ruleId).toBe('hardcoded-secret');
      // golden：列号偏 1 即不达标（@Pixel 验收项）
      expect(finding.range).toEqual(expected);
    });
  }
});

describe('hardcoded-secret · 证据脱敏（P0）', () => {
  it('10 个正例的 snippet 全部含掩码，且不含明文密钥', () => {
    for (const file of Object.keys(golden)) {
      const result = scanText(file, read(file));
      const [raw] = result.findings;
      if (raw === undefined) throw new Error(`${file} 未命中`);
      const finding = toFinding(raw, file);
      if (finding === null) throw new Error(`${file} 映射失败`);
      expect(finding.snippet).toContain('****');
      const plain = raw.match ?? '';
      // PEM 的 header 是格式标记、按设计保留（PRD §10 v1.3），不算泄露；其余一律不得出现明文
      const headerOnly = plain.startsWith('-----BEGIN') && !plain.includes('\n');
      if (!headerOnly) expect(finding.snippet.includes(plain)).toBe(false);
      expect(finding.severity).toBe('error');
      expect(finding.docUrl).toBe('docs/rules/hardcoded-secret.md');
    }
  });

  it('maskSecret：前4 + **** + 后4；短串整串打码', () => {
    expect(maskSecret('AKIA1234567890ABCD')).toBe('AKIA****ABCD');
    expect(maskSecret('short')).toBe('****');
    expect(maskSecret('12345678')).toBe('****');
  });

  it('redactSecret 输出"值"而非"代码"（不带引号），转义串走多行分支（fail-closed）', () => {
    expect(redactSecret("'AKIA1234567890ABCD'", 'AKIA1234567890ABCD')).toBe('AKIA****ABCD');
    const escaped = "'-----BEGIN RSA PRIVATE KEY-----\\nMIIEowIBAAKCAQEA\\n-----END RSA PRIVATE KEY-----'";
    const out = redactSecret(escaped, '-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA\n-----END RSA PRIVATE KEY-----');
    expect(out).not.toContain('MIIEow');
    expect(out.startsWith('-----BEGIN RSA PRIVATE KEY-----')).toBe(true);
  });
});

describe('hardcoded-secret · 负例（4 文件 / 20 用例，零命中）', () => {
  const negFiles = [
    'fixtures/hardcoded-secret/neg/neg-01-placeholders.ts',
    'fixtures/hardcoded-secret/neg/neg-02-env-and-concat.ts',
    'fixtures/hardcoded-secret/neg/neg-03-comments-and-docs.ts',
    'fixtures/hardcoded-secret/neg/neg-04-low-entropy.ts',
  ];
  for (const file of negFiles) {
    it(`${file} 零命中`, () => {
      const result = scanText(file, read(file));
      expect(result.issues).toEqual([]);
      expect(result.findings.map((f) => `${String(f.range.line + 1)}:${f.rawSnippet}`)).toEqual([]);
    });
  }
});

describe('未检查 ≠ 无问题（PRD v1.2）', () => {
  it('语法错误 → parse-error，且不产出"通过"假象', () => {
    const broken = "const a = 'AKIA1234567890ABCD\nexport {";
    const result = scanText('broken.ts', broken);
    expect(result.findings).toEqual([]);
    expect(result.issues).toHaveLength(1);
    expect(result.issues[0]?.kind).toBe('parse-error');
    expect(result.skippedFiles).toBe(0);
  });

  it('超 1MB → too-large，skippedFiles=1', () => {
    const huge = `// ${'x'.repeat(1024 * 1024)}`;
    const result = scanText('huge.ts', huge);
    expect(result.issues[0]?.kind).toBe('too-large');
    expect(result.skippedFiles).toBe(1);
  });
});
