import { generateUuid } from '../../utils/uuid.util';
import { Injectable, inject } from '@angular/core';
import { RealtimeDataService } from '../realtime-data/realtime-data.service';
import { InitiativeService } from '../initiative/initiative.service';
import { DamageCalculationService } from '../damage-calculation/damage-calculation.service';
import {
  AvatarOwnerType,
  AvatarReference,
  BattleRoom,
  SceneCreatureStack,
  SceneTransitionMode,
} from '../../models';
import {
  Combatant,
  DeathSaves,
  StatusEffectOptions,
} from '../../models/combatant.model';
import { ParsedCharacter } from '../../models/character.model';
import { CharacterService } from '../character/character.service';
import { BATTLE_STATUS } from '../../constants/battle-status.constants';
import {
  COMBATANT_STATUS,
  COMBATANT_TYPE,
  DEATH_SAVE_RESULT,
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

@Injectable({
  providedIn: 'root',
})
export class BattleService {
  private readonly state = inject(BattleRoomStateService);
  private readonly realtimeData = inject(RealtimeDataService);
  private readonly characterService = inject(CharacterService);
  private readonly initiativeService = inject(InitiativeService);
  private readonly damageCalc = inject(DamageCalculationService);
  private readonly combatantRules = inject(BattleCombatantRulesService);
  private readonly statusEffects = inject(BattleStatusEffectsService);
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

  // --- Методы для врагов ---
  async addEnemy(
    enemyData: Omit<Combatant, 'id' | 'initiative' | 'currentHp' | 'status' | 'lastUpdated'>,
  ): Promise<string> {
    const id = `enemy_${generateUuid()}`;
    const combatant: Combatant = {
      id,
      initiative: 0,
      currentHp: enemyData.maxHp,
      status: COMBATANT_STATUS.ALIVE,
      lastUpdated: Date.now(),
      ...enemyData,
    };
    await this.realtimeData.set(`${this.roomPath}/combatants/${id}`, combatant);
    await this.appendToInitiativeOrder(id);
    return id;
  }

  async addCreatureStacks(stacks: readonly SceneCreatureStack[]): Promise<string[]> {
    const validStacks = stacks.filter((stack) => stack.quantity > 0);
    if (validStacks.length === 0) return [];

    const now = Date.now();
    const ids: string[] = [];
    const updates: Record<string, unknown> = {};

    for (const { template, quantity } of validStacks) {
      for (let index = 0; index < quantity; index += 1) {
        const id = `enemy_${generateUuid()}`;
        ids.push(id);
        updates[`combatants/${id}`] = {
          id,
          type: COMBATANT_TYPE.ENEMY,
          subtype: template.subtype ?? '',
          name: quantity > 1 ? `${template.name} ${index + 1}` : template.name,
          initiative: 0,
          ac: template.ac,
          maxHp: template.maxHp,
          currentHp: template.maxHp,
          status: COMBATANT_STATUS.ALIVE,
          enemyId: template.id,
          ...(template.avatar ? { avatar: template.avatar } : {}),
          actions: template.actions ?? [],
          abilities: template.abilities ?? [],
          resistances: template.resistances ?? [],
          statuses: template.statuses ?? [],
          lastUpdated: now,
        } satisfies Combatant;
      }
    }

    updates['initiativeOrder'] = [...this.initiativeOrder(), ...ids];
    updates['lastUpdated'] = now;
    await this.realtimeData.update(this.roomPath, updates);
    return ids;
  }

  async removeEnemy(enemyId: string): Promise<void> {
    await this.realtimeData.remove(`${this.roomPath}/combatants/${enemyId}`);
    await this.removeFromInitiativeOrder(enemyId);
  }

  async updateEnemy(enemyId: string, updates: Partial<Combatant>): Promise<void> {
    await this.updateCombatant(enemyId, updates);
  }

  async updateCombatant(combatantId: string, updates: Partial<Combatant>): Promise<void> {
    if (!this.combatants()[combatantId]) return;
    await this.realtimeData.update(
      `${this.roomPath}/combatants/${combatantId}`,
      withTimestamp(updates),
    );
  }

  async syncAvatar(
    ownerType: AvatarOwnerType,
    ownerId: string,
    avatar: AvatarReference | null,
  ): Promise<void> {
    await this.roomInitialization;
    const updates: Record<string, unknown> = {};
    const now = Date.now();

    for (const combatant of Object.values(this.combatants())) {
      const belongsToOwner = ownerType === 'player'
        ? combatant.type === COMBATANT_TYPE.PLAYER && combatant.playerName === ownerId
        : combatant.type === COMBATANT_TYPE.ENEMY && combatant.enemyId === ownerId;
      if (!belongsToOwner) continue;
      updates[`combatants/${combatant.id}/avatar`] = avatar;
      updates[`combatants/${combatant.id}/lastUpdated`] = now;
    }

    if (Object.keys(updates).length === 0) return;
    updates['lastUpdated'] = now;
    await this.realtimeData.update(this.roomPath, updates);
  }

  // --- Методы для игроков ---
  async syncPlayerCharacter(originalName: string, player: ParsedCharacter): Promise<void> {
    await this.roomInitialization;
    const originalId = `player_${originalName}`;
    const nextId = `player_${player.name}`;
    const current = this.combatants()[originalId];
    if (!current || current.type !== COMBATANT_TYPE.PLAYER) return;

    const currentHp = Math.min(player.maxHp, Math.max(0, player.currentHp));
    const updated: Combatant = {
      ...current,
      id: nextId,
      name: player.name,
      playerName: player.name,
      ac: player.ac,
      maxHp: player.maxHp,
      currentHp,
      temporaryHp: Math.max(0, player.temporaryHp ?? 0),
      status: currentHp > 0
        ? COMBATANT_STATUS.ALIVE
        : current.status === COMBATANT_STATUS.DEAD
          ? COMBATANT_STATUS.DEAD
          : COMBATANT_STATUS.DOWNED,
      avatar: player.avatar,
      resistances: current.resistances ?? player.resistances ?? [],
      lastUpdated: Date.now(),
    };
    if (currentHp > 0) delete updated.deathSaves;

    const initiativeOrder = this.initiativeOrder().map((id) =>
      id === originalId ? nextId : id,
    );
    const updates: Record<string, unknown> = {
      [`combatants/${nextId}`]: updated,
      initiativeOrder: [...new Set(initiativeOrder)],
      lastUpdated: Date.now(),
    };
    if (originalId !== nextId) updates[`combatants/${originalId}`] = null;
    await this.realtimeData.update(this.roomPath, updates);
  }
  async addPlayerToBattle(player: ParsedCharacter, initiative: number): Promise<void> {
    const id = `player_${player.name}`;
    if (this.combatants()[id]) {
      await this.appendToInitiativeOrder(id);
      return;
    }
    const combatant: Combatant = {
      id,
      type: COMBATANT_TYPE.PLAYER,
      name: player.name,
      initiative,
      ac: player.ac,
      maxHp: player.maxHp,
      currentHp: player.currentHp,
      temporaryHp: player.temporaryHp ?? 0,
      status: COMBATANT_STATUS.ALIVE,
      playerName: player.name,
      resistances: player.resistances ?? [],
      ...(player.avatar ? { avatar: player.avatar } : {}),
      emoji: '🧙',
      lastUpdated: Date.now(),
    };
    await this.realtimeData.set(`${this.roomPath}/combatants/${id}`, combatant);
    await this.appendToInitiativeOrder(id);
  }

  async syncPlayersToBattle(players: readonly ParsedCharacter[]): Promise<void> {
    await this.roomInitialization;
    if (players.length === 0) return;

    const persistedRoom = await this.realtimeData.get<BattleRoom>(this.roomPath);
    const combatants = persistedRoom?.combatants ?? {};
    const persistedOrder = persistedRoom?.initiativeOrder ?? [];
    const initiativeOrder = [...new Set(persistedOrder)];
    const updates: Record<string, unknown> = {};

    for (const player of players) {
      const id = `player_${player.name}`;
      const combatant = combatants[id];
      if (!combatant) {
        updates[`combatants/${id}`] = this.createPlayerCombatant(player, 0);
      } else if (
        combatant.avatar?.key !== player.avatar?.key ||
        combatant.avatar?.version !== player.avatar?.version
      ) {
        updates[`combatants/${id}/avatar`] = player.avatar ?? null;
        updates[`combatants/${id}/lastUpdated`] = Date.now();
      }
      if (combatant && combatant.resistances === undefined) {
        updates[`combatants/${id}/resistances`] = player.resistances ?? [];
        updates[`combatants/${id}/lastUpdated`] = Date.now();
      }
      if (!initiativeOrder.includes(id)) initiativeOrder.push(id);
    }

    if (Object.keys(updates).length === 0 && initiativeOrder.length === persistedOrder.length) {
      return;
    }

    await this.realtimeData.update(this.roomPath, {
      ...updates,
      initiativeOrder,
      lastUpdated: Date.now(),
    });
  }

  async removePlayerFromBattle(playerName: string): Promise<void> {
    const id = `player_${playerName}`;
    await this.realtimeData.remove(`${this.roomPath}/combatants/${id}`);
    await this.removeFromInitiativeOrder(id);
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

  async takeDamage(combatantId: string, damage: number): Promise<void> {
    const c = this.combatants()[combatantId];
    if (!c || c.status === COMBATANT_STATUS.DEAD || damage <= 0) return;
    const damaged = this.combatantRules.applyDamageToCombatant(c, damage);
    const history = this.state.recordAction({
      type: BATTLE_ACTION_TYPE.DAMAGE,
      targetId: combatantId,
      value: damage,
      description: `${c.name}: −${damage} HP`,
      undoState: { combatants: { [combatantId]: c } },
    });
    await this.realtimeData.update(this.roomPath, {
      [`combatants/${combatantId}/currentHp`]: damaged.currentHp,
      [`combatants/${combatantId}/temporaryHp`]: damaged.temporaryHp ?? 0,
      [`combatants/${combatantId}/status`]: damaged.status,
      [`combatants/${combatantId}/deathSaves`]: damaged.deathSaves ?? null,
      [`combatants/${combatantId}/lastUpdated`]: Date.now(),
      history,
      lastUpdated: Date.now(),
    });

    if (c.type === COMBATANT_TYPE.PLAYER && c.playerName) {
      await this.characterService.updatePlayerHealth(
        c.playerName,
        damaged.currentHp,
        damaged.temporaryHp ?? 0,
      );
    }
  }

  private createPlayerCombatant(player: ParsedCharacter, initiative: number): Combatant {
    return {
      id: `player_${player.name}`,
      type: COMBATANT_TYPE.PLAYER,
      name: player.name,
      initiative,
      ac: player.ac,
      maxHp: player.maxHp,
      currentHp: player.currentHp,
      temporaryHp: player.temporaryHp ?? 0,
      status: COMBATANT_STATUS.ALIVE,
      playerName: player.name,
      resistances: player.resistances ?? [],
      ...(player.avatar ? { avatar: player.avatar } : {}),
      emoji: '🧙',
      lastUpdated: Date.now(),
    };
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

  async damageAll(damage: number): Promise<void> {
    const targets = this.aliveEnemies();
    if (targets.length === 0) return;
    const now = Date.now();
    const updates: Record<string, unknown> = {};
    const before: Record<string, Combatant> = {};
    for (const enemy of targets) {
      before[enemy.id] = enemy;
      const damaged = this.combatantRules.applyDamageToCombatant(enemy, damage);
      updates[`combatants/${enemy.id}/currentHp`] = damaged.currentHp;
      updates[`combatants/${enemy.id}/temporaryHp`] = damaged.temporaryHp ?? 0;
      updates[`combatants/${enemy.id}/status`] = damaged.status;
      updates[`combatants/${enemy.id}/lastUpdated`] = now;
    }
    updates['history'] = this.state.recordAction({
      type: BATTLE_ACTION_TYPE.DAMAGE,
      targetId: 'all',
      value: damage,
      description: `Массовый урон: ${damage}`,
      undoState: { combatants: before },
    });
    updates['lastUpdated'] = now;
    await this.realtimeData.update(this.roomPath, updates);
  }

  async damageMany(combatantIds: readonly string[], damage: number): Promise<void> {
    const targets = [...new Set(combatantIds)]
      .map((id) => this.combatants()[id])
      .filter((combatant): combatant is Combatant =>
        !!combatant && combatant.status !== COMBATANT_STATUS.DEAD,
      );
    if (targets.length === 0 || damage <= 0) return;
    const now = Date.now();
    const updates: Record<string, unknown> = {};
    const before: Record<string, Combatant> = {};
    const changedPlayers: Combatant[] = [];
    for (const target of targets) {
      before[target.id] = target;
      const damaged = this.combatantRules.applyDamageToCombatant(target, damage);
      updates[`combatants/${target.id}`] = { ...damaged, lastUpdated: now };
      if (damaged.type === COMBATANT_TYPE.PLAYER && damaged.playerName) changedPlayers.push(damaged);
    }
    updates['history'] = this.state.recordAction({
      type: BATTLE_ACTION_TYPE.DAMAGE,
      targetId: targets.map((target) => target.id).join(','),
      value: damage,
      description: `${targets.length} цел.: −${damage} HP`,
      undoState: { combatants: before },
    });
    updates['lastUpdated'] = now;
    await this.realtimeData.update(this.roomPath, updates);
    for (const player of changedPlayers) {
      await this.characterService.updatePlayerHealth(
        player.playerName!,
        player.currentHp,
        player.temporaryHp ?? 0,
      );
    }
  }

  async heal(combatantId: string, amount: number): Promise<void> {
    const c = this.combatants()[combatantId];
    if (!c || c.status === COMBATANT_STATUS.DEAD || amount <= 0) return;
    const newHp = this.damageCalc.applyHeal(c.currentHp, amount, c.maxHp);
    const status = newHp > 0 ? COMBATANT_STATUS.ALIVE : c.status;
    const history = this.state.recordAction({
      type: BATTLE_ACTION_TYPE.HEAL,
      targetId: combatantId,
      value: amount,
      description: `${c.name}: +${amount} HP`,
      undoState: { combatants: { [combatantId]: c } },
    });
    await this.realtimeData.update(this.roomPath, {
      [`combatants/${combatantId}/currentHp`]: newHp,
      [`combatants/${combatantId}/status`]: status,
      [`combatants/${combatantId}/deathSaves`]: newHp > 0 ? null : c.deathSaves,
      [`combatants/${combatantId}/lastUpdated`]: Date.now(),
      history,
      lastUpdated: Date.now(),
    });
    if (c.type === COMBATANT_TYPE.PLAYER && c.playerName) {
      await this.characterService.updatePlayerHealth(c.playerName, newHp, c.temporaryHp ?? 0);
    }
  }

  async healMany(combatantIds: readonly string[], amount: number): Promise<void> {
    const targets = [...new Set(combatantIds)]
      .map((id) => this.combatants()[id])
      .filter((combatant): combatant is Combatant =>
        !!combatant && combatant.status !== COMBATANT_STATUS.DEAD,
      );
    if (targets.length === 0 || amount <= 0) return;
    const now = Date.now();
    const updates: Record<string, unknown> = {};
    const before: Record<string, Combatant> = {};
    const changedPlayers: Combatant[] = [];
    for (const target of targets) {
      before[target.id] = target;
      const currentHp = this.damageCalc.applyHeal(target.currentHp, amount, target.maxHp);
      const healed: Combatant = {
        ...target,
        currentHp,
        status: currentHp > 0 ? COMBATANT_STATUS.ALIVE : target.status,
      };
      if (currentHp > 0) delete healed.deathSaves;
      updates[`combatants/${target.id}`] = { ...healed, lastUpdated: now };
      if (healed.type === COMBATANT_TYPE.PLAYER && healed.playerName) changedPlayers.push(healed);
    }
    updates['history'] = this.state.recordAction({
      type: BATTLE_ACTION_TYPE.HEAL,
      targetId: targets.map((target) => target.id).join(','),
      value: amount,
      description: `${targets.length} цел.: +${amount} HP`,
      undoState: { combatants: before },
    });
    updates['lastUpdated'] = now;
    await this.realtimeData.update(this.roomPath, updates);
    for (const player of changedPlayers) {
      await this.characterService.updatePlayerHealth(
        player.playerName!,
        player.currentHp,
        player.temporaryHp ?? 0,
      );
    }
  }

  async setTemporaryHp(combatantId: string, amount: number): Promise<void> {
    const combatant = this.combatants()[combatantId];
    if (!combatant || combatant.status === COMBATANT_STATUS.DEAD) return;
    const temporaryHp = Math.max(0, Math.floor(amount));
    const history = this.state.recordAction({
      type: BATTLE_ACTION_TYPE.TEMP_HP,
      targetId: combatantId,
      value: temporaryHp,
      description: `${combatant.name}: временные HP ${temporaryHp}`,
      undoState: { combatants: { [combatantId]: combatant } },
    });
    await this.realtimeData.update(this.roomPath, {
      [`combatants/${combatantId}/temporaryHp`]: temporaryHp,
      [`combatants/${combatantId}/lastUpdated`]: Date.now(),
      history,
      lastUpdated: Date.now(),
    });
    if (combatant.type === COMBATANT_TYPE.PLAYER && combatant.playerName) {
      await this.characterService.updatePlayerHealth(
        combatant.playerName,
        combatant.currentHp,
        temporaryHp,
      );
    }
  }

  async recordDeathSave(combatantId: string, result: DeathSaveResult): Promise<boolean> {
    const combatant = this.combatants()[combatantId];
    if (
      !combatant ||
      combatant.type !== COMBATANT_TYPE.PLAYER ||
      combatant.status !== COMBATANT_STATUS.DOWNED
    ) {
      return false;
    }

    const current = combatant.deathSaves ?? { successes: 0, failures: 0 };
    let deathSaves: DeathSaves = { ...current };
    let status: Combatant['status'] = combatant.status;
    let currentHp = combatant.currentHp;

    if (result === DEATH_SAVE_RESULT.CRITICAL_SUCCESS) {
      currentHp = 1;
      status = COMBATANT_STATUS.ALIVE;
      deathSaves = { successes: 0, failures: 0 };
    } else if (result === DEATH_SAVE_RESULT.CRITICAL_FAILURE) {
      deathSaves.failures = Math.min(3, deathSaves.failures + 2);
    } else if (result === DEATH_SAVE_RESULT.SUCCESS) {
      deathSaves.successes = Math.min(3, deathSaves.successes + 1);
    } else {
      deathSaves.failures = Math.min(3, deathSaves.failures + 1);
    }

    if (status !== COMBATANT_STATUS.ALIVE) {
      if (deathSaves.failures >= 3) status = COMBATANT_STATUS.DEAD;
      else if (deathSaves.successes >= 3) status = COMBATANT_STATUS.STABLE;
    }

    const history = this.state.recordAction({
      type: BATTLE_ACTION_TYPE.STATUS_CHANGE,
      targetId: combatantId,
      value: 0,
      description: `${combatant.name}: спасбросок от смерти`,
      undoState: { combatants: { [combatantId]: combatant } },
    });
    await this.realtimeData.update(this.roomPath, {
      [`combatants/${combatantId}/currentHp`]: currentHp,
      [`combatants/${combatantId}/status`]: status,
      [`combatants/${combatantId}/deathSaves`]:
        status === COMBATANT_STATUS.ALIVE ? null : deathSaves,
      [`combatants/${combatantId}/lastUpdated`]: Date.now(),
      history,
      lastUpdated: Date.now(),
    });
    if (currentHp > 0 && combatant.playerName) {
      await this.characterService.updatePlayerHealth(
        combatant.playerName,
        currentHp,
        combatant.temporaryHp ?? 0,
      );
    }
    return true;
  }

  async revive(combatantId: string, hp = 1): Promise<boolean> {
    const combatant = this.combatants()[combatantId];
    if (!combatant || combatant.status === COMBATANT_STATUS.ALIVE) return false;

    const currentHp = Math.max(1, Math.min(combatant.maxHp, Math.floor(hp)));
    const history = this.state.recordAction({
      type: BATTLE_ACTION_TYPE.HEAL,
      targetId: combatantId,
      value: currentHp,
      description: `${combatant.name}: возвращён в бой`,
      undoState: { combatants: { [combatantId]: combatant } },
    });
    await this.realtimeData.update(this.roomPath, {
      [`combatants/${combatantId}/currentHp`]: currentHp,
      [`combatants/${combatantId}/status`]: COMBATANT_STATUS.ALIVE,
      [`combatants/${combatantId}/deathSaves`]: null,
      [`combatants/${combatantId}/lastUpdated`]: Date.now(),
      history,
      lastUpdated: Date.now(),
    });
    if (combatant.type === COMBATANT_TYPE.PLAYER && combatant.playerName) {
      await this.characterService.updatePlayerHealth(
        combatant.playerName,
        currentHp,
        combatant.temporaryHp ?? 0,
      );
    }
    return true;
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

  private async appendToInitiativeOrder(combatantId: string): Promise<void> {
    const currentOrder = this.initiativeOrder();
    if (currentOrder.includes(combatantId)) return;
    await this.realtimeData.update(
      this.roomPath,
      withTimestamp({ initiativeOrder: [...currentOrder, combatantId] }),
    );
  }

  private async removeFromInitiativeOrder(combatantId: string): Promise<void> {
    const order = this.initiativeOrder().filter((id) => id !== combatantId);
    await this.realtimeData.update(this.roomPath, withTimestamp({ initiativeOrder: order }));
  }

}
