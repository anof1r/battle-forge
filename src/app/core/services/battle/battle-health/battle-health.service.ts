import { Injectable, inject } from '@angular/core';
import { Combatant, DeathSaves } from '../../../models/combatant.model';
import { BATTLE_ACTION_TYPE } from '../../../constants/battle-action.constants';
import { COMBATANT_STATUS, COMBATANT_TYPE, DEATH_SAVE_RESULT, DeathSaveResult } from '../../../constants/combatant.constants';
import { CharacterService } from '../../character/character.service';
import { DamageCalculationService } from '../../damage-calculation/damage-calculation.service';
import { BattleCombatantRulesService } from '../battle-combatant-rules.service';
import { BattleRoomStateService } from '../battle-room-state.service';
import { Observable, concatMap, defer, from, map, of } from 'rxjs';
import { BattleApiService } from '../battle-api/battle-api.service';

@Injectable({ providedIn: 'root' })
export class BattleHealthService {
  private readonly state = inject(BattleRoomStateService);
  private readonly characterService = inject(CharacterService);
  private readonly damageCalc = inject(DamageCalculationService);
  private readonly combatantRules = inject(BattleCombatantRulesService);
  private readonly api = inject(BattleApiService);

  takeDamage(combatantId: string, damage: number): Observable<void> {
    return defer(() => {
      const c = this.state.combatants()[combatantId];
      if (!c || c.status === COMBATANT_STATUS.DEAD || damage <= 0) return of(undefined);
      const damaged = this.combatantRules.applyDamageToCombatant(c, damage);
      const history = this.state.recordAction({
        type: BATTLE_ACTION_TYPE.DAMAGE,
        targetId: combatantId,
        value: damage,
        description: `${c.name}: −${damage} HP`,
        undoState: { combatants: { [combatantId]: c } },
      });
      return this.api.update({
        [`combatants/${combatantId}/currentHp`]: damaged.currentHp,
        [`combatants/${combatantId}/temporaryHp`]: damaged.temporaryHp ?? 0,
        [`combatants/${combatantId}/status`]: damaged.status,
        [`combatants/${combatantId}/deathSaves`]: damaged.deathSaves ?? null,
        [`combatants/${combatantId}/lastUpdated`]: Date.now(),
        history,
        lastUpdated: Date.now(),
      }).pipe(concatMap(() =>
        c.type === COMBATANT_TYPE.PLAYER && c.playerName
          ? from(this.characterService.updatePlayerHealth(
              c.playerName,
              damaged.currentHp,
              damaged.temporaryHp ?? 0,
            ))
          : of(undefined),
      ));
    });
  }

  damageAll(damage: number): Observable<void> {
    return defer(() => {
      const targets = this.state.aliveEnemies();
      if (targets.length === 0) return of(undefined);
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
      return this.api.update(updates);
    });
  }

  damageMany(combatantIds: readonly string[], damage: number): Observable<void> {
    return defer(() => {
      const targets = [...new Set(combatantIds)]
        .map((id) => this.state.combatants()[id])
        .filter((combatant): combatant is Combatant =>
          !!combatant && combatant.status !== COMBATANT_STATUS.DEAD,
        );
      if (targets.length === 0 || damage <= 0) return of(undefined);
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
      return this.api.update(updates).pipe(concatMap(() =>
        from(Promise.all(changedPlayers.map((player) =>
          this.characterService.updatePlayerHealth(
            player.playerName!,
            player.currentHp,
            player.temporaryHp ?? 0,
          ),
        ))).pipe(map(() => undefined)),
      ));
    });
  }

  heal(combatantId: string, amount: number): Observable<void> {
    return defer(() => {
      const c = this.state.combatants()[combatantId];
      if (!c || c.status === COMBATANT_STATUS.DEAD || amount <= 0) return of(undefined);
      const newHp = this.damageCalc.applyHeal(c.currentHp, amount, c.maxHp);
      const status = newHp > 0 ? COMBATANT_STATUS.ALIVE : c.status;
      const history = this.state.recordAction({
        type: BATTLE_ACTION_TYPE.HEAL,
        targetId: combatantId,
        value: amount,
        description: `${c.name}: +${amount} HP`,
        undoState: { combatants: { [combatantId]: c } },
      });
      return this.api.update({
        [`combatants/${combatantId}/currentHp`]: newHp,
        [`combatants/${combatantId}/status`]: status,
        [`combatants/${combatantId}/deathSaves`]: newHp > 0 ? null : c.deathSaves,
        [`combatants/${combatantId}/lastUpdated`]: Date.now(),
        history,
        lastUpdated: Date.now(),
      }).pipe(concatMap(() =>
        c.type === COMBATANT_TYPE.PLAYER && c.playerName
          ? from(this.characterService.updatePlayerHealth(c.playerName, newHp, c.temporaryHp ?? 0))
          : of(undefined),
      ));
    });
  }

