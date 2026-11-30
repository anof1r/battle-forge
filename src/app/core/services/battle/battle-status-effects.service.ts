import { Injectable, inject } from '@angular/core';
import { TranslocoService } from '@jsverse/transloco';
import { BATTLE_ACTION_TYPE } from '../../constants/battle-action.constants';
import { COMBATANT_STATUS } from '../../constants/combatant.constants';
import {
  getStatusEffectDefinition,
  STATUS_EFFECT_TYPE,
  STATUS_EFFECT_TRIGGER,
  StatusEffectType,
} from '../../constants/status-effect.constants';
import { ActiveStatusEffect, Combatant, StatusEffectOptions } from '../../models/combatant.model';
import { generateUuid } from '../../utils/uuid.util';
import { RealtimeDataService } from '../realtime-data/realtime-data.service';
import { BattleRoomStateService } from './battle-room-state.service';

@Injectable({ providedIn: 'root' })
export class BattleStatusEffectsService {
  private readonly state = inject(BattleRoomStateService);
  private readonly realtimeData = inject(RealtimeDataService);
  private readonly i18n = inject(TranslocoService);

  async addStatusEffect(
    combatantId: string,
    type: StatusEffectType,
    options: StatusEffectOptions = {},
  ): Promise<boolean> {
    const combatant = this.state.combatants()[combatantId];
    if (!combatant || combatant.status === COMBATANT_STATUS.DEAD) return false;
    const currentEffects = combatant.activeEffects ?? [];
    if (
      type !== STATUS_EFFECT_TYPE.BUFF &&
      currentEffects.some((effect) =>
        type === STATUS_EFFECT_TYPE.RESOURCE_ACTIVE
          ? effect.type === type && effect.resourceId === options.resourceId
          : effect.type === type,
      )
    ) return false;

    const definition = getStatusEffectDefinition(type);
    const damagePerTrigger = Math.max(0, Math.floor(options.damagePerTrigger ?? 0));
    const durationTriggers = Math.max(0, Math.floor(options.durationTriggers ?? 0));
    const hasTurnBehavior = damagePerTrigger > 0 || durationTriggers > 0;
    const effect: ActiveStatusEffect = {
      id: `effect_${generateUuid()}`,
      type,
      appliedAt: Date.now(),
      ...(damagePerTrigger > 0 ? { damagePerTrigger } : {}),
      ...(hasTurnBehavior
        ? { trigger: options.trigger ?? STATUS_EFFECT_TRIGGER.TURN_START }
        : {}),
      ...(durationTriggers > 0 ? { remainingTriggers: durationTriggers } : {}),
      ...(options.source?.trim() ? { source: options.source.trim() } : {}),
      ...(options.concentrationSourceId
        ? { concentrationSourceId: options.concentrationSourceId }
        : {}),
      ...(options.saveAbility?.trim() ? { saveAbility: options.saveAbility.trim() } : {}),
      ...((options.saveDc ?? 0) > 0 ? { saveDc: Math.floor(options.saveDc!) } : {}),
      ...(options.notes?.trim() ? { notes: options.notes.trim() } : {}),
      ...(options.resourceId?.trim() ? { resourceId: options.resourceId.trim() } : {}),
      ...(options.customLabel?.trim() ? { customLabel: options.customLabel.trim() } : {}),
      ...(options.customIcon?.trim() ? { customIcon: options.customIcon.trim() } : {}),
      ...(options.durationLabel?.trim() ? { durationLabel: options.durationLabel.trim() } : {}),
      ...(options.statModifiers?.length ? { statModifiers: options.statModifiers } : {}),
      ...(options.effectRuleId ? { effectRuleId: options.effectRuleId } : {}),
    };
    const before: Record<string, Combatant> = {};
    const updates: Record<string, unknown> = {};
    if (options.concentrationSourceId) {
      for (const candidate of Object.values(this.state.combatants())) {
        const effects = candidate.activeEffects ?? [];
        const filtered = effects.filter(
          (active) => active.concentrationSourceId !== options.concentrationSourceId,
        );
        if (filtered.length === effects.length) continue;
        before[candidate.id] = candidate;
        updates[`combatants/${candidate.id}/activeEffects`] =
          filtered.length > 0 ? filtered : null;
        updates[`combatants/${candidate.id}/lastUpdated`] = Date.now();
      }
    }
    before[combatantId] ??= combatant;
    const targetEffects = options.concentrationSourceId
      ? currentEffects.filter(
          (active) => active.concentrationSourceId !== options.concentrationSourceId,
        )
      : currentEffects;
    updates[`combatants/${combatantId}/activeEffects`] = [...targetEffects, effect];
    updates[`combatants/${combatantId}/lastUpdated`] = Date.now();
    updates['history'] = this.state.recordAction({
      type: BATTLE_ACTION_TYPE.STATUS_CHANGE,
      targetId: combatantId,
      value: 0,
      description: `${combatant.name}: ${effect.customLabel ?? definition.label}`,
      undoState: { combatants: before },
    });
    updates['lastUpdated'] = Date.now();
    await this.realtimeData.update(this.state.roomPath, updates);
    return true;
  }

