import { Injectable, inject } from '@angular/core';
import { generateUuid } from '../../../utils/uuid.util';
import { AvatarOwnerType, AvatarReference, BattleRoom, SceneCreatureStack } from '../../../models';
import { Combatant } from '../../../models/combatant.model';
import { ParsedCharacter } from '../../../models/character.model';
import { COMBATANT_STATUS, COMBATANT_TYPE } from '../../../constants/combatant.constants';
import { withTimestamp } from '../../../utils';
import { RealtimeDataService } from '../../realtime-data/realtime-data.service';
import { BattleRoomStateService } from '../battle-room-state.service';

@Injectable({ providedIn: 'root' })
export class BattleCombatantsService {
  private readonly state = inject(BattleRoomStateService);
  private readonly realtimeData = inject(RealtimeDataService);
  private readonly roomPath = this.state.roomPath;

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

    updates['initiativeOrder'] = [...this.state.initiativeOrder(), ...ids];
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
    if (!this.state.combatants()[combatantId]) return;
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
        const updates: Record<string, unknown> = {};
    const now = Date.now();

    for (const combatant of Object.values(this.state.combatants())) {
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
        const originalId = `player_${originalName}`;
    const nextId = `player_${player.name}`;
    const current = this.state.combatants()[originalId];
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

    const initiativeOrder = this.state.initiativeOrder().map((id) =>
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
    if (this.state.combatants()[id]) {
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

  private async appendToInitiativeOrder(combatantId: string): Promise<void> {
    const currentOrder = this.state.initiativeOrder();
    if (currentOrder.includes(combatantId)) return;
    await this.realtimeData.update(
      this.roomPath,
      withTimestamp({ initiativeOrder: [...currentOrder, combatantId] }),
    );
  }

  private async removeFromInitiativeOrder(combatantId: string): Promise<void> {
    const order = this.state.initiativeOrder().filter((id) => id !== combatantId);
    await this.realtimeData.update(this.roomPath, withTimestamp({ initiativeOrder: order }));
  }

}
