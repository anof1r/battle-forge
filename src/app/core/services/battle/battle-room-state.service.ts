import { Injectable, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { tap } from 'rxjs';
import { BATTLE_STATUS } from '../../constants/battle-status.constants';
import { COMBATANT_STATUS, COMBATANT_TYPE } from '../../constants/combatant.constants';
import { MAIN_ROOM_ID, roomPath as buildRoomPath } from '../../constants/data-paths.constants';
import { BattleAction, BattleRoom, BattleUndoState } from '../../models';
import { Combatant } from '../../models/combatant.model';
import { generateUuid } from '../../utils/uuid.util';
import { RealtimeDataService } from '../realtime-data/realtime-data.service';

@Injectable({ providedIn: 'root' })
export class BattleRoomStateService {
  private readonly realtimeData = inject(RealtimeDataService);
  readonly roomPath = buildRoomPath(MAIN_ROOM_ID);
  private readonly actionHistory = signal<BattleAction[]>([]);
  readonly room = toSignal(
    this.realtimeData.subscribe<BattleRoom>(this.roomPath).pipe(
      tap((room) => this.actionHistory.set(room?.history ?? [])),
    ),
    { initialValue: null },
  );

  readonly battleStatus = computed(() => this.room()?.status ?? BATTLE_STATUS.PREPARATION);
  readonly combatants = computed(() => this.room()?.combatants ?? {});
  readonly initiativeOrder = computed(() => this.room()?.initiativeOrder ?? []);
  readonly currentRound = computed(() => this.room()?.currentRound ?? 1);
  readonly currentTurnIndex = computed(() => this.room()?.currentTurnIndex ?? 0);
  readonly history = this.actionHistory.asReadonly();
  readonly enemies = computed(() => Object.fromEntries(
    Object.entries(this.combatants()).filter(([, c]) => c.type === COMBATANT_TYPE.ENEMY),
  ));
  readonly playersInBattle = computed(() => Object.fromEntries(
    Object.entries(this.combatants()).filter(([, c]) => c.type === COMBATANT_TYPE.PLAYER),
  ));
  readonly sortedCombatants = computed(() => {
    const combatants = this.combatants();
    return this.initiativeOrder().map((id) => combatants[id]).filter((c): c is Combatant => !!c);
  });
  readonly sortedEnemies = computed(() =>
    this.sortedCombatants().filter((c) => c.type === COMBATANT_TYPE.ENEMY),
  );
  readonly aliveEnemies = computed(() =>
    this.sortedEnemies().filter((c) => c.status === COMBATANT_STATUS.ALIVE),
  );
  readonly currentCombatant = computed<Combatant | null>(() =>
    this.sortedCombatants()[this.currentTurnIndex()] ?? null,
  );
  readonly canUndo = computed(() => this.history().some((entry) => entry.reversible));

  currentHistory(): BattleAction[] {
    return this.actionHistory();
  }

  setHistory(history: BattleAction[]): void {
    this.actionHistory.set(history);
  }

  recordAction(
    action: Omit<BattleAction, 'id' | 'timestamp' | 'reversible'> & {
      undoState: BattleUndoState;
    },
  ): BattleAction[] {
    const entry: BattleAction = {
      id: generateUuid(),
      timestamp: Date.now(),
      reversible: true,
      ...action,
    };
    const history = [...this.currentHistory().slice(-49), entry];
    this.actionHistory.set(history);
    return history;
  }
}
