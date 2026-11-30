import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';
import { BATTLE_STATUS } from '../../constants/battle-status.constants';
import { COMBATANT_STATUS, COMBATANT_TYPE } from '../../constants/combatant.constants';
import { BattleRoom } from '../../models';
import { RealtimeDataService } from '../realtime-data/realtime-data.service';
import { BattleRoomStateService } from './battle-room-state.service';

describe('BattleRoomStateService', () => {
  it('derives the current combatant and history from the live room', () => {
    const room: BattleRoom = {
      status: BATTLE_STATUS.BATTLE,
      currentRound: 2,
      currentTurnIndex: 0,
      initiativeOrder: ['player-1'],
      combatants: {
        'player-1': { id: 'player-1', type: COMBATANT_TYPE.PLAYER, name: 'Aria',
          initiative: 10, ac: 15, maxHp: 20, currentHp: 20, status: COMBATANT_STATUS.ALIVE },
      },
      lastUpdated: 1,
    };
    TestBed.configureTestingModule({
      providers: [{ provide: RealtimeDataService, useValue: { subscribe: vi.fn().mockReturnValue(of(room)) } }],
    });

    const state = TestBed.inject(BattleRoomStateService);

    expect(state.currentCombatant()?.name).toBe('Aria');
    expect(state.currentRound()).toBe(2);
    expect(state.history()).toEqual([]);
  });
});
