import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { TranslocoPipe, TranslocoService } from '@jsverse/transloco';
import { COMBATANT_TYPE } from '../../../core/constants/combatant.constants';
import { STATUS_EFFECT_TRIGGER } from '../../../core/constants/status-effect.constants';
import { GameEffectStat } from '../../../core/models/game-effect.model';
import { BattleService } from '../../../core/services/battle/battle.service';
import { LoggerService } from '../../../core/services/logger/logger.service';

@Component({
  selector: 'app-dm-buffs',
  standalone: true,
  imports: [FormsModule, TranslocoPipe],
  templateUrl: './dm-buffs.component.html',
  styleUrl: './dm-buffs.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DmBuffsComponent {
  private readonly battle = inject(BattleService);
  private readonly logger = inject(LoggerService);
  private readonly i18n = inject(TranslocoService);

  readonly players = computed(() => this.battle.sortedCombatants()
    .filter((combatant) => combatant.type === COMBATANT_TYPE.PLAYER));
  readonly selectedTargetId = signal('');
  readonly label = signal('');
  readonly selectedStat = signal<GameEffectStat>('dex');
  readonly value = signal(2);
  readonly duration = signal(0);
  readonly pending = signal(false);
  readonly error = signal('');
  readonly canApply = computed(() => !!this.selectedTargetId() && !!this.label().trim() &&
    Number.isSafeInteger(this.value()) && this.value() !== 0 && this.duration() >= 0);

  async applyBuff(): Promise<void> {
    if (!this.canApply() || this.pending()) return;
    this.pending.set(true);
    this.error.set('');
    const label = this.label().trim();
    try {
      const applied = await this.battle.addStatusEffect(this.selectedTargetId(), 'buff', {
        customLabel: label,
        source: label,
        statModifiers: [{ stat: this.selectedStat(), value: this.value() }],
        ...(this.duration() > 0 ? {
          durationTriggers: this.duration(),
          trigger: STATUS_EFFECT_TRIGGER.TURN_END,
          durationLabel: this.i18n.translate('dmBuffs.turns', { count: this.duration() }),
        } : {}),
      });
      if (!applied) {
        this.error.set(this.i18n.translate('dmBuffs.duplicate'));
        return;
      }
      this.label.set('');
      this.duration.set(0);
    } catch (error: unknown) {
      this.logger.error('DmBuffsComponent.applyBuff', error);
      this.error.set(this.i18n.translate('dmBuffs.error'));
    } finally {
      this.pending.set(false);
    }
  }
}
