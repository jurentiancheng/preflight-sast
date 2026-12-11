import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as vscode from 'vscode';
import type { ReportProps } from '@core/types';

/**
 * webview 宿主（PRD §3-3 双渲染的另一半）
 * - 数据 `ReportProps` 由宿主注入到 `window.__SAST_REPORT__`，与静态页共用同一个 bundle
 * - CSP 只放行 nonce 脚本 + webview 自身资源，不放 `unsafe-inline`
 * - `onOpenFile` 走 postMessage 回宿主，组件里零 vscode 依赖
 */
let current: vscode.WebviewPanel | undefined;

function nonce(): string {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function openReport(context: vscode.ExtensionContext, props: ReportProps): void {
  if (current !== undefined) {
    current.webview.html = renderHtml(context, current.webview, props);
    current.reveal(vscode.ViewColumn.Beside, true);
    return;
  }

  const panel = vscode.window.createWebviewPanel('sastReport', '安全快检报告', vscode.ViewColumn.Beside, {
    enableScripts: true,
    retainContextWhenHidden: true,
    localResourceRoots: [vscode.Uri.joinPath(context.extensionUri, 'dist-report')],
  });
  panel.webview.html = renderHtml(context, panel.webview, props);

  panel.webview.onDidReceiveMessage((msg: unknown) => {
    const message = msg as { type?: string; file?: string; line?: number; docUrl?: string };
    if (message.type === 'openDoc' && message.docUrl !== undefined) {
      const normalized = message.docUrl.replace(/^\/+/, '');
      const docUri = vscode.Uri.joinPath(context.extensionUri, ...normalized.split('/'));
      void vscode.commands.executeCommand('vscode.open', docUri);
      return;
    }
    if (message.type !== 'open' || message.file === undefined) return;
    const target = vscode.Uri.file(join(vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? '', message.file));
    const position = new vscode.Position(Math.max(0, (message.line ?? 1) - 1), 0);
    void vscode.window.showTextDocument(target).then((editor) => {
      editor.selection = new vscode.Selection(position, position);
      editor.revealRange(new vscode.Range(position, position));
    });
  });

  panel.onDidDispose(() => {
    current = undefined;
  });
  current = panel;
}

function renderHtml(context: vscode.ExtensionContext, webview: vscode.Webview, props: ReportProps): string {
  const distDir = vscode.Uri.joinPath(context.extensionUri, 'dist-report');
  let html: string;
  try {
    html = readFileSync(join(context.extensionPath, 'dist-report', 'report-demo.html'), 'utf8');
  } catch {
    // 报告资产是构建产物、不入库：换机器没重建时给一句能自救的话，而不是白屏或异常栈
    throw new Error('报告资源缺失，请先运行 npm run demo 重新构建');
  }
  const n = nonce();

  // 1) 资源路径改成 webview 可访问的 asWebviewUri（保留 src / href 属性名，避免 <link> 变成 src= 导致样式丢失）
  html = html.replace(/(src|href)="\.\/assets\/([^"]+)"/g, (_m, attr: string, file: string) => {
    const uri = webview.asWebviewUri(vscode.Uri.joinPath(distDir, 'assets', file));
    return `${attr}="${uri.toString()}"`;
  });

  // 2) 注入数据 + 回调（转义 `<` 防止片段中出现 `</script>` 提前闭合标签）
  const safeJson = JSON.stringify(props).replace(/</g, '\\u003c');
  const dataScript = `<script nonce="${n}">window.__SAST_REPORT__ = ${safeJson};</script>`;
  html = html.replace('</head>', `${dataScript}</head>`);

  // 3) 所有内联脚本补 nonce
  html = html.replace(/<script(?![^>]*nonce=)/g, `<script nonce="${n}"`);

  // 4) CSP：只认 nonce + cspSource，禁 unsafe-inline
  const csp = [
    "default-src 'none'",
    `style-src ${webview.cspSource} 'unsafe-inline'`,
    `script-src 'nonce-${n}'`,
    `img-src ${webview.cspSource} data:`,
    `font-src ${webview.cspSource}`,
  ].join('; ');
  html = html.replace('<head>', `<head><meta http-equiv="Content-Security-Policy" content="${csp}">`);
  return html;
}
