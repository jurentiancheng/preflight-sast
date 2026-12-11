import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { promisify } from 'node:util';
import * as vscode from 'vscode';
import { createPathFilter } from '@core/fs-filter';
import { toFinding } from '@core/format';
import { PACKS, RULE_COUNT, packsFor } from '@core/packs';
import { analyze } from '@core/pipeline';
import type { Finding, ReportIssue, ReportProps, SuppressedFinding } from '@core/types';
import { publishDiagnostics } from './diagnostics';
import { toDiagnosticSpec } from './diagnostic-builder';
import type { UriResolvers, VscodeApiLike } from './adapter';
import { registerQuickFix } from './quickfix';
import { openReport } from './report-panel';
import { MAX_PROJECT_FILES, applyBudget, countProblems, createDebouncer } from './scan-service';
import { buildSuppressionEdit } from './suppression-edit';
import { statusText, type StatusState } from './status-text';

const execFileAsync = promisify(execFile);

interface FileState {
  findings: Finding[];
  suppressed: SuppressedFinding[];
  issues: ReportIssue[];
}

const state = new Map<string, FileState>();
const debouncer = createDebouncer(400);
let lastDurationMs = 0;
let statusItem: vscode.StatusBarItem;

/**
 * 边界转换：`diagnostics.ts` 用的是结构化最小接口（为了能在单测里用替身跑通），
 * 真实 vscode 模块在构造函数/字段类型上更宽，这里唯一一次 cast，别处不出现。
 */
const vscodeApi = vscode as unknown as VscodeApiLike;

function workspaceRoot(): string {
  return vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '';
}

/** VS Code 给的是工作区相对路径（`src/a.ts`，无前导 `/`）——这里统一成这个形态 */
function relativePath(file: string): string {
  const root = workspaceRoot();
  const normalized = file.replace(/\\/g, '/');
  if (root === '') return normalized;
  const rootNormalized = root.replace(/\\/g, '/');
  return normalized.startsWith(`${rootNormalized}/`) ? normalized.slice(rootNormalized.length + 1) : normalized;
}

function readConfig(): { scanOnSave: boolean; exclude: string[] } {
  const cfg = vscode.workspace.getConfiguration?.('preflight');
  return {
    scanOnSave: cfg?.get<boolean>('scanOnSave', true) ?? true,
    exclude: cfg?.get<string[]>('exclude', []) ?? [],
  };
}

function makeFilter(): ReturnType<typeof createPathFilter> {
  const { exclude } = readConfig();
  try {
    return createPathFilter(readFileSync(join(workspaceRoot(), '.gitignore'), 'utf8'), exclude);
  } catch {
    return createPathFilter('', exclude);
  }
}

function scanDocument(document: vscode.TextDocument): FileState {
  const rel = relativePath(document.fileName);
  const result = analyze(rel, document.getText());
  const findings: Finding[] = [];
  for (const raw of result.findings) {
    const finding = toFinding(raw, rel);
    if (finding !== null) findings.push(finding);
  }
  return { findings, suppressed: result.suppressed, issues: result.issues };
}

function totalProblems(): number {
  return [...state.values()].reduce((n, s) => n + countProblems(s.findings), 0);
}

function makeResolvers(context: vscode.ExtensionContext): UriResolvers {
  return {
    file: (rel) => vscode.Uri.file(join(workspaceRoot(), rel)),
    doc: (rel) => vscode.Uri.file(join(context.extensionPath, rel)),
  };
}

function updateStatus(): void {
  const problems = totalProblems();
  const name: StatusState = problems > 0 ? 'found' : 'idle';
  statusItem.text = statusText({ state: name, rules: RULE_COUNT, problems });
  statusItem.tooltip = '点击打开 Preflight 安全报告';
}

async function runBatchScan(
  context: vscode.ExtensionContext,
  collection: vscode.DiagnosticCollection,
  candidates: string[],
  progressTitle: string,
  emptyLabel: string,
): Promise<void> {
  const started = Date.now();
  const budget = applyBudget(candidates, MAX_PROJECT_FILES);

  if (budget.files.length === 0) {
    lastDurationMs = Date.now() - started;
    updateStatus();
    void vscode.window.showInformationMessage(emptyLabel);
    return;
  }

  if (budget.overBudget) {
    statusItem.text = statusText({ state: 'over-budget', rules: RULE_COUNT, problems: totalProblems() });
  }

  await vscode.window.withProgress(
    { location: vscode.ProgressLocation.Notification, title: progressTitle, cancellable: true },
    async (progress, token) => {
      statusItem.text = statusText({ state: 'scanning', rules: RULE_COUNT, problems: totalProblems() });
      for (let i = 0; i < budget.files.length; i += 1) {
        if (token.isCancellationRequested) break;
        const rel = budget.files[i];
        if (rel === undefined) continue;
        progress.report({
          message: `${String(i + 1)}/${String(budget.files.length)} 个文件`,
          increment: 100 / budget.files.length,
        });
        try {
          const doc = await vscode.workspace.openTextDocument(vscode.Uri.file(join(workspaceRoot(), rel)));
          const file = scanDocument(doc);
          state.set(rel, file);
          publishDiagnostics(vscodeApi, collection, file.findings.map(toDiagnosticSpec), [rel], makeResolvers(context));
        } catch {
          state.set(rel, {
            findings: [],
            suppressed: [],
            issues: [{ kind: 'parse-error', file: rel, message: '无法读取该文件，已跳过' }],
          });
        }
      }
    },
  );

  lastDurationMs = Date.now() - started;
  updateStatus();
  void vscode.window.showInformationMessage(
    `扫描完成：${String(budget.files.length)} 个文件，${String(totalProblems())} 个问题`,
  );
}

