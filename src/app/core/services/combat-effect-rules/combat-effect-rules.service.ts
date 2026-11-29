import { inject, Injectable } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import { CharacterStats } from '../../models/character.model';
import { CombatEffectRuleId, COMBAT_EFFECT_RULE_ID } from '../../models/combat-effect-rule.model';

export type CombatEffectAbility = keyof CharacterStats;

@Injectable({ providedIn: 'root' })
export class CombatEffectRulesService {
  private readonly i18n = inject(TranslocoService);

  inferEffectRuleId(name: string | undefined): CombatEffectRuleId | undefined {
    const normalizedName = name?.trim().toLocaleLowerCase();
    if (!normalizedName) return undefined;
    const rageAliases = [
      this.i18n.translate<string>('resourceManager.presetData.rage.name', {}, 'en'),
      this.i18n.translate<string>('resourceManager.presetData.rage.name', {}, 'ru'),
    ];
    return rageAliases.some((alias) => alias.trim().toLocaleLowerCase() === normalizedName)
      ? COMBAT_EFFECT_RULE_ID.BARBARIAN_RAGE_2024
      : undefined;
  }

  damageResistances(effectRuleId: CombatEffectRuleId | undefined): string[] {
    return effectRuleId === COMBAT_EFFECT_RULE_ID.BARBARIAN_RAGE_2024
      ? ['bludgeoning', 'piercing', 'slashing']
      : [];
  }

  damageBonus(
    effectRuleId: CombatEffectRuleId | undefined,
    characterLevel: number,
    attackAbility: CombatEffectAbility | null,
  ): number {
    if (
      effectRuleId !== COMBAT_EFFECT_RULE_ID.BARBARIAN_RAGE_2024 ||
      attackAbility !== 'str' ||
      !Number.isFinite(characterLevel) ||
      characterLevel < 1
    ) return 0;
    if (characterLevel >= 16) return 4;
    if (characterLevel >= 9) return 3;
    return 2;
  }
}
