// 用**真实引擎**扫 fixtures/demo-project 生成 demo 数据（不手写假数据）
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = process.cwd();
const CACHE = join(ROOT, '.cache');
mkdirSync(CACHE, { recursive: true });

await build({
  entryPoints: [join(ROOT, 'src/core/index.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  outfile: join(CACHE, 'core.cjs'),
  logLevel: 'error',
});

const nodeRequire = createRequire(import.meta.url);
const core = nodeRequire(join(CACHE, 'core.cjs'));

const PROJECT = join(ROOT, 'fixtures', 'demo-project');
const EXT = ['.ts', '.tsx', '.yml', '.yaml'];

function walk(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name.startsWith('.')) continue;
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      // .github 目录要以隐藏目录身份进入
      if (name === '.github') out.push(...walkHidden(full));
      else out.push(...walk(full));
    } else if (EXT.some((e) => name.endsWith(e))) {
      out.push(full);
    }
  }
  return out;
}

function walkHidden(dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) out.push(...walkHidden(full));
    else if (EXT.some((e) => name.endsWith(e))) out.push(full);
  }
  return out;
}

const started = Date.now();
let scannedFiles = 0;
let skippedFiles = 0;
const findings = [];
const suppressed = [];
const issues = [];

for (const full of walk(PROJECT).sort()) {
  const rel = relative(PROJECT, full).split('\\').join('/');
  const result = core.analyze(rel, readFileSync(full, 'utf8'));
  scannedFiles += result.scannedFiles;
  skippedFiles += result.skippedFiles;
  issues.push(...result.issues);
  suppressed.push(...result.suppressed);
  for (const raw of result.findings) {
    const finding = core.toFinding(raw, rel);
    if (finding !== null) findings.push(finding);
  }
}

const packs = core.PACKS.map((pack) => ({
  id: pack.id,
  title: pack.title,
  rulesCount: pack.rules.length,
  installed: true,
}));

const props = {
  findings,
  suppressed,
  packs,
  issues,
  meta: {
    scannedFiles,
    skippedFiles,
    scannedAt: new Date().toISOString().slice(0, 16).replace('T', ' '),
    durationMs: Date.now() - started,
    version: nodeRequire(join(ROOT, 'package.json')).version,
  },
};

const outFile = join(ROOT, 'src/report/demo/demo-data.json');
writeFileSync(outFile, `${JSON.stringify(props, null, 2)}\n`);
console.log(
  `demo-data.json: findings=${String(findings.length)} suppressed=${String(suppressed.length)} issues=${String(issues.length)} files=${String(scannedFiles)}`,
);