  healMany(combatantIds: readonly string[], amount: number): Observable<void> {
    return defer(() => {
      const targets = [...new Set(combatantIds)]
        .map((id) => this.state.combatants()[id])
        .filter((combatant): combatant is Combatant =>
          !!combatant && combatant.status !== COMBATANT_STATUS.DEAD,
        );
      if (targets.length === 0 || amount <= 0) return of(undefined);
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
      return this.api.update(updates).pipe(concatMap(() =>
        from(Promise.all(changedPlayers.map((player) =>
          this.characterService.updatePlayerHealth(
            player.playerName!,
            player.currentHp,
            player.temporaryHp ?? 0,
          ),
        ))).pipe(map(() => undefined)),
      ));
    });
  }

  setTemporaryHp(combatantId: string, amount: number): Observable<void> {
    return defer(() => {
      const combatant = this.state.combatants()[combatantId];
      if (!combatant || combatant.status === COMBATANT_STATUS.DEAD) return of(undefined);
      const temporaryHp = Math.max(0, Math.floor(amount));
      const history = this.state.recordAction({
        type: BATTLE_ACTION_TYPE.TEMP_HP,
        targetId: combatantId,
        value: temporaryHp,
        description: `${combatant.name}: временные HP ${temporaryHp}`,
        undoState: { combatants: { [combatantId]: combatant } },
      });
      return this.api.update({
        [`combatants/${combatantId}/temporaryHp`]: temporaryHp,
        [`combatants/${combatantId}/lastUpdated`]: Date.now(),
        history,
        lastUpdated: Date.now(),
      }).pipe(concatMap(() =>
        combatant.type === COMBATANT_TYPE.PLAYER && combatant.playerName
          ? from(this.characterService.updatePlayerHealth(
              combatant.playerName,
              combatant.currentHp,
              temporaryHp,
            ))
          : of(undefined),
      ));
    });
  }

  recordDeathSave(combatantId: string, result: DeathSaveResult): Observable<boolean> {
    return defer(() => {
      const combatant = this.state.combatants()[combatantId];
      if (
        !combatant ||
        combatant.type !== COMBATANT_TYPE.PLAYER ||
        combatant.status !== COMBATANT_STATUS.DOWNED
      ) {
        return of(false);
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
      return this.api.update({
        [`combatants/${combatantId}/currentHp`]: currentHp,
        [`combatants/${combatantId}/status`]: status,
        [`combatants/${combatantId}/deathSaves`]:
          status === COMBATANT_STATUS.ALIVE ? null : deathSaves,
        [`combatants/${combatantId}/lastUpdated`]: Date.now(),
        history,
        lastUpdated: Date.now(),
      }).pipe(concatMap(() =>
        currentHp > 0 && combatant.playerName
          ? from(this.characterService.updatePlayerHealth(
              combatant.playerName,
              currentHp,
              combatant.temporaryHp ?? 0,
            )).pipe(map(() => true))
          : of(true),
      ));
    });
  }

  revive(combatantId: string, hp = 1): Observable<boolean> {
    return defer(() => {
      const combatant = this.state.combatants()[combatantId];
      if (!combatant || combatant.status === COMBATANT_STATUS.ALIVE) return of(false);

      const currentHp = Math.max(1, Math.min(combatant.maxHp, Math.floor(hp)));
      const history = this.state.recordAction({
        type: BATTLE_ACTION_TYPE.HEAL,
        targetId: combatantId,
        value: currentHp,
        description: `${combatant.name}: возвращён в бой`,
        undoState: { combatants: { [combatantId]: combatant } },
      });
      return this.api.update({
        [`combatants/${combatantId}/currentHp`]: currentHp,
        [`combatants/${combatantId}/status`]: COMBATANT_STATUS.ALIVE,
        [`combatants/${combatantId}/deathSaves`]: null,
        [`combatants/${combatantId}/lastUpdated`]: Date.now(),
        history,
        lastUpdated: Date.now(),
      }).pipe(concatMap(() =>
        combatant.type === COMBATANT_TYPE.PLAYER && combatant.playerName
          ? from(this.characterService.updatePlayerHealth(
              combatant.playerName,
              currentHp,
              combatant.temporaryHp ?? 0,
            )).pipe(map(() => true))
          : of(true),
      ));
    });
  }

}
