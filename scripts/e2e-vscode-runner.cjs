const assert = require('node:assert/strict');
const { existsSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const vscode = require('vscode');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function waitFor(predicate, timeoutMs = 4000, stepMs = 100) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const val = predicate();
    if (val) return val;
    await sleep(stepMs);
  }
  return undefined;
}

async function run() {
  const extId = process.env.E2E_EXTENSION_ID || 'preflight-security.preflight-sast';
  const workspace = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
  assert.ok(workspace, 'Workspace folder must be open');

  // 1) 激活扩展，并确认不会在启动时自动全量扫（PRD §6.2）
  const ext = vscode.extensions.getExtension(extId);
  assert.ok(ext, `Extension ${extId} not found`);
  await ext.activate();
  assert.equal(ext.isActive, true);
  assert.equal(vscode.languages.getDiagnostics().length, 0, '启动后不应自动全量出诊断');
  console.log('[E2E] 1/7 启动激活且未全量首扫 OK');

  // 2) 保存触发防抖扫描（onDidSaveTextDocument）
  const awsUri = vscode.Uri.file(join(workspace, 'src/config/aws.ts'));
  const awsDoc = await vscode.window.showTextDocument(awsUri);
  await awsDoc.edit((b) => b.insert(new vscode.Position(0, 0), '// save trigger\n'));
  await awsDoc.document.save();

  const awsDiags = await waitFor(() => {
    const list = vscode.languages.getDiagnostics(awsUri).filter((d) => d.source === 'sast');
    return list.length > 0 ? list : undefined;
  });
  assert.ok(awsDiags && awsDiags.length === 1, '保存 aws.ts 后应产生 1 条 hardcoded-secret 诊断');
  assert.equal(awsDiags[0].code, 'hardcoded-secret');
  assert.equal(awsDiags[0].severity, vscode.DiagnosticSeverity.Error);
  assert.ok(awsDiags[0].codeDescription?.href, '诊断应附带 codeDescription.href');
  assert.ok(existsSync(awsDiags[0].codeDescription.href.fsPath), `规则文档应真实存在: ${awsDiags[0].codeDescription.href.fsPath}`);
  console.log('[E2E] 2/7 保存触发扫描与文档 URI 解析 OK');

  // 3) Quick Fix 提供器 + 打开规则文档
  const actions = await vscode.commands.executeCommand('vscode.executeCodeActionProvider', awsUri, awsDiags[0].range);
  const titles = (actions || []).map((a) => a.title);
  assert.ok(titles.includes('插入抑制注释（需填理由）'), `缺少插入抑制 QuickFix: ${JSON.stringify(titles)}`);
  assert.ok(titles.includes('查看规则说明'), `缺少查看规则说明 QuickFix: ${JSON.stringify(titles)}`);
  const docAction = actions.find((a) => a.title === '查看规则说明');
  assert.ok(docAction?.command, '查看规则说明应绑定 command');
  await vscode.commands.executeCommand(docAction.command.command, ...(docAction.command.arguments || []));
  const openedRuleDoc = vscode.window.activeTextEditor?.document.uri.fsPath || '';
  assert.ok(openedRuleDoc.endsWith('docs/rules/hardcoded-secret.md'), `未打开规则文档: ${openedRuleDoc}`);
  console.log('[E2E] 3/7 Quick Fix 与本地规则文档打开 OK');

  // 4) 命令 sast.insertSuppression：插注释 + 光标落在「— 」后 + 空理由触发 invalid-suppression + 补理由消除
  const editor = await vscode.window.showTextDocument(awsDoc.document);
  const hitLine = awsDiags[0].range.start.line;
  editor.selection = new vscode.Selection(new vscode.Position(hitLine, 2), new vscode.Position(hitLine, 2));
  await vscode.commands.executeCommand('sast.insertSuppression');

  const insertedText = editor.document.lineAt(hitLine).text;
  assert.ok(insertedText.endsWith('// sast-ignore-next-line: hardcoded-secret — '), `插入文本不对: ${insertedText}`);
  assert.equal(editor.selection.active.line, hitLine);
  assert.equal(editor.selection.active.character, insertedText.length, '光标应停在「— 」末尾');

  // 不填理由直接保存 → 应保留 hardcoded-secret 且新增 invalid-suppression
  await editor.document.save();
  const afterEmptyReason = await waitFor(() => {
    const list = vscode.languages.getDiagnostics(awsUri).filter((d) => d.source === 'sast');
    return list.some((d) => d.code === 'invalid-suppression') ? list : undefined;
  });
  assert.ok(afterEmptyReason, '空理由保存后应触发 invalid-suppression 元诊断');
  assert.ok(afterEmptyReason.some((d) => d.code === 'hardcoded-secret'), '空理由时原告警应继续保留');

  // 补填理由再保存 → 两条告警均消失
  await editor.edit((b) => b.insert(new vscode.Position(hitLine, insertedText.length), '测试夹具中的假密钥'));
  await editor.document.save();
  const afterValidReason = await waitFor(() => {
    const list = vscode.languages.getDiagnostics(awsUri).filter((d) => d.source === 'sast');
    return list.length === 0 ? list : undefined;
  });
  assert.ok(afterValidReason, '补齐理由后诊断应被抑制清空');
  console.log('[E2E] 4/7 插入抑制注释、光标定位与元诊断闭环 OK');

  // 5) 全项目扫描（sast.scanProject）：覆盖 >3 折叠与 GitHub Actions YAML
  await vscode.commands.executeCommand('sast.scanProject');
  const manyUri = vscode.Uri.file(join(workspace, 'src/components/ManyHtml.tsx'));
  const manyDiags = await waitFor(() => {
    const list = vscode.languages.getDiagnostics(manyUri).filter((d) => d.source === 'sast');
    return list.length > 0 ? list : undefined;
  });
  assert.ok(manyDiags && manyDiags.length === 1, '4 处 innerHTML 应折叠为 1 条诊断');
  assert.equal(manyDiags[0].message, '该文件有 4 处 HTML 注入（首个：第 1 行）');
  assert.equal(manyDiags[0].relatedInformation?.length, 3, '折叠后应有 3 条 relatedInformation');

  const ciUri = vscode.Uri.file(join(workspace, '.github/workflows/unsafe-ci.yml'));
  const ciDiags = vscode.languages.getDiagnostics(ciUri).filter((d) => d.source === 'sast');
  assert.equal(ciDiags.length, 1, 'unsafe-ci.yml 应命中 1 条 ci-privilege-escalation');
  assert.equal(ciDiags[0].code, 'ci-privilege-escalation');
  console.log('[E2E] 5/7 全项目扫描、>3 折叠与 YAML 规则 OK');

  // 6) v0.3 规则在真实宿主内生效：配置包（.env / .sh）+ 新增 AST 规则（SQL / 日志 / 凭据）
  const saveAndScan = async (rel) => {
    const uri = vscode.Uri.file(join(workspace, rel));
    const doc = await vscode.window.showTextDocument(uri);
    const end = doc.document.lineAt(doc.document.lineCount - 1).range.end;
    await doc.edit((b) => b.insert(end, '\n')); // 改脏才能触发 onDidSaveTextDocument
    await doc.document.save();
    const list = await waitFor(() => {
      const diags = vscode.languages.getDiagnostics(uri).filter((d) => d.source === 'sast');
      return diags.length > 0 ? diags : undefined;
    });
    return (list || []).map((d) => d.code);
  };

  writeFileSync(join(workspace, '.env'), 'SSH_PASSWORD=Hunter2Prod\n');
  const envCodes = await saveAndScan('.env');
  assert.ok(envCodes.includes('config-secret-leak'), `.env 应命中配置文件凭据泄露: ${JSON.stringify(envCodes)}`);
  assert.ok(envCodes.includes('committed-secret-file'), `.env 应命中凭据文件入库: ${JSON.stringify(envCodes)}`);

  writeFileSync(join(workspace, 'deploy.sh'), 'curl -k https://10.0.1.5:8443/admin\n');
  const shCodes = await saveAndScan('deploy.sh');
  assert.ok(shCodes.includes('tls-verify-disabled'), `deploy.sh 应命中关闭 TLS 校验: ${JSON.stringify(shCodes)}`);

  writeFileSync(
    join(workspace, 'src/db.ts'),
    [
      "export const dbPassword = 'Prod!Passw0rd';",
      "console.log('connecting', dbPassword);",
      'export const find = (id: string) => db.query(`SELECT * FROM users WHERE id = ${id}`);',
      '',
    ].join('\n'),
  );
  const tsCodes = await saveAndScan('src/db.ts');
  for (const expected of ['hardcoded-secret', 'secret-in-logs', 'sql-injection']) {
    assert.ok(tsCodes.includes(expected), `db.ts 应命中 ${expected}: ${JSON.stringify(tsCodes)}`);
  }
  console.log('[E2E] 6/7 v0.3 新增规则（凭据文件 / TLS / SQL / 日志）在宿主内生效 OK');

  // 7) 打开 Webview 报告（sast.openReport）
  await vscode.commands.executeCommand('sast.openReport');
  const reportTab = await waitFor(() => {
    const tabs = vscode.window.tabGroups.all.flatMap((g) => g.tabs);
    return tabs.find((t) => t.label === '安全快检报告');
  });
  assert.ok(reportTab, '执行 sast.openReport 后应打开「安全快检报告」Webview 标签页');
  console.log('[E2E] 7/7 Webview 报告面板打开 OK');
  console.log('[E2E] ALL PASSED');
}

module.exports = { run };
