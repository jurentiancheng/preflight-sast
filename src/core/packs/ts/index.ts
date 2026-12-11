import type { RulePack } from '../../types';
import { tlsVerifyDisabled } from '../config/tls-verify-disabled';
import { commandInjection } from './command-injection';
import { hardcodedSecret } from './hardcoded-secret';
import { insecureCodeExecution } from './insecure-code-execution';
import { secretInLogs } from './secret-in-logs';
import { sqlInjection } from './sql-injection';
import { unsafeHtmlInjection } from './unsafe-html-injection';
import { weakCrypto } from './weak-crypto';

/**
 * JS/TS/JSX/TSX 规则包（AST 层）：凭据、注入、动态执行、日志泄露、弱加密。
 * tls-verify-disabled 与配置包共用同一实现（同一 ruleId，计数按 id 去重）。
 */
export const tsPack: RulePack = {
  id: 'ts',
  title: 'JS / TS 规则包',
  needsAst: true,
  matches: (file) => /\.(?:ts|tsx|mts|cts|js|jsx|mjs|cjs)$/.test(file),
  rules: [
    hardcodedSecret,
    unsafeHtmlInjection,
    commandInjection,
    insecureCodeExecution,
    sqlInjection,
    secretInLogs,
    weakCrypto,
    tlsVerifyDisabled,
  ],
};
