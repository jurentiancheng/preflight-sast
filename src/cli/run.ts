import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { toFinding } from '../core/format';
import { createPathFilter } from '../core/fs-filter';
import { packsFor } from '../core/packs';
import { analyze } from '../core/pipeline';
import type { Finding, ReportIssue } from '../core/types';
import { RULE_TITLES_FOR_EXTENSION } from '../extension/rule-titles';

/**
 * CLI 主体（与扩展共用同一条 core 流水线）。
 * 无参数 = 检查 Git 暂存区；带文件路径 = 只检查这些文件（便于 CI 或手工复核）。
 * 返回 exitCode 而不是调 process.exit：入口负责退出码，这里给单测留口子。
 */

export interface CliResult {
  exitCode: number;
  output: string;
}

function stagedFiles(cwd: string): string[] | null {
  try {
    const stdout = execFileSync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'], {
      cwd,
      encoding: 'utf8',
    });
    return stdout.split('\0').filter((p) => p !== '');
  } catch {
    return null;
  }
}

function readGitignore(cwd: string): string {
  try {
    return readFileSync(join(cwd, '.gitignore'), 'utf8');
  } catch {
    return '';
  }
}

export function runCli(args: string[], cwd: string): CliResult {
  const explicit = args.filter((a) => !a.startsWith('-'));
  const source = explicit.length > 0 ? explicit.map((p) => relative(cwd, resolve(cwd, p))) : stagedFiles(cwd);

  if (source === null) {
    return { exitCode: 0, output: '当前目录不是 Git 仓库，已跳过 Preflight 检查。\n' };
  }

  const filter = createPathFilter(readGitignore(cwd), []);
  const files = [...new Set(source)].filter((rel) => rel !== '' && filter.accepts(rel) && packsFor(rel).length > 0);

  if (files.length === 0) {
    return {
      exitCode: 0,
      output: explicit.length > 0 ? '没有可检查的源码或配置文件。\n' : '暂存区没有需要检查的源码或配置文件。\n',
    };
  }

  const findings: Finding[] = [];
  const issues: ReportIssue[] = [];
  let suppressed = 0;

  for (const rel of files) {
    let text: string;
    try {
      text = readFileSync(join(cwd, rel), 'utf8');
    } catch {
      issues.push({ kind: 'parse-error', file: rel, message: '无法读取该文件，已跳过' });
      continue;
    }
    const result = analyze(rel, text);
    suppressed += result.suppressed.length;
    issues.push(...result.issues);
    for (const raw of result.findings) {
      const finding = toFinding(raw, rel);
      if (finding !== null) findings.push(finding);
    }
  }

  const errors = findings.filter((f) => f.severity === 'error');
  const warnings = findings.filter((f) => f.severity === 'warning');
  const out: string[] = [`Preflight 安全快检 · ${String(files.length)} 个文件`, ''];

  for (const f of [...errors, ...warnings]) {
    const tag = f.severity === 'error' ? 'error' : ' warn';
    out.push(`  ${tag}  ${f.file}:${String(f.range.line + 1)}:${String(f.range.character + 1)}  ${RULE_TITLES_FOR_EXTENSION[f.ruleId] ?? f.ruleId}`);
    const snippet = (f.snippet.split('\n')[0] ?? '').slice(0, 120);
    if (snippet !== '') out.push(`          ${snippet}`);
  }
  if (findings.length > 0) out.push('');
  if (findings.length === 0) out.push('未发现安全问题。');
  else out.push(`${String(errors.length)} 个错误，${String(warnings.length)} 个警告`);
  if (suppressed > 0) out.push(`（另有 ${String(suppressed)} 处已按行内注释抑制）`);
  if (issues.length > 0) out.push(`（${String(issues.length)} 个文件未能完整检查：${issues[0]?.message ?? ''}）`);
  if (errors.length > 0) {
    out.push('已在提交前拦下：修复 error 后重试；确属误报可用 `// sast-ignore-next-line: <ruleId> — 理由` 抑制。');
  }

  return { exitCode: errors.length > 0 ? 1 : 0, output: `${out.join('\n')}\n` };
}