  async removeStatusEffect(combatantId: string, effectId: string): Promise<boolean> {
    const combatant = this.state.combatants()[combatantId];
    if (!combatant) return false;
    const currentEffects = combatant.activeEffects ?? [];
    const removed = currentEffects.find((effect) => effect.id === effectId);
    if (!removed) return false;

    const before: Record<string, Combatant> = {};
    const updates: Record<string, unknown> = {};
    for (const candidate of Object.values(this.state.combatants())) {
      const effects = candidate.activeEffects ?? [];
      const filtered = removed.concentrationSourceId
        ? effects.filter(
            (effect) => effect.concentrationSourceId !== removed.concentrationSourceId,
          )
        : candidate.id === combatantId
          ? effects.filter((effect) => effect.id !== effectId)
          : effects;
      if (filtered.length === effects.length) continue;
      before[candidate.id] = candidate;
      updates[`combatants/${candidate.id}/activeEffects`] = filtered.length > 0 ? filtered : null;
      updates[`combatants/${candidate.id}/lastUpdated`] = Date.now();
    }
    const definition = getStatusEffectDefinition(removed.type);
    updates['history'] = this.state.recordAction({
      type: BATTLE_ACTION_TYPE.STATUS_CHANGE,
      targetId: combatantId,
      value: 0,
      description: this.i18n.translate('battleHistory.effectRemoved', {
        name: combatant.name,
        label: removed.customLabel ?? definition.label,
      }),
      undoState: { combatants: before },
    });
    updates['lastUpdated'] = Date.now();
    await this.realtimeData.update(this.state.roomPath, updates);
    return true;
  }

  async refreshStatusEffect(
    combatantId: string,
    effectId: string,
    durationTriggers: number,
    durationLabel?: string,
  ): Promise<boolean> {
    const combatant = this.state.combatants()[combatantId];
    if (!combatant) return false;
    const currentEffects = combatant.activeEffects ?? [];
    const effect = currentEffects.find((candidate) => candidate.id === effectId);
    if (!effect) return false;

    const remainingTriggers = Math.max(1, Math.floor(durationTriggers));
    const activeEffects = currentEffects.map((candidate) =>
      candidate.id === effectId
        ? {
            ...candidate,
            trigger: candidate.trigger ?? STATUS_EFFECT_TRIGGER.TURN_END,
            remainingTriggers,
            ...(durationLabel?.trim() ? { durationLabel: durationLabel.trim() } : {}),
          }
        : candidate,
    );
    const label = effect.customLabel ?? getStatusEffectDefinition(effect.type).label;
    const history = this.state.recordAction({
      type: BATTLE_ACTION_TYPE.STATUS_CHANGE,
      targetId: combatantId,
      value: 0,
      description: this.i18n.translate('battleHistory.effectExtended', {
        name: combatant.name,
        label,
      }),
      undoState: { combatants: { [combatantId]: combatant } },
    });
    await this.realtimeData.update(this.state.roomPath, {
      [`combatants/${combatantId}/activeEffects`]: activeEffects,
      [`combatants/${combatantId}/lastUpdated`]: Date.now(),
      history,
      lastUpdated: Date.now(),
    });
    return true;
  }

}
