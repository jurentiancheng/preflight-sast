import type { RulePack } from '../../types';
import { committedSecretFile } from './committed-secret-file';
import { configSecretLeak } from './config-secret-leak';
import { tlsVerifyDisabled } from './tls-verify-disabled';

const EXCLUDED_CONFIG_NAMES = new Set([
  'package.json',
  'package-lock.json',
  'jsconfig.json',
]);

function isExcludedConfigFile(baseName: string): boolean {
  const lower = baseName.toLowerCase();
  if (EXCLUDED_CONFIG_NAMES.has(lower)) return true;
  if (/^tsconfig(?:\.[^.]+)?\.json$/i.test(lower)) return true;
  if (/^\.env\.(?:example|sample|template|schema)$/i.test(lower)) return true;
  return false;
}

/** 行级扫描的文本文件：配置、脚本、基础设施描述与多语言源码（无 AST，靠模式 + 键名上下文） */
const CONTENT_EXTS =
  /\.(?:json|ya?ml|sh|bash|zsh|ps1|bat|cmd|py|rb|php|java|go|toml|ini|conf|properties|tf|tfvars|xml|ipynb|pem|key|p12|pfx|jks|keystore|ovpn)$/i;

/** 无扩展名 / 点开头的凭据文件与容器构建文件 */
const CONTENT_NAMES =
  /^(?:\.env(?:\.[^./]+)?|Dockerfile(?:\..+)?|Makefile|\.netrc|\.pgpass|\.npmrc|\.pypirc|\.htpasswd|id_(?:rsa|dsa|ecdsa|ed25519))$/i;

/** 配置文件 / 环境变量 / 部署脚本凭据规则包 */
export const configPack: RulePack = {
  id: 'config',
  title: '配置与脚本凭据包',
  needsAst: false,
  matches: (file) => {
    const norm = file.split('\\').join('/');
    const base = norm.split('/').pop() ?? '';
    if (isExcludedConfigFile(base)) return false;
    return CONTENT_EXTS.test(base) || CONTENT_NAMES.test(base);
  },
  rules: [configSecretLeak, committedSecretFile, tlsVerifyDisabled],
};
