import { Injectable, inject } from '@angular/core';
import { RealtimeDataService } from '../realtime-data/realtime-data.service';
import { InitiativeService } from '../initiative/initiative.service';
import {
  AvatarOwnerType,
  AvatarReference,
  BattleRoom,
  SceneCreatureStack,
  SceneTransitionMode,
} from '../../models';
import {
  Combatant,
  StatusEffectOptions,
} from '../../models/combatant.model';
import { ParsedCharacter } from '../../models/character.model';
import { CharacterService } from '../character/character.service';
import { BATTLE_STATUS } from '../../constants/battle-status.constants';
import {
  COMBATANT_STATUS,
  COMBATANT_TYPE,
  DeathSaveResult,
} from '../../constants/combatant.constants';
import { BATTLE_ACTION_TYPE } from '../../constants/battle-action.constants';
import {
  STATUS_EFFECT_TRIGGER,
  StatusEffectType,
} from '../../constants/status-effect.constants';
import { withTimestamp } from '../../utils';
import { EMPTY_BATTLE_ROOM } from '../../constants/battle-room.constants';
import { BattleCombatantRulesService } from './battle-combatant-rules.service';
import { BattleRoomStateService } from './battle-room-state.service';
import { BattleStatusEffectsService } from './battle-status-effects.service';
import { BattleCombatantsService } from './battle-combatants/battle-combatants.service';
import { BattleHealthService } from './battle-health/battle-health.service';
import { Observable } from 'rxjs';

@Injectable({
  providedIn: 'root',
})
export class BattleService {
  private readonly state = inject(BattleRoomStateService);
  private readonly realtimeData = inject(RealtimeDataService);
  private readonly characterService = inject(CharacterService);
  private readonly initiativeService = inject(InitiativeService);
  private readonly combatantRules = inject(BattleCombatantRulesService);
  private readonly statusEffects = inject(BattleStatusEffectsService);
  private readonly battleCombatants = inject(BattleCombatantsService);
  private readonly battleHealth = inject(BattleHealthService);
  private readonly roomPath = this.state.roomPath;
  private readonly roomInitialization: Promise<void>;
  private turnTransition: Promise<void> | null = null;

  readonly battleStatus = this.state.battleStatus;
  readonly combatants = this.state.combatants;
  readonly initiativeOrder = this.state.initiativeOrder;
  readonly currentRound = this.state.currentRound;
  readonly currentTurnIndex = this.state.currentTurnIndex;
  readonly history = this.state.history;
  readonly enemies = this.state.enemies;
  readonly playersInBattle = this.state.playersInBattle;
  readonly sortedCombatants = this.state.sortedCombatants;
  readonly sortedEnemies = this.state.sortedEnemies;
  readonly aliveEnemies = this.state.aliveEnemies;
  readonly currentCombatant = this.state.currentCombatant;
  readonly canUndo = this.state.canUndo;

  constructor() {
    this.roomInitialization = this.ensureRoomExists();
  }

  private async ensureRoomExists(): Promise<void> {
    const existing = await this.realtimeData.get<BattleRoom>(this.roomPath);
    if (!existing) {
      await this.realtimeData.set(this.roomPath, withTimestamp(EMPTY_BATTLE_ROOM));
    }
  }

  async addEnemy(
    enemyData: Omit<Combatant, 'id' | 'initiative' | 'currentHp' | 'status' | 'lastUpdated'>,
  ): Promise<string> {
    return this.battleCombatants.addEnemy(enemyData);
  }

  addCreatureStacks(stacks: readonly SceneCreatureStack[]): Promise<string[]> {
    return this.battleCombatants.addCreatureStacks(stacks);
  }

  removeEnemy(enemyId: string): Promise<void> {
    return this.battleCombatants.removeEnemy(enemyId);
  }

  updateEnemy(enemyId: string, updates: Partial<Combatant>): Promise<void> {
    return this.battleCombatants.updateEnemy(enemyId, updates);
  }

  updateCombatant(combatantId: string, updates: Partial<Combatant>): Promise<void> {
    return this.battleCombatants.updateCombatant(combatantId, updates);
  }

  async syncAvatar(
    ownerType: AvatarOwnerType,
    ownerId: string,
    avatar: AvatarReference | null,
  ): Promise<void> {
    await this.roomInitialization;
    return this.battleCombatants.syncAvatar(ownerType, ownerId, avatar);
  }

