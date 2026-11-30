import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { BattleHealthService } from './battle-health.service';
import { BattleRoomStateService } from '../battle-room-state.service';
import { BattleCombatantRulesService } from '../battle-combatant-rules.service';
import { RealtimeDataService } from '../../realtime-data/realtime-data.service';
import { CharacterService } from '../../character/character.service';
import { DamageCalculationService } from '../../damage-calculation/damage-calculation.service';
import { BattleApiService } from '../battle-api/battle-api.service';
import { firstValueFrom, of } from 'rxjs';

describe('BattleHealthService', () => {
  it('records damage and persists the changed HP', async () => {
    // Arrange
    const combatant = { id: 'enemy-1', type: 'enemy', name: 'Goblin', status: 'alive', currentHp: 7, maxHp: 7 };
    const update = vi.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      providers: [
        BattleHealthService,
        { provide: BattleRoomStateService, useValue: { roomPath: 'rooms/main-room', combatants: () => ({ 'enemy-1': combatant }), recordAction: () => [] } },
        { provide: BattleCombatantRulesService, useValue: { applyDamageToCombatant: () => ({ ...combatant, currentHp: 4 }) } },
        { provide: RealtimeDataService, useValue: { update } },
        { provide: BattleApiService, useValue: { update: (changes: Record<string, unknown>) => {
          update('rooms/main-room', changes);
          return of(undefined);
        } } },
        { provide: CharacterService, useValue: {} },
        { provide: DamageCalculationService, useValue: {} },
      ],
    });
    const service = TestBed.inject(BattleHealthService);

    // Act
    await firstValueFrom(service.takeDamage('enemy-1', 3));

    // Assert
    expect(update).toHaveBeenCalledWith('rooms/main-room', expect.objectContaining({ 'combatants/enemy-1/currentHp': 4, history: [] }));
  });
});
