import type { RulePack } from '../../types';
import { ciPrivilegeEscalation } from './ci-privilege-escalation';

/**
 * GitHub Actions YAML 包（PRD §3-1 的第二个包）
 * 只认 `.github/workflows/*.yml|yaml`；行级扫描，不解析 YAML（D4）。
 *
 * 路径两种形态都要认（实测踩到）：VS Code 给的是**工作区相对路径**，形如
 * `.github/workflows/ci.yml`（开头没有 `/`）；拼接后的绝对路径是 `…/.github/workflows/ci.yml`。
 * 只判 `includes('/.github/workflows/')` 会让工作区相对路径整批漏扫。
 */
export const actionsPack: RulePack = {
  id: 'actions',
  title: 'GitHub Actions 规则包',
  needsAst: false,
  matches: (file) => {
    const norm = file.split('\\').join('/');
    const isWorkflow = norm.startsWith('.github/workflows/') || norm.includes('/.github/workflows/');
    return isWorkflow && (norm.endsWith('.yml') || norm.endsWith('.yaml'));
  },
  rules: [ciPrivilegeEscalation],
};
