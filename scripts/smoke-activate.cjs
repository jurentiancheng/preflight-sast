
const Module = require('module');
const path = require('path');

const calls = [];
const subscriptions = [];
const fakeVscode = {
  StatusBarAlignment: { Right: 2 },
  ProgressLocation: { Notification: 15 },
  DiagnosticSeverity: { Error: 0, Warning: 1 },
  CodeActionKind: { QuickFix: { value: 'quickfix' } },
  ViewColumn: { Beside: -2 },
  Range: class { constructor(sl, sc, el, ec) { this.start = { line: sl, character: sc }; this.end = { line: el, character: ec }; } },
  Position: class { constructor(line, character) { this.line = line; this.character = character; } },
  Selection: class { constructor(a, b) { this.anchor = a; this.active = b; } },
  Uri: { file: (p) => ({ fsPath: p, toString: () => `file://${p}` }), joinPath: (u, ...p) => ({ fsPath: path.join(u.fsPath, ...p), toString: () => `file://${path.join(u.fsPath, ...p)}` }) },
  Diagnostic: class { constructor(range, message, severity) { this.range = range; this.message = message; this.severity = severity; } },
  DiagnosticRelatedInformation: class { constructor(location, message) { this.location = location; this.message = message; } },
  Location: class { constructor(uri, range) { this.uri = uri; this.range = range; } },
  window: {
    createStatusBarItem: () => ({ show() { calls.push('status.show'); }, dispose() {} }),
    showInformationMessage: (m) => { calls.push('info:' + m); return Promise.resolve(); },
    createWebviewPanel: () => ({ webview: { html: '', asWebviewUri: (u) => u, onDidReceiveMessage() {} }, onDidDispose() {}, reveal() {} }),
    withProgress: async (_o, fn) => fn({ report() {} }, { isCancellationRequested: false }),
    activeTextEditor: undefined,
  },
  workspace: {
    workspaceFolders: [{ uri: { fsPath: process.cwd() } }],
    getConfiguration: () => ({ get: (_k, def) => def }),
    onDidSaveTextDocument: (_fn) => { calls.push('hook:save'); subscriptions.push({ dispose() {} }); return { dispose() {} }; },
    findFiles: async () => [],
    openTextDocument: async () => { throw new Error('n/a'); },
  },
  languages: {
    createDiagnosticCollection: () => ({ set() {}, delete() {}, clear() {}, dispose() {} }),
    registerCodeActionsProvider: () => { calls.push('hook:quickfix'); return { dispose() {} }; },
    getDiagnostics: () => [],
  },
  commands: {
    registerCommand: (id) => { calls.push('cmd:' + id); return { dispose() {} }; },
  },
};

const origLoad = Module._load;
Module._load = function (request, ...rest) {
  if (request === 'vscode') return fakeVscode;
  return origLoad.call(this, request, ...rest);
};

const ext = require(path.join(__dirname, '..', 'dist', 'extension.js'));
const context = { subscriptions: [], extensionUri: { fsPath: process.cwd() }, extensionPath: process.cwd() };
ext.activate(context);
console.log('activate OK');
console.log('registrations:', calls.join(' | '));
console.log('subscriptions:', context.subscriptions.length);
ext.deactivate();
console.log('deactivate OK');
