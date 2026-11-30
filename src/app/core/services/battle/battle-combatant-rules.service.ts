import { Injectable, inject } from '@angular/core';
import { COMBATANT_STATUS, COMBATANT_TYPE } from '../../constants/combatant.constants';
import { StatusEffectTrigger } from '../../constants/status-effect.constants';
import { ProcessedTurnEffects } from '../../models/battle-turn.model';
import { ActiveStatusEffect, Combatant } from '../../models/combatant.model';
import { DamageCalculationService } from '../damage-calculation/damage-calculation.service';

@Injectable({ providedIn: 'root' })
export class BattleCombatantRulesService {
  private readonly damageCalc = inject(DamageCalculationService);

  processTurnEffects(
    combatant: Combatant,
    trigger: StatusEffectTrigger,
  ): ProcessedTurnEffects {
    const effects = combatant.activeEffects ?? [];
    if (effects.length === 0) return { combatant, changed: false };

    let updated = combatant;
    let changed = false;
    const activeEffects: ActiveStatusEffect[] = [];
    for (const effect of effects) {
      const shouldProcess =
        effect.trigger === trigger &&
        ((effect.damagePerTrigger ?? 0) > 0 || effect.remainingTriggers !== undefined);
      if (!shouldProcess) {
        activeEffects.push(effect);
        continue;
      }

      changed = true;
      if ((effect.damagePerTrigger ?? 0) > 0 && updated.status !== COMBATANT_STATUS.DEAD) {
        updated = this.applyDamageToCombatant(updated, effect.damagePerTrigger ?? 0);
      }
      if (effect.remainingTriggers === undefined || effect.remainingTriggers > 1) {
        activeEffects.push(
          effect.remainingTriggers === undefined
            ? effect
            : { ...effect, remainingTriggers: effect.remainingTriggers - 1 },
        );
      }
    }

    const processed: Combatant = {
      ...updated,
      lastUpdated: Date.now(),
    };
    if (activeEffects.length > 0) processed.activeEffects = activeEffects;
    else delete processed.activeEffects;
    return { combatant: processed, changed };
  }

  applyDamageToCombatant(combatant: Combatant, damage: number): Combatant {
    if (damage <= 0 || combatant.status === COMBATANT_STATUS.DEAD) return combatant;

    const temporaryHp = Math.max(0, combatant.temporaryHp ?? 0);
    const absorbed = Math.min(temporaryHp, damage);
    const remainingDamage = damage - absorbed;
    const afterTemporaryHp = temporaryHp - absorbed;
    if (remainingDamage <= 0) {
      return { ...combatant, temporaryHp: afterTemporaryHp };
    }

    if (
      combatant.type === COMBATANT_TYPE.PLAYER &&
      (combatant.currentHp === 0 ||
        combatant.status === COMBATANT_STATUS.DOWNED ||
        combatant.status === COMBATANT_STATUS.STABLE)
    ) {
      const deathSaves =
        combatant.status === COMBATANT_STATUS.STABLE
          ? { successes: 0, failures: 1 }
          : {
              successes: combatant.deathSaves?.successes ?? 0,
              failures: Math.min(3, (combatant.deathSaves?.failures ?? 0) + 1),
            };
      return {
        ...combatant,
        temporaryHp: afterTemporaryHp,
        currentHp: 0,
        status:
          deathSaves.failures >= 3 ? COMBATANT_STATUS.DEAD : COMBATANT_STATUS.DOWNED,
        deathSaves,
      };
    }

    const currentHp = this.damageCalc.applyDamage(combatant.currentHp, remainingDamage);
    if (currentHp > 0) return { ...combatant, currentHp, temporaryHp: afterTemporaryHp };
    if (combatant.type === COMBATANT_TYPE.ENEMY) {
      return {
        ...combatant,
        currentHp: 0,
        temporaryHp: afterTemporaryHp,
        status: COMBATANT_STATUS.DEAD,
      };
    }
    return {
      ...combatant,
      currentHp: 0,
      temporaryHp: afterTemporaryHp,
      status: COMBATANT_STATUS.DOWNED,
      deathSaves: { successes: 0, failures: 0 },
    };
  }

  canTakeTurn(combatant: Combatant): boolean {
    return (
      combatant.status === COMBATANT_STATUS.ALIVE ||
      (combatant.type === COMBATANT_TYPE.PLAYER &&
        combatant.status === COMBATANT_STATUS.DOWNED)
    );
  }

}
