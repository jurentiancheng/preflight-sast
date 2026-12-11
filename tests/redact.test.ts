import { describe, expect, it } from 'vitest';
import { maskSecret, redactSecret } from '@core/redact';

const maskRuns = (s: string): number => (s.match(/\*{4}/g) ?? []).length;

describe('脱敏（PRD §10 v1.3）', () => {
  it('单行 token：前4 + **** + 后4', () => {
    expect(maskSecret('AKIA1234567890ABCD')).toBe('AKIA****ABCD');
    expect(redactSecret("'AKIA1234567890ABCD'", 'AKIA1234567890ABCD')).toBe('AKIA****ABCD');
  });

  it('PEM / 多行：保留 header 行 + 行数，正文整块打码', () => {
    const pem = '-----BEGIN RSA PRIVATE KEY-----\nMIIEowIBAAKCAQEA\n-----END RSA PRIVATE KEY-----';
    const out = redactSecret('', pem);
    expect(out.startsWith('-----BEGIN RSA PRIVATE KEY-----')).toBe(true);
    expect(out).toContain('****');
    expect(out).toContain('共 3 行');
    expect(out.includes('MIIEowIBAAKCAQEA')).toBe(false);
  });

  it('**** 恒为 4 个字符（不按真实长度输出）', () => {
    const out = maskSecret('A'.repeat(64) + 'ZZZZ');
    expect(maskRuns(out)).toBe(1);
    expect(out.length).toBe(4 + 4 + 4);
  });

  it('禁止空串：极端输入也返回可识别占位', () => {
    expect(redactSecret('', '')).toBe('****');
    expect(redactSecret('', 'short')).toBe('****');
    expect(redactSecret('', 'AKIA1234567890ABCD').length).toBeGreaterThan(0);
  });
});
