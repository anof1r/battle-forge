import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { COMBATANT_STATUS, COMBATANT_TYPE } from '../../../../core/constants/combatant.constants';
import { Combatant } from '../../../../core/models/combatant.model';
import { ParsedCharacter } from '../../../../core/models/character.model';
import { BattleService } from '../../../../core/services/battle/battle.service';
import { CharacterService } from '../../../../core/services/character/character.service';
import { GameEffectService } from './game-effect.service';

describe('GameEffectService', () => {
  let service: GameEffectService;
  let battle: {
    sortedCombatants: ReturnType<typeof vi.fn>;
    heal: ReturnType<typeof vi.fn>;
    takeDamage: ReturnType<typeof vi.fn>;
    addStatusEffect: ReturnType<typeof vi.fn>;
  };
  let characters: {
    loadCharacter: ReturnType<typeof vi.fn>;
    updatePlayerHealth: ReturnType<typeof vi.fn>;
  };

  const actor: ParsedCharacter = {
    name: 'Aria',
    class: 'Cleric',
    level: 3,
    race: 'Elf',
    stats: { str: 10, dex: 12, con: 12, int: 10, wis: 16, cha: 12 },
    maxHp: 24,
    currentHp: 18,
    temporaryHp: 2,
    ac: 15,
    speed: 30,
    weapons: [],
    abilities: [],
  };

  const target: Combatant = {
    id: 'player_borin',
    type: COMBATANT_TYPE.PLAYER,
    name: 'Borin',
    playerName: 'Borin',
    initiative: 10,
    ac: 14,
    maxHp: 30,
    currentHp: 12,
    status: COMBATANT_STATUS.ALIVE,
  };

  beforeEach(() => {
    battle = {
      sortedCombatants: vi.fn().mockReturnValue([target]),
      heal: vi.fn().mockResolvedValue(undefined),
      takeDamage: vi.fn().mockResolvedValue(undefined),
      addStatusEffect: vi.fn().mockResolvedValue(true),
    };
    characters = {
      loadCharacter: vi.fn().mockResolvedValue(null),
      updatePlayerHealth: vi.fn().mockResolvedValue(undefined),
    };
    TestBed.configureTestingModule({
      providers: [
        GameEffectService,
        { provide: BattleService, useValue: battle },
        { provide: CharacterService, useValue: characters },
      ],
    });
    service = TestBed.inject(GameEffectService);
  });

  it('applies healing to the selected combatant', async () => {
    // Arrange
    const effect = { kind: 'healing', target: 'selected' } as const;

    // Act
    await service.apply(effect, target.id, 7, actor);

    // Assert
    expect(battle.heal).toHaveBeenCalledWith(target.id, 7);
    expect(characters.updatePlayerHealth).not.toHaveBeenCalled();
  });

  it('updates the user health outside combat and caps it at maximum HP', async () => {
    // Arrange
    battle.sortedCombatants.mockReturnValue([]);
    const effect = { kind: 'healing', target: 'selected' } as const;

    // Act
    await service.apply(effect, 'self', 10, actor);

    // Assert
    expect(characters.updatePlayerHealth).toHaveBeenCalledWith('Aria', 24, 2);
  });

  it('updates a selected player outside combat using their current character health', async () => {
    // Arrange
    battle.sortedCombatants.mockReturnValue([]);
    characters.loadCharacter.mockResolvedValue({
      ...actor,
      name: 'Borin',
      maxHp: 30,
      currentHp: 8,
      temporaryHp: 0,
    });
    const effect = { kind: 'healing', target: 'selected' } as const;

    // Act
    await service.apply(effect, 'player_Borin', 7, actor);

    // Assert
    expect(characters.updatePlayerHealth).toHaveBeenCalledWith('Borin', 15, 0);
  });

  it('dispatches damage and status effects through the battle service', async () => {
    // Arrange
    const damage = { kind: 'damage', target: 'selected', damageType: 'poison' } as const;
    const status = { kind: 'status', target: 'selected', status: 'poisoned' } as const;

    // Act
    await service.apply(damage, target.id, 4, actor);
    await service.apply(status, target.id, 1, actor);

    // Assert
    expect(battle.takeDamage).toHaveBeenCalledWith(target.id, 4);
    expect(battle.addStatusEffect).toHaveBeenCalledWith(
      target.id,
      'poisoned',
      expect.objectContaining({ source: 'Aria' }),
    );
  });
});
