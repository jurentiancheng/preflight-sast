/**
 * 状态栏文案（03_Design §4.1 四态）——纯函数，不碰 vscode，可直接单测。
 * 状态栏是 glanceable 区域：只回答"要不要管"，不显示百分比。
 */
export type StatusState = 'idle' | 'found' | 'scanning' | 'over-budget';

export interface StatusInput {
  state: StatusState;
  rules: number;
  problems: number;
}

export function statusText({ state, rules, problems }: StatusInput): string {
  switch (state) {
    case 'scanning':
      return 'SAST · 扫描中…';
    case 'over-budget':
      return 'SAST · 文件过多，已限 2000';
    case 'found':
      return `SAST · ${String(rules)} 规则 · ${String(problems)} 问题`;
    case 'idle':
    default:
      return `SAST · ${String(rules)} 规则 · 0 问题`;
  }
}
