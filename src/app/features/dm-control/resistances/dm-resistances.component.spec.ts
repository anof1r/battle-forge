import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COMBATANT_STATUS, COMBATANT_TYPE } from '../../../core/constants/combatant.constants';
import { Combatant } from '../../../core/models/combatant.model';
import { BattleService } from '../../../core/services/battle/battle.service';
import { LoggerService } from '../../../core/services/logger/logger.service';
import { CombatEffectRulesService } from '../../../core/services/combat-effect-rules/combat-effect-rules.service';
import { DmResistancesComponent } from './dm-resistances.component';

describe('DmResistancesComponent', () => {
  const player: Combatant = {
    id: 'player-1',
    type: COMBATANT_TYPE.PLAYER,
    name: 'Aria',
    initiative: 12,
    ac: 14,
    maxHp: 20,
    currentHp: 20,
    status: COMBATANT_STATUS.ALIVE,
  };
  const createBattle = () => ({
    sortedCombatants: signal([player]),
    updateCombatant: vi.fn().mockResolvedValue(undefined),
  });
  let battle: ReturnType<typeof createBattle>;
  let component: DmResistancesComponent;

  beforeEach(() => {
    battle = createBattle();
    TestBed.configureTestingModule({
      imports: [DmResistancesComponent],
      providers: [
        { provide: BattleService, useValue: battle },
        { provide: LoggerService, useValue: { error: vi.fn() } },
        { provide: CombatEffectRulesService, useValue: { damageResistances: vi.fn().mockReturnValue([]) } },
      ],
    });
    component = TestBed.createComponent(DmResistancesComponent).componentInstance;
  });

  it('adds and removes a resistance for a player', () => {
    component.setResistance(player, 'fire', true);
    component.setResistance({ ...player, resistances: ['fire', 'cold'] }, 'fire', false);

    expect(battle.updateCombatant).toHaveBeenNthCalledWith(1, player.id, { resistances: ['fire'] });
    expect(battle.updateCombatant).toHaveBeenNthCalledWith(2, player.id, { resistances: ['cold'] });
  });

  it('includes resistances granted by active effects in the DM view', () => {
    const combatant: Combatant = {
      ...player,
      resistances: ['fire'],
      activeEffects: [{
        id: 'rage',
        type: 'resource-active',
        appliedAt: 1,
        effectRuleId: 'barbarian-rage-2024',
      }],
    };
    const rules = TestBed.inject(CombatEffectRulesService);
    vi.mocked(rules.damageResistances).mockReturnValue(['bludgeoning', 'piercing', 'slashing']);

    expect(component.activeResistances(combatant)).toEqual([
      'fire', 'bludgeoning', 'piercing', 'slashing',
    ]);
    expect(component.isGrantedByEffect(combatant, 'bludgeoning')).toBe(true);
  });
});