async function scanAll(context: vscode.ExtensionContext, collection: vscode.DiagnosticCollection): Promise<void> {
  const found = await vscode.workspace.findFiles(
    '**/*',
    '{**/node_modules/**,**/.git/**,**/dist/**,**/out/**,**/build/**}',
  );
  const filter = makeFilter();
  const candidates = found
    .map((uri) => relativePath(uri.fsPath))
    .filter((rel) => filter.accepts(rel) && packsFor(rel).length > 0);
  await runBatchScan(context, collection, candidates, '正在扫描项目', '未发现可扫描的源文件或配置文件');
}

async function scanStaged(context: vscode.ExtensionContext, collection: vscode.DiagnosticCollection): Promise<void> {
  const root = workspaceRoot();
  if (root === '') {
    void vscode.window.showInformationMessage('请先打开项目工作区再扫描 Git 暂存区');
    return;
  }
  let stdout = '';
  try {
    const res = await execFileAsync('git', ['diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z'], {
      cwd: root,
    });
    stdout = res.stdout;
  } catch {
    void vscode.window.showInformationMessage('当前工作区不是 Git 仓库或暂无 Git 环境，已跳过暂存区扫描');
    return;
  }

  const filter = makeFilter();
  const candidates = stdout
    .split('\0')
    .map((p) => p.trim())
    .filter((rel) => rel !== '' && filter.accepts(rel) && packsFor(rel).length > 0);

  await runBatchScan(
    context,
    collection,
    candidates,
    '正在扫描 Git 暂存区',
    'Git 暂存区没有需要检查的源码或配置文件',
  );
}

function buildReportProps(context: vscode.ExtensionContext): ReportProps {
  const findings: Finding[] = [];
  const suppressed: SuppressedFinding[] = [];
  const issues: ReportIssue[] = [];
  for (const file of state.values()) {
    findings.push(...file.findings);
    suppressed.push(...file.suppressed);
    issues.push(...file.issues);
  }
  let version = '0.1.0';
  try {
    const pkg = readFileSync(join(context.extensionPath, 'package.json'), 'utf8');
    version = (JSON.parse(pkg) as { version?: string }).version ?? version;
  } catch {
    /* 读不到就用兜底版本 */
  }
  return {
    findings,
    suppressed,
    issues,
    packs: PACKS.map((pack) => ({ id: pack.id, title: pack.title, rulesCount: pack.rules.length, installed: true })),
    meta: {
      scannedFiles: state.size,
      skippedFiles: issues.filter((i) => i.kind === 'too-large').length,
      scannedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
      durationMs: lastDurationMs,
      version,
    },
  };
}

/** 光标停在「— 」之后（03_Design §4.4）：不插占位理由，避免替用户编造可审计依据 */
async function insertSuppression(): Promise<void> {
  const editor = vscode.window.activeTextEditor;
  if (editor === undefined) return;
  const line = editor.selection.active.line;
  const hit = vscode.languages
    .getDiagnostics(editor.document.uri)
    .find((d) => d.source === 'sast' && d.range.start.line === line);
  const ruleId = typeof hit?.code === 'string' ? hit.code : 'hardcoded-secret';
  const spec = buildSuppressionEdit(ruleId, editor.document.lineAt(line).text, line, editor.document.fileName);
  await editor.edit((builder) => {
    builder.insert(new vscode.Position(spec.insertLine, 0), `${spec.text}\n`);
  });
  const position = new vscode.Position(spec.insertLine, spec.cursorOffset);
  editor.selection = new vscode.Selection(position, position);
}

export function activate(context: vscode.ExtensionContext): void {
  const collection = vscode.languages.createDiagnosticCollection('sast');
  context.subscriptions.push(collection);

  statusItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
  statusItem.command = 'sast.openReport';
  statusItem.show();
  updateStatus();

  registerQuickFix(context, vscode.Uri.joinPath(context.extensionUri, 'docs', 'rules'));

  // 保存即扫当前文件（防抖 400ms）；**不在打开工作区时全量扫**（PRD §6.2）
  context.subscriptions.push(
    vscode.workspace.onDidSaveTextDocument((document) => {
      if (!readConfig().scanOnSave) return;
      const rel = relativePath(document.fileName);
      if (!makeFilter().accepts(rel)) return;
      debouncer.schedule(rel, () => {
        const file = scanDocument(document);
        state.set(rel, file);
        publishDiagnostics(vscodeApi, collection, file.findings.map(toDiagnosticSpec), [rel], makeResolvers(context));
        updateStatus();
      });
    }),
  );

  context.subscriptions.push(
    vscode.commands.registerCommand('sast.scanProject', () => scanAll(context, collection)),
    vscode.commands.registerCommand('sast.scanStaged', () => scanStaged(context, collection)),
    vscode.commands.registerCommand('sast.openReport', () => openReport(context, buildReportProps(context))),
    vscode.commands.registerCommand('sast.insertSuppression', () => insertSuppression()),
  );
}

export function deactivate(): void {
  debouncer.cancel();
}
