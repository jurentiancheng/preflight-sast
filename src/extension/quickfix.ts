import * as vscode from 'vscode';
import { buildSuppressionEdit } from './suppression-edit';

/**
 * Quick Fix（03_Design §2.1 / §2.2 / §4.2）
 *
 * v1 只做两件安全的事：插入抑制注释、打开规则说明。
 * **刻意不做「自动改为环境变量」**：那会改用户代码语义（取不到值就 undefined），
 * 静态工具不该替人做这种改写——写进规则文档的"修复"里，由人动手。
 */
export function registerQuickFix(context: vscode.ExtensionContext, docsRoot: vscode.Uri): void {
  context.subscriptions.push(
    vscode.languages.registerCodeActionsProvider(
      { scheme: 'file' },
      {
        provideCodeActions(document, _range, codeContext) {
          const actions: vscode.CodeAction[] = [];
          for (const diagnostic of codeContext.diagnostics) {
            if (diagnostic.source !== 'sast') continue;
            const ruleId = typeof diagnostic.code === 'string' ? diagnostic.code : '';
            if (ruleId === '') continue;

            const insert = new vscode.CodeAction('插入抑制注释（需填理由）', vscode.CodeActionKind.QuickFix);
            insert.diagnostics = [diagnostic];
            insert.edit = buildSuppressionEditFor(document, diagnostic.range.start.line, ruleId);
            actions.push(insert);

            const doc = new vscode.CodeAction('查看规则说明', vscode.CodeActionKind.QuickFix);
            doc.diagnostics = [diagnostic];
            doc.command = {
              command: 'vscode.open',
              title: '打开规则说明',
              arguments: [vscode.Uri.joinPath(docsRoot, `${ruleId}.md`)],
            };
            actions.push(doc);
          }
          return actions;
        },
      },
      { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] },
    ),
  );
}

function buildSuppressionEditFor(
  document: vscode.TextDocument,
  line: number,
  ruleId: string,
): vscode.WorkspaceEdit {
  const spec = buildSuppressionEdit(ruleId, document.lineAt(line).text, line, document.fileName);
  const edit = new vscode.WorkspaceEdit();
  const position = new vscode.Position(spec.insertLine, 0);
  edit.insert(document.uri, position, `${spec.text}\n`);
  return edit;
}
