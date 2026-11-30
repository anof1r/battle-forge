import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { STATUS_EFFECT_TYPE } from '../../../core/constants/status-effect.constants';
import { ActiveStatusEffect } from '../../../core/models/combatant.model';

@Component({
  selector: 'bf-player-status-visuals',
  standalone: true,
  templateUrl: './player-status-visuals.component.html',
  styleUrl: './player-status-visuals.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlayerStatusVisualsComponent {
  readonly effects = input<readonly ActiveStatusEffect[]>([]);
  readonly statusEffectType = STATUS_EFFECT_TYPE;
  readonly visuals = computed(() => {
    const supported = new Set<string>([
      STATUS_EFFECT_TYPE.BURNING,
      STATUS_EFFECT_TYPE.BLEEDING,
      STATUS_EFFECT_TYPE.POISONED,
      STATUS_EFFECT_TYPE.FROZEN,
      STATUS_EFFECT_TYPE.FRIGHTENED,
      STATUS_EFFECT_TYPE.CHARMED,
      STATUS_EFFECT_TYPE.PETRIFIED,
    ]);
    return [...new Set(this.effects().map((effect) => effect.type).filter((type) => supported.has(type)))];
  });
}
