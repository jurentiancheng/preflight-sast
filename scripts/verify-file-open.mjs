import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = process.cwd();
const CHROME = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const REPORT_HTML = join(ROOT, 'dist-report-static', 'report-demo.html');
const TMP_PROFILE = '/tmp/sast-verify-file-chrome';
const SHOT_OUT = join(ROOT, '.cache', 'report-demo-shot.png');

assert.ok(existsSync(CHROME), `未找到 Chrome: ${CHROME}`);
assert.ok(existsSync(REPORT_HTML), `未找到静态报告，请先运行 npm run demo: ${REPORT_HTML}`);

rmSync(TMP_PROFILE, { recursive: true, force: true });
mkdirSync(TMP_PROFILE, { recursive: true });
mkdirSync(join(ROOT, '.cache'), { recursive: true });

const url = pathToFileURL(REPORT_HTML).href;
const dom = execFileSync(
  CHROME,
  ['--headless=new', '--disable-gpu', '--no-sandbox', `--user-data-dir=${TMP_PROFILE}`, '--dump-dom', url],
  { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
);

for (const expected of [
  '安全快检报告',
  '未能检查 (1)',
  '规则来源',
  'TS/TSX 规则包',
  '2 条规则',
  'GitHub Actions 规则包',
  '必须修 · Error (2)',
  '需确认 · Warning (3)',
  '配置提示 (1)',
  '已抑制 (1)',
  'AKIA****9986',
  '-----BEGIN RSA PRIVATE KEY-----',
]) {
  assert.ok(dom.includes(expected), `静态报告 DOM 缺少预期内容: ${expected}`);
}

assert.ok(!dom.includes('条规则 · 已启用'), '静态报告 DOM 不应再出现重复的「条规则 · 已启用」');
assert.ok(!dom.includes('AKIA2E0A8F3B244C9986'), '静态报告 DOM 泄露了未脱敏 AWS 密钥');

execFileSync(
  CHROME,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    `--user-data-dir=${TMP_PROFILE}`,
    '--window-size=1280,900',
    `--screenshot=${SHOT_OUT}`,
    `${url}?shot=1`,
  ],
  { stdio: 'ignore' },
);

assert.ok(existsSync(SHOT_OUT) && statSync(SHOT_OUT).size > 20_000, '截图生成失败或体积异常');
rmSync(TMP_PROFILE, { recursive: true, force: true });
console.log(`verify:file OK (DOM 断言通过 + 截图 ${SHOT_OUT})`);
