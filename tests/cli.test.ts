import { describe, expect, it } from 'vitest';
import { runCli } from '../src/cli/run';

const ROOT = process.cwd();

describe('preflight CLI（pre-commit 用）', () => {
  it('命中 error → 退出码 1，证据已脱敏', () => {
    const result = runCli(['fixtures/demo-project/src/config/aws.ts'], ROOT);
    expect(result.exitCode).toBe(1);
    expect(result.output).toContain('硬编码密钥');
    expect(result.output).toContain('****');
    expect(result.output).toContain('fixtures/demo-project/src/config/aws.ts:3:');
  });

  it('只有警告 / 干净文件 → 退出码 0', () => {
    const clean = runCli(['fixtures/hardcoded-secret/neg/neg-01-placeholders.ts'], ROOT);
    expect(clean.exitCode).toBe(0);
    expect(clean.output).toContain('未发现安全问题');
  });

  it('无可检查文件（如 .md）不报错也不阻塞', () => {
    const result = runCli(['README.md'], ROOT);
    expect(result.exitCode).toBe(0);
    expect(result.output).toContain('没有可检查的源码或配置文件');
  });
});