  async syncPlayerCharacter(originalName: string, player: ParsedCharacter): Promise<void> {
    await this.roomInitialization;
    return this.battleCombatants.syncPlayerCharacter(originalName, player);
  }

  addPlayerToBattle(player: ParsedCharacter, initiative: number): Promise<void> {
    return this.battleCombatants.addPlayerToBattle(player, initiative);
  }

  async syncPlayersToBattle(players: readonly ParsedCharacter[]): Promise<void> {
    await this.roomInitialization;
    return this.battleCombatants.syncPlayersToBattle(players);
  }

  removePlayerFromBattle(playerName: string): Promise<void> {
    return this.battleCombatants.removePlayerFromBattle(playerName);
  }

  async sortInitiative(): Promise<void> {
    await this.initiativeService.sortByInitiative(this.roomPath, this.combatants());
  }

  // --- Общие методы ---
  async setInitiative(combatantId: string, initiative: number): Promise<void> {
    await this.initiativeService.setInitiative(this.roomPath, combatantId, initiative);
  }

  async rollInitiative(): Promise<void> {
    await this.initiativeService.sortByInitiative(this.roomPath, this.combatants());
    await this.realtimeData.update(
      this.roomPath,
      withTimestamp({
        status: BATTLE_STATUS.INITIATIVE,
        currentRound: 1,
        currentTurnIndex: 0,
      }),
    );
  }

  async startBattle(): Promise<void> {
    await this.realtimeData.update(
      this.roomPath,
      withTimestamp({ status: BATTLE_STATUS.BATTLE }),
    );
  }

  takeDamage(combatantId: string, damage: number): Observable<void> {
    return this.battleHealth.takeDamage(combatantId, damage);
  }

  async setCurrentTurn(combatantId: string): Promise<boolean> {
    const index = this.initiativeOrder().indexOf(combatantId);
    if (index < 0) return false;
    const history = this.state.recordAction({
      type: BATTLE_ACTION_TYPE.INITIATIVE,
      targetId: combatantId,
      value: index,
      description: `Текущий ход: ${this.combatants()[combatantId]?.name ?? combatantId}`,
      undoState: { currentTurnIndex: this.currentTurnIndex() },
    });
    await this.realtimeData.update(
      this.roomPath,
      withTimestamp({ currentTurnIndex: index, history }),
    );
    return true;
  }

  async moveCombatant(combatantId: string, direction: -1 | 1): Promise<boolean> {
    const order = [...this.initiativeOrder()];
    const index = order.indexOf(combatantId);
    const nextIndex = index + direction;
    if (index < 0 || nextIndex < 0 || nextIndex >= order.length) return false;
    [order[index], order[nextIndex]] = [order[nextIndex], order[index]];
    const history = this.state.recordAction({
      type: BATTLE_ACTION_TYPE.INITIATIVE,
      targetId: combatantId,
      value: direction,
      description: `Порядок инициативы изменён`,
      undoState: {
        initiativeOrder: this.initiativeOrder(),
        currentTurnIndex: this.currentTurnIndex(),
      },
    });
    const currentId = this.initiativeOrder()[this.currentTurnIndex()];
    await this.realtimeData.update(
      this.roomPath,
      withTimestamp({
        initiativeOrder: order,
        currentTurnIndex: Math.max(0, order.indexOf(currentId)),
        history,
      }),
    );
    return true;
  }

  damageAll(damage: number): Observable<void> {
    return this.battleHealth.damageAll(damage);
  }

  damageMany(combatantIds: readonly string[], damage: number): Observable<void> {
    return this.battleHealth.damageMany(combatantIds, damage);
  }

  heal(combatantId: string, amount: number): Observable<void> {
    return this.battleHealth.heal(combatantId, amount);
  }

  healMany(combatantIds: readonly string[], amount: number): Observable<void> {
    return this.battleHealth.healMany(combatantIds, amount);
  }

  setTemporaryHp(combatantId: string, amount: number): Observable<void> {
    return this.battleHealth.setTemporaryHp(combatantId, amount);
  }

  recordDeathSave(combatantId: string, result: DeathSaveResult): Observable<boolean> {
    return this.battleHealth.recordDeathSave(combatantId, result);
  }

  revive(combatantId: string, hp = 1): Observable<boolean> {
    return this.battleHealth.revive(combatantId, hp);
  }

