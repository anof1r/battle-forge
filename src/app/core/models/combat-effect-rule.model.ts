export const COMBAT_EFFECT_RULE_ID = {
  BARBARIAN_RAGE_2024: 'barbarian-rage-2024',
} as const;

export type CombatEffectRuleId =
  (typeof COMBAT_EFFECT_RULE_ID)[keyof typeof COMBAT_EFFECT_RULE_ID];
