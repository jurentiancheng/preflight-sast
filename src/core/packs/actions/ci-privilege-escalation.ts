import type { RawFinding, RuleDefinition, ScanContext } from '../../types';

/**
 * 规则 3：ci-privilege-escalation（PRD §4.3）——**行级扫描，不引 YAML 解析器**（PLAN D4）
 *
 * 判据极窄：出现 `pull_request_target` 触发（块式或内联 `on: pull_request_target`），
 * 且同一文件里出现 PR 可控上下文（`github.event.pull_request.*` / `github.head_ref`）。
 * 后者意味着 workflow 在**持有 secrets 的 base 上下文**里使用了 fork 来的代码或数据。
 *
 * 已知漏报（写进 docs/rules/ci-privilege-escalation.md：安全规则漏报比误报危险，必须明写）：
 *   1. 数组写法 `on: [pull_request_target]`
 *   2. flow 风格 `on: { pull_request_target: ... }`
 *   3. 多文档 YAML（`---` 分隔的第二段）
 *   4. `uses:` 复用工作流，只有在被复用文件里才出现该触发
 *   5. 经 `github.event.pull_request.head.repo` 之类间接引用的变体
 */

const TRIGGER_BLOCK = /^[ \t]*pull_request_target[ \t]*:/;
const TRIGGER_INLINE = /^[ \t]*on[ \t]*:[ \t]*pull_request_target(?:[ \t]|$)/;
const PR_CONTEXT = /github[.](?:event[.]pull_request[.]|head_ref)/;

interface Line {
  index: number;
  text: string;
  /** 去注释后的内容，用于判定（注释掉的 trigger 不算） */
  code: string;
}

function lines(text: string): Line[] {
  return text.split('\n').map((raw, index) => ({
    index,
    text: raw,
    code: raw.trimStart().startsWith('#') ? '' : raw.replace(/[ \t]#.*$/, ''),
  }));
}

export const ciPrivilegeEscalation: RuleDefinition = {
  id: 'ci-privilege-escalation',
  severity: 'error',
  title: 'CI 提权',
  rationale: 'Fork 来的 PR 一提交就能读到仓库 secrets 并外传；这是公开仓库最常见的供应链入口。',
  fix: '改用 pull_request（无 secrets 上下文）；确需 pull_request_target 时不要 checkout PR 代码，或把 secrets 移出该 workflow。',
  docUrl: 'docs/rules/ci-privilege-escalation.md',
  scan(ctx: ScanContext): RawFinding[] {
    const all = lines(ctx.text);
    const trigger = all.find((l) => TRIGGER_BLOCK.test(l.code) || TRIGGER_INLINE.test(l.code));
    if (trigger === undefined) return [];

    const danger = all.find((l) => l.index > trigger.index && PR_CONTEXT.test(l.code));
    if (danger === undefined) return [];

    return [
      {
        ruleId: 'ci-privilege-escalation',
        range: { line: trigger.index, character: 0, endLine: trigger.index, endCharacter: trigger.text.length },
        rawSnippet: trigger.text.trim() + '\n' + danger.text.trim(),
        rawContext: danger.text.trim().slice(0, 120),
      },
    ];
  },
};
