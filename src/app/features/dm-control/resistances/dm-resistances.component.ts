import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { COMBATANT_TYPE } from '../../../core/constants/combatant.constants';
import { Combatant } from '../../../core/models/combatant.model';
import { BattleService } from '../../../core/services/battle/battle.service';
import { LoggerService } from '../../../core/services/logger/logger.service';
import { CombatEffectRulesService } from '../../../core/services/combat-effect-rules/combat-effect-rules.service';
import { ActiveStatusEffect } from '../../../core/models/combatant.model';

@Component({
  selector: 'app-dm-resistances',
  standalone: true,
  imports: [TranslocoPipe],
  templateUrl: './dm-resistances.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DmResistancesComponent {
  private readonly battleService = inject(BattleService);
  private readonly logger = inject(LoggerService);
  private readonly combatEffectRules = inject(CombatEffectRulesService);

  readonly players = computed(() =>
    this.battleService.sortedCombatants().filter((combatant) => combatant.type === COMBATANT_TYPE.PLAYER),
  );
  readonly damageTypes = [
    'bludgeoning', 'piercing', 'slashing', 'acid', 'cold', 'fire', 'force',
    'lightning', 'necrotic', 'poison', 'psychic', 'radiant', 'thunder',
  ];

  activeResistances(combatant: Combatant): string[] {
    return [...new Set([
      ...(combatant.resistances ?? []),
      ...(combatant.activeEffects ?? []).flatMap((effect: ActiveStatusEffect) =>
        this.combatEffectRules.damageResistances(effect.effectRuleId),
      ),
    ])];
  }

  isGrantedByEffect(combatant: Combatant, damageType: string): boolean {
    return (combatant.activeEffects ?? []).some((effect) =>
      this.combatEffectRules.damageResistances(effect.effectRuleId).includes(damageType),
    );
  }

  setResistance(combatant: Combatant, damageType: string, enabled: boolean): void {
    if (this.isGrantedByEffect(combatant, damageType)) return;
    const resistances = new Set(combatant.resistances ?? []);
    if (enabled) resistances.add(damageType);
    else resistances.delete(damageType);
    this.battleService
      .updateCombatant(combatant.id, { resistances: [...resistances] })
      .catch((error: unknown) =>
        this.logger.error('DmResistancesComponent.setResistance', error),
      );
  }
}
