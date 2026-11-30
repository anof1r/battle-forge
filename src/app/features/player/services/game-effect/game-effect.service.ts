import { Injectable, inject } from '@angular/core';
import { STATUS_EFFECT_TRIGGER } from '../../../../core/constants/status-effect.constants';
import { COMBATANT_STATUS, COMBATANT_TYPE } from '../../../../core/constants/combatant.constants';
import { ParsedCharacter } from '../../../../core/models/character.model';
import { GameEffectDefinition } from '../../../../core/models/game-effect.model';
import { BattleService } from '../../../../core/services/battle/battle.service';
import { CharacterService } from '../../../../core/services/character/character.service';
import { firstValueFrom, from } from 'rxjs';

@Injectable({ providedIn: 'root' })
export class GameEffectService {
  private readonly battle = inject(BattleService);
  private readonly characters = inject(CharacterService);

  async apply(
    effect: GameEffectDefinition,
    targetId: string,
    amount: number,
    actor: ParsedCharacter,
  ): Promise<void> {
    if (!Number.isSafeInteger(amount) || amount <= 0) {
      throw new Error('Effect amount must be a positive integer.');
    }
    if (effect.target === 'self' && !this.isActorTarget(targetId, actor)) {
      throw new Error('This effect can only target its user.');
    }

    const target = this.battle.sortedCombatants().find((combatant) => combatant.id === targetId);
    if (effect.kind === 'healing' && !target) {
      const targetName = targetId === 'self'
        ? actor.name
        : targetId.startsWith('player_')
          ? targetId.slice('player_'.length)
          : '';
      const character = targetName === actor.name
        ? actor
        : targetName
          ? await this.characters.loadCharacter(targetName)
          : null;
      if (!character) throw new Error('The selected effect target is not available.');
      await this.characters.updatePlayerHealth(
        character.name,
        Math.min(character.maxHp, character.currentHp + amount),
        character.temporaryHp ?? 0,
      );
      return;
    }
    if (!target || target.status === COMBATANT_STATUS.DEAD) {
      throw new Error('The selected effect target is not available.');
    }

    switch (effect.kind) {
      case 'healing':
        await firstValueFrom(from(this.battle.heal(target.id, amount)));
        return;
      case 'damage':
        await firstValueFrom(from(this.battle.takeDamage(target.id, amount)));
        return;
      case 'status': {
        const applied = await this.battle.addStatusEffect(target.id, effect.status, {
          ...(effect.durationRounds && effect.durationRounds > 0
            ? { durationTriggers: effect.durationRounds, trigger: STATUS_EFFECT_TRIGGER.TURN_START }
            : {}),
          source: actor.name,
        });
        if (!applied) throw new Error('The effect could not be applied to the selected target.');
      }
    }
  }

  private isActorTarget(targetId: string, actor: ParsedCharacter): boolean {
    if (targetId === 'self' || targetId === `player_${actor.name}`) return true;
    return this.battle.sortedCombatants().some(
      (combatant) =>
        combatant.id === targetId &&
        combatant.type === COMBATANT_TYPE.PLAYER &&
        (combatant.playerName === actor.name || combatant.id === `player_${actor.name}`),
    );
  }
}
