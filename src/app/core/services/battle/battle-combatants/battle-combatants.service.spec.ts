import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { BattleCombatantsService } from './battle-combatants.service';
import { BattleRoomStateService } from '../battle-room-state.service';
import { RealtimeDataService } from '../../realtime-data/realtime-data.service';

describe('BattleCombatantsService', () => {
  it('adds an enemy to the room and initiative order', async () => {
    // Arrange
    const set = vi.fn().mockResolvedValue(undefined);
    const update = vi.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({
      providers: [
        BattleCombatantsService,
        { provide: BattleRoomStateService, useValue: { roomPath: 'rooms/main-room', initiativeOrder: () => [] } },
        { provide: RealtimeDataService, useValue: { set, update } },
      ],
    });
    const service = TestBed.inject(BattleCombatantsService);

    // Act
    const id = await service.addEnemy({ type: 'enemy', name: 'Goblin', maxHp: 7, ac: 12 });

    // Assert
    expect(set).toHaveBeenCalledWith(`rooms/main-room/combatants/${id}`, expect.objectContaining({ currentHp: 7 }));
    expect(update).toHaveBeenCalledWith('rooms/main-room', expect.objectContaining({ initiativeOrder: [id] }));
  });
});
