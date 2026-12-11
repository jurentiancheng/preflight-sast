import type { RuleDefinition, RulePack } from '../types';
import { actionsPack } from './actions';
import { configPack } from './config';
import { tsPack } from './ts';

/**
 * 规则包注册表（PRD §3-1）：新增规则包时只 push 一个 pack，core 调度逻辑一行不改。
 */
export const PACKS: RulePack[] = [tsPack, actionsPack, configPack];

/** 规则总数按 ruleId 去重：同一实现可同时挂在源码包与配置包上 */
export const RULE_COUNT: number = new Set(PACKS.flatMap((pack) => pack.rules.map((rule) => rule.id))).size;

export function packsFor(file: string): RulePack[] {
  return PACKS.filter((pack) => pack.matches(file));
}

export function findRule(ruleId: string): RuleDefinition | undefined {
  for (const pack of PACKS) {
    for (const rule of pack.rules) {
      if (rule.id === ruleId) return rule;
    }
  }
  return undefined;
}