  addStatusEffect(
    combatantId: string,
    type: StatusEffectType,
    options: StatusEffectOptions = {},
  ): Promise<boolean> {
    return this.statusEffects.addStatusEffect(combatantId, type, options);
  }

  removeStatusEffect(combatantId: string, effectId: string): Promise<boolean> {
    return this.statusEffects.removeStatusEffect(combatantId, effectId);
  }

  refreshStatusEffect(
    combatantId: string,
    effectId: string,
    durationTriggers: number,
    durationLabel?: string,
  ): Promise<boolean> {
    return this.statusEffects.refreshStatusEffect(combatantId, effectId, durationTriggers, durationLabel);
  }

  nextTurn(): Promise<void> {
    if (this.turnTransition) return this.turnTransition;
    this.turnTransition = this.advanceTurn().finally(() => {
      this.turnTransition = null;
    });
    return this.turnTransition;
  }

  async undoLastAction(): Promise<void> {
    const currentHistory = this.state.currentHistory();
    const last = currentHistory.at(-1);
    if (!last?.reversible) return;
    const remaining = currentHistory.slice(0, -1);

    if (last.undoState) {
      const updates: Record<string, unknown> = {
        history: remaining.length > 0 ? remaining : null,
        lastUpdated: Date.now(),
      };
      for (const [combatantId, combatant] of Object.entries(
        last.undoState.combatants ?? {},
      )) {
        updates[`combatants/${combatantId}`] = combatant;
      }
      if (last.undoState.initiativeOrder) {
        updates['initiativeOrder'] = last.undoState.initiativeOrder;
      }
      if (last.undoState.currentRound !== undefined) {
        updates['currentRound'] = last.undoState.currentRound;
      }
      if (last.undoState.currentTurnIndex !== undefined) {
        updates['currentTurnIndex'] = last.undoState.currentTurnIndex;
      }
      if (last.undoState.status !== undefined) updates['status'] = last.undoState.status;
      await this.realtimeData.update(this.roomPath, updates);
      for (const combatant of Object.values(last.undoState.combatants ?? {})) {
        if (combatant?.type === COMBATANT_TYPE.PLAYER && combatant.playerName) {
          await this.characterService.updatePlayerHealth(
            combatant.playerName,
            combatant.currentHp,
            combatant.temporaryHp ?? 0,
          );
        }
      }
      this.state.setHistory(remaining);
      return;
    }

    // Compatibility for actions recorded by an older client.
    if (last.previousValue === undefined) return;
    const combatant = this.combatants()[last.targetId];
    await this.realtimeData.update(`${this.roomPath}/combatants/${last.targetId}`, {
      currentHp: last.previousValue,
      ...(last.previousStatus ? { status: last.previousStatus } : {}),
      deathSaves: last.previousDeathSaves ?? null,
      lastUpdated: Date.now(),
    });
    if (combatant?.type === COMBATANT_TYPE.PLAYER && combatant.playerName) {
      await this.characterService.updatePlayerHealth(
        combatant.playerName,
        last.previousValue,
        combatant.temporaryHp ?? 0,
      );
    }
    this.state.setHistory(remaining);
  }

  async endBattle(): Promise<void> {
    await this.realtimeData.update(
      this.roomPath,
      withTimestamp({ status: BATTLE_STATUS.ENDED }),
    );
  }

  async resetScene(): Promise<void> {
    await this.realtimeData.set(this.roomPath, withTimestamp(EMPTY_BATTLE_ROOM));
    this.state.setHistory([]);
  }

