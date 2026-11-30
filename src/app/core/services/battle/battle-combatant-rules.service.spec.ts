import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { COMBATANT_STATUS, COMBATANT_TYPE } from '../../constants/combatant.constants';
import { Combatant } from '../../models/combatant.model';
import { BattleCombatantRulesService } from './battle-combatant-rules.service';

describe('BattleCombatantRulesService', () => {
  const player: Combatant = {
    id: 'player-1', type: COMBATANT_TYPE.PLAYER, name: 'Aria', initiative: 10,
    ac: 15, maxHp: 20, currentHp: 5, temporaryHp: 2, status: COMBATANT_STATUS.ALIVE,
  };

  it('applies turn damage through temporary HP and updates the effect duration', () => {
    TestBed.configureTestingModule({});
    const rules = TestBed.inject(BattleCombatantRulesService);
    const combatant = {
      ...player,
      activeEffects: [{ id: 'burn', type: 'burning' as const, appliedAt: 1,
        trigger: 'turn-start' as const, damagePerTrigger: 4, remainingTriggers: 2 }],
    };

    const result = rules.processTurnEffects(combatant, 'turn-start');

    expect(result.changed).toBe(true);
    expect(result.combatant.currentHp).toBe(3);
    expect(result.combatant.temporaryHp).toBe(0);
    expect(result.combatant.activeEffects?.[0].remainingTriggers).toBe(1);
  });

  it('counts an additional hit on an already downed player as a failed death save', () => {
    TestBed.configureTestingModule({});
    const rules = TestBed.inject(BattleCombatantRulesService);
    const downed = { ...player, currentHp: 0, status: COMBATANT_STATUS.DOWNED,
      deathSaves: { successes: 0, failures: 1 } };

    const result = rules.applyDamageToCombatant(downed, 3);

    expect(result.status).toBe(COMBATANT_STATUS.DOWNED);
    expect(result.deathSaves?.failures).toBe(2);
  });
});
