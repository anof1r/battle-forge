import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { ActiveStatusEffect } from '../../../core/models/combatant.model';
import { CombatEffectRulesService } from '../../../core/services/combat-effect-rules/combat-effect-rules.service';

@Component({
  selector: 'bf-damage-resistance-list',
  standalone: true,
  imports: [TranslocoPipe],
  templateUrl: './damage-resistance-list.component.html',
  styleUrl: './damage-resistance-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DamageResistanceListComponent {
  private readonly i18n = inject(TranslocoService);
  private readonly combatEffectRules = inject(CombatEffectRulesService);

  readonly effects = input<readonly ActiveStatusEffect[]>([]);
  readonly resistances = input<readonly string[]>([]);
  readonly resistanceSources = computed(() => {
    const sources = this.effects().flatMap((effect) => {
      const resistances = this.combatEffectRules.damageResistances(effect.effectRuleId);
      if (resistances.length === 0) return [];
      return [{
        id: effect.id,
        source: effect.customLabel
          ?? effect.source
          ?? this.i18n.translate(`statusEffects.effects.${effect.type}.label`),
        resistances,
      }];
    });
    const effectResistances = new Set(sources.flatMap((source) => source.resistances));
    const directResistances = [...new Set(this.resistances())]
      .filter((resistance) => !effectResistances.has(resistance));
    if (directResistances.length > 0) {
      sources.push({
        id: 'other',
        source: this.i18n.translate('player.sheet.otherResistances'),
        resistances: directResistances,
      });
    }
    return sources;
  });
}
