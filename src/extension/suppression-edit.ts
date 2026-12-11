/**
 * 抑制注释插入（03_Design §4.4）：纯函数算出"插在哪一行、插什么、光标停哪"，
 * 不碰 vscode —— 因为"光标位置差一格"正是这种功能最容易错、又最该被测试钉住的地方。
 *
 * 语义提醒：理由为空时抑制不生效（PRD §5），会额外报 invalid-suppression。
 * 所以这里**不插占位文案**（否则等于替用户编了个理由），只把光标停在破折号后。
 */
export interface SuppressionEditSpec {
  /** 在第几行之前插入（0 基） */
  insertLine: number;
  /** 整行文本（含原缩进） */
  text: string;
  /** 光标相对插入文本的偏移（= 文本长度，落在 `— ` 之后） */
  cursorOffset: number;
}

export const DIRECTIVE_PREFIX = 'sast-ignore-next-line:';

function commentTokenFor(fileName: string): '//' | '#' {
  const base = fileName.split(/[/\\]/).pop()?.toLowerCase() ?? '';
  if (base === '.env' || base.startsWith('.env.')) return '#';
  if (/\.(?:ya?ml|sh|bash|zsh|py|toml|ini|conf)$/.test(base)) return '#';
  return '//';
}

export function buildSuppressionEdit(
  ruleId: string,
  targetLineText: string,
  targetLine: number,
  fileName = '',
): SuppressionEditSpec {
  const indent = /^[ \t]*/.exec(targetLineText)?.[0] ?? '';
  const comment = commentTokenFor(fileName);
  const text = `${indent}${comment} ${DIRECTIVE_PREFIX} ${ruleId} — `;
  return { insertLine: targetLine, text, cursorOffset: text.length };
}
