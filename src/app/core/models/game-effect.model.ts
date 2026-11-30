import { STATUS_EFFECT_TYPE, StatusEffectType } from '../constants/status-effect.constants';
import { CharacterStatKey } from './character-skill.model';

export type GameEffectTarget = 'self' | 'selected';
export type GameEffectStat = 'armorClass' | 'speed' | CharacterStatKey;
export interface GameEffectModifier {
  stat: GameEffectStat;
  value: number;
}

export type GameEffectDefinition =
  | { kind: 'healing'; target: GameEffectTarget }
  | { kind: 'damage'; target: GameEffectTarget; damageType?: string }
  | { kind: 'status'; target: GameEffectTarget; status: StatusEffectType; durationRounds?: number }
  | { kind: 'modifier'; target: GameEffectTarget; stat: GameEffectStat; value: number };

export function normalizeGameEffects(value: unknown): GameEffectDefinition[] {
  if (!Array.isArray(value)) return [];
  return value.filter((effect): effect is GameEffectDefinition => {
    if (!effect || typeof effect !== 'object') return false;
    const candidate = effect as Record<string, unknown>;
    if (candidate['target'] !== 'self' && candidate['target'] !== 'selected') return false;
    if (candidate['kind'] === 'healing') return true;
    if (candidate['kind'] === 'damage') {
      return candidate['damageType'] === undefined || typeof candidate['damageType'] === 'string';
    }
    if (candidate['kind'] === 'modifier') {
      return (['armorClass', 'speed', 'str', 'dex', 'con', 'int', 'wis', 'cha'].includes(candidate['stat'] as string)) &&
        typeof candidate['value'] === 'number' && Number.isSafeInteger(candidate['value']) &&
        candidate['value'] !== 0;
    }
    if (candidate['kind'] !== 'status') return false;
    const validStatus = Object.values(STATUS_EFFECT_TYPE).includes(
      candidate['status'] as StatusEffectType,
    );
    const duration = candidate['durationRounds'];
    return validStatus && (
      duration === undefined ||
      (typeof duration === 'number' && Number.isSafeInteger(duration) && duration > 0)
    );
  });
}
