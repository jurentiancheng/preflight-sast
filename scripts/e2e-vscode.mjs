import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const VSCODE_BIN = process.env.VSCODE_BIN ?? '/Applications/Visual Studio Code.app/Contents/MacOS/Electron';
const pkg = JSON.parse(execFileSync('cat', [join(ROOT, 'package.json')], { encoding: 'utf8' }));
const vsixPath = join(ROOT, `${pkg.name}-${pkg.version}.vsix`);

assert.ok(existsSync(VSCODE_BIN), `未找到 VS Code: ${VSCODE_BIN}`);
assert.ok(existsSync(vsixPath), `未找到 VSIX 安装包，请先运行 npm run package: ${vsixPath}`);

const TMP = '/tmp/preflight-vscode-e2e';
const UNPACKED = join(TMP, 'unpacked');
const DATA_DIR = join(TMP, 'data');
const EXT_DIR = join(TMP, 'ext');
const WORKSPACE = join(TMP, 'workspace');

rmSync(TMP, { recursive: true, force: true });
mkdirSync(UNPACKED, { recursive: true });
mkdirSync(DATA_DIR, { recursive: true });
mkdirSync(EXT_DIR, { recursive: true });

// 1) 解包真实的 .vsix，并拷贝 demo-project 到隔离工作区
execFileSync('unzip', ['-q', vsixPath, '-d', UNPACKED]);
cpSync(join(ROOT, 'fixtures', 'demo-project'), WORKSPACE, { recursive: true });

// 补充一个 4 处 innerHTML 文件 + 一个高危 workflow 文件，覆盖折叠与 YAML 提权规则
writeFileSync(
  join(WORKSPACE, 'src', 'components', 'ManyHtml.tsx'),
  Array.from({ length: 4 }, (_, i) => `export function f${String(i)}(el: HTMLElement, v: string) { el.innerHTML = v; }`).join('\n'),
);
mkdirSync(join(WORKSPACE, '.github', 'workflows'), { recursive: true });
writeFileSync(
  join(WORKSPACE, '.github', 'workflows', 'unsafe-ci.yml'),
  [
    'name: unsafe-ci',
    'on:',
    '  pull_request_target:',
    '    types: [opened]',
    'jobs:',
    '  build:',
    '    runs-on: ubuntu-latest',
    '    steps:',
    '      - uses: actions/checkout@v4',
    '        with:',
    '          ref: ${{ github.event.pull_request.head.sha }}',
    '      - run: echo "${{ secrets.NPM_TOKEN }}"',
  ].join('\n'),
);

// 验证 VSIX 安装命令本身在隔离目录可用
const codeCli = process.env.CODE_CLI ?? 'code';
execFileSync(codeCli, [`--user-data-dir=${DATA_DIR}`, `--extensions-dir=${EXT_DIR}`, '--install-extension', vsixPath], {
  stdio: 'pipe',
});
const installedDirs = readdirSync(EXT_DIR);
assert.ok(installedDirs.some((d) => d.startsWith(`${pkg.publisher}.${pkg.name}-`)), 'VSIX 未安装到隔离扩展目录');

// 2) 用 VS Code Extension Host 跑端到端测试（加载解包后的 .vsix extension 目录）
const runnerPath = join(ROOT, 'scripts', 'e2e-vscode-runner.cjs');
const output = execFileSync(
  VSCODE_BIN,
  [
    `--user-data-dir=${DATA_DIR}`,
    `--extensions-dir=${EXT_DIR}`,
    '--disable-gpu',
    '--no-sandbox',
    `--extensionDevelopmentPath=${join(UNPACKED, 'extension')}`,
    `--extensionTestsPath=${runnerPath}`,
    WORKSPACE,
  ],
  { encoding: 'utf8', env: { ...process.env, E2E_EXTENSION_ID: `${pkg.publisher}.${pkg.name}` } },
);

for (const line of output.split('\n')) {
  if (line.includes('[E2E]')) console.log(line);
}
assert.ok(output.includes('[E2E] ALL PASSED'), `VS Code E2E 未出现全部通过标记:\n${output}`);

rmSync(TMP, { recursive: true, force: true });
