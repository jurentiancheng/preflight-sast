#!/usr/bin/env node
/** CLI 入口：`preflight [files...]`，无参数时检查 Git 暂存区（pre-commit 用） */
import { runCli } from './cli/run';

const { exitCode, output } = runCli(process.argv.slice(2), process.cwd());
process.stdout.write(output);
process.exitCode = exitCode;