  async finishScene(mode: SceneTransitionMode = 'preserve'): Promise<void> {
    const players = Object.values(this.playersInBattle());
    const retainedPlayers: Record<string, Combatant> = {};

    for (const player of players) {
      const rested = mode === 'long-rest' && player.status !== COMBATANT_STATUS.DEAD;
      const retained: Combatant = {
        ...player,
        initiative: 0,
        currentHp: rested ? player.maxHp : player.currentHp,
        temporaryHp: rested ? 0 : (player.temporaryHp ?? 0),
        status: rested ? COMBATANT_STATUS.ALIVE : player.status,
        lastUpdated: Date.now(),
      };
      delete retained.activeEffects;
      if (rested || retained.status === COMBATANT_STATUS.ALIVE) delete retained.deathSaves;
      retainedPlayers[player.id] = retained;
    }

    const previousOrder = this.initiativeOrder();
    const orderedPlayerIds = [
      ...previousOrder.filter((id) => retainedPlayers[id] !== undefined),
      ...Object.keys(retainedPlayers).filter((id) => !previousOrder.includes(id)),
    ];
    const nextRoom: BattleRoom = {
      status: BATTLE_STATUS.PREPARATION,
      currentRound: 1,
      currentTurnIndex: 0,
      combatants: retainedPlayers,
      initiativeOrder: orderedPlayerIds,
      lastUpdated: Date.now(),
    };

    await this.realtimeData.set(this.roomPath, nextRoom);
    if (mode === 'short-rest') {
      for (const player of players) {
        if (player.status === COMBATANT_STATUS.DEAD || !player.playerName) continue;
        await this.characterService.completeShortRest(player.playerName);
      }
    } else if (mode === 'long-rest') {
      for (const player of players) {
        if (player.status === COMBATANT_STATUS.DEAD || !player.playerName) continue;
        await this.characterService.completeLongRest(player.playerName, player.maxHp);
      }
    }
    this.state.setHistory([]);
  }

  private async advanceTurn(): Promise<void> {
    const room = this.state.room();
    if (!room || room.status !== BATTLE_STATUS.BATTLE || room.initiativeOrder.length === 0) {
      return;
    }

    const combatants = { ...room.combatants };
    const updates: Record<string, unknown> = {};
    const changedPlayerHp = new Map<string, number>();
    const currentId = room.initiativeOrder[room.currentTurnIndex];
    const current = currentId ? combatants[currentId] : undefined;
    if (current && current.status !== COMBATANT_STATUS.DEAD) {
      const processed = this.combatantRules.processTurnEffects(current, STATUS_EFFECT_TRIGGER.TURN_END);
      if (processed.changed) {
        combatants[current.id] = processed.combatant;
        updates[`combatants/${current.id}`] = processed.combatant;
        this.trackChangedPlayerHp(current, processed.combatant, changedPlayerHp);
      }
    }

    let nextIndex: number | null = null;
    let nextRound = room.currentRound;
    const orderLength = room.initiativeOrder.length;
    for (let offset = 1; offset <= orderLength; offset += 1) {
      const absoluteIndex = room.currentTurnIndex + offset;
      const candidateIndex = absoluteIndex % orderLength;
      const candidateId = room.initiativeOrder[candidateIndex];
      const candidate = combatants[candidateId];
      if (!candidate || candidate.status === COMBATANT_STATUS.DEAD) continue;

      const processed = this.combatantRules.processTurnEffects(candidate, STATUS_EFFECT_TRIGGER.TURN_START);
      if (processed.changed) {
        combatants[candidate.id] = processed.combatant;
        updates[`combatants/${candidate.id}`] = processed.combatant;
        this.trackChangedPlayerHp(candidate, processed.combatant, changedPlayerHp);
      }
      if (this.combatantRules.canTakeTurn(processed.combatant)) {
        nextIndex = candidateIndex;
        nextRound = room.currentRound + Math.floor(absoluteIndex / orderLength);
        break;
      }
    }

    if (nextIndex === null) {
      if (Object.keys(updates).length === 0) return;
    } else {
      updates['currentTurnIndex'] = nextIndex;
      updates['currentRound'] = nextRound;
    }
    updates['lastUpdated'] = Date.now();
    updates['history'] = this.state.recordAction({
      type: BATTLE_ACTION_TYPE.TURN,
      targetId: nextIndex === null ? '' : room.initiativeOrder[nextIndex],
      value: nextRound,
      description:
        nextIndex === null
          ? 'Эффекты хода обработаны'
          : `Ход: ${combatants[room.initiativeOrder[nextIndex]]?.name ?? 'участник'}`,
      undoState: {
        combatants: room.combatants,
        currentRound: room.currentRound,
        currentTurnIndex: room.currentTurnIndex,
      },
    });
    await this.realtimeData.update(this.roomPath, updates);

    for (const [playerName, hp] of changedPlayerHp) {
      await this.characterService.updatePlayerHp(playerName, hp);
    }
  }

  private trackChangedPlayerHp(
    before: Combatant,
    after: Combatant,
    changedPlayerHp: Map<string, number>,
  ): void {
    if (
      before.currentHp !== after.currentHp &&
      after.type === COMBATANT_TYPE.PLAYER &&
      after.playerName
    ) {
      changedPlayerHp.set(after.playerName, after.currentHp);
    }
  }

}
