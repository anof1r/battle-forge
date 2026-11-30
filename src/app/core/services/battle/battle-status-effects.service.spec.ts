import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { COMBATANT_STATUS, COMBATANT_TYPE } from '../../constants/combatant.constants';
import { STATUS_EFFECT_TYPE } from '../../constants/status-effect.constants';
import { Combatant } from '../../models/combatant.model';
import { RealtimeDataService } from '../realtime-data/realtime-data.service';
import { BattleRoomStateService } from './battle-room-state.service';
import { BattleStatusEffectsService } from './battle-status-effects.service';

describe('BattleStatusEffectsService', () => {
  it('persists an effect for an active combatant with undo history', async () => {
    const combatant: Combatant = {
      id: 'player-1', type: COMBATANT_TYPE.PLAYER, name: 'Aria', initiative: 10,
      ac: 15, maxHp: 20, currentHp: 20, status: COMBATANT_STATUS.ALIVE,
    };
    const update = vi.fn().mockResolvedValue(undefined);
    TestBed.configureTestingModule({ providers: [
      { provide: RealtimeDataService, useValue: { update } },
      { provide: BattleRoomStateService, useValue: {
        roomPath: 'rooms/main-room', combatants: signal({ [combatant.id]: combatant }),
        recordAction: vi.fn().mockReturnValue([]),
      } },
    ] });
    const service = TestBed.inject(BattleStatusEffectsService);

    const added = await service.addStatusEffect(combatant.id, STATUS_EFFECT_TYPE.POISONED);

    expect(added).toBe(true);
    expect(update).toHaveBeenCalledWith('rooms/main-room', expect.objectContaining({
      'combatants/player-1/activeEffects': [expect.objectContaining({ type: STATUS_EFFECT_TYPE.POISONED })],
    }));
  });
});
