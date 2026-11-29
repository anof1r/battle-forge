import { getAbilityModifier } from './character-stat.util';
import {
  CharacterSavingThrow,
  CharacterStats,
  CharacterWeapon,
  ParsedCharacter,
} from '../models/character.model';
import {
  CharacterResource,
  CharacterResourceEffect,
  ResourceEffectDuration,
  ResourceRecovery,
} from '../models/character-resource.model';
import { SpellSlotPool } from '../models/spell-slot.model';
import {
  CharacterSkill,
  CharacterStatKey,
} from '../models/character-skill.model';
import { CHARACTER_STAT_KEYS } from '../constants/character-skill.constants';
import { formatWeaponDamageFormula } from './weapon-formula.util';
import { getAutomaticSpellSlots } from './spell-slot-progression.util';
import { getCharacterProficiencyBonus } from './weapon-attack.util';
import { normalizeGameEffects } from '../models/game-effect.model';
import { COMBAT_EFFECT_RULE_ID } from '../models/combat-effect-rule.model';

const RECOVERY_TYPES: readonly ResourceRecovery[] = ['short-rest', 'long-rest', 'manual'];
const EFFECT_DURATIONS: readonly ResourceEffectDuration[] = [
  'manual',
  'until-next-turn-end',
  'rounds',
];

function finiteInteger(value: unknown, fallback: number, minimum = 0): number {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? Math.max(minimum, Math.floor(number)) : fallback;
}

function finiteSignedInteger(value: unknown, fallback: number): number {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? Math.trunc(number) : fallback;
}

export function normalizeCharacterStats(value: unknown): CharacterStats {
  const candidate = value && typeof value === 'object'
    ? value as Partial<Record<CharacterStatKey, unknown>>
    : {};
  return Object.fromEntries(
    CHARACTER_STAT_KEYS.map((stat) => [stat, finiteInteger(candidate[stat], 10, 1)]),
  ) as unknown as CharacterStats;
}

export function normalizeSavingThrows(
  value: unknown,
  stats: CharacterStats,
  proficiencyBonus: number,
): CharacterSavingThrow[] {
  const source = Array.isArray(value) ? value : [];
  const byStat = new Map<CharacterStatKey, Partial<CharacterSavingThrow>>();
  for (const raw of source) {
    if (!raw || typeof raw !== 'object') continue;
    const candidate = raw as Partial<CharacterSavingThrow>;
    if (!CHARACTER_STAT_KEYS.includes(candidate.stat as CharacterStatKey)) continue;
    byStat.set(candidate.stat as CharacterStatKey, candidate);
  }

  return CHARACTER_STAT_KEYS.map((stat) => {
    const candidate = byStat.get(stat);
    const proficient = candidate?.proficient === true;
    const defaultModifier = getAbilityModifier(stats[stat])
      + (proficient ? proficiencyBonus : 0);
    return {
      stat,
      proficient,
      modifier: finiteSignedInteger(candidate?.modifier, defaultModifier),
    };
  });
}

export function normalizeSpellSlots(value: unknown): SpellSlotPool[] {
  if (!Array.isArray(value)) return [];
  const byLevel = new Map<number, SpellSlotPool>();
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const candidate = raw as Partial<SpellSlotPool>;
    const level = finiteInteger(candidate.level, 0);
    if (level < 1 || level > 9) continue;
    const max = finiteInteger(candidate.max, 0);
    byLevel.set(level, {
      level,
      max,
      current: Math.min(max, finiteInteger(candidate.current, max)),
      ...(candidate.recovery === 'short-rest' ? { recovery: 'short-rest' as const } : {}),
    });
  }
  return [...byLevel.values()].sort((a, b) => a.level - b.level);
}

export function normalizeCharacterResources(value: unknown): CharacterResource[] {
  if (!Array.isArray(value)) return [];
  const ids = new Set<string>();
  const result: CharacterResource[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const candidate = raw as Partial<CharacterResource>;
    const name = typeof candidate.name === 'string' ? candidate.name.trim() : '';
    if (!name) continue;
    const description = typeof candidate.description === 'string'
      ? candidate.description.trim()
      : '';
    const icon = typeof candidate.icon === 'string' ? candidate.icon.trim() : '';
    const idValue = typeof candidate.id === 'string' ? candidate.id.trim() : '';
    const id = idValue && !ids.has(idValue) ? idValue : `resource_legacy_${result.length}`;
    ids.add(id);
    const isUnlimited = candidate.isUnlimited === true;
    const max = isUnlimited ? 0 : finiteInteger(candidate.max, 0);
    const spendMode = candidate.spendMode === 'variable' ? 'variable' : 'fixed';
    const spendAmount = Math.max(1, finiteInteger(candidate.spendAmount, 1, 1));
    const shortRestRestore = finiteInteger(candidate.shortRestRestore, 0);
    const maintenance = candidate.maintenance && typeof candidate.maintenance === 'object'
      ? {
          enabled: candidate.maintenance.enabled === true,
          cost: finiteInteger(candidate.maintenance.cost, 0),
        }
      : undefined;
    const linkedSpellId = typeof candidate.linkedSpellId === 'string'
      ? candidate.linkedSpellId.trim()
      : '';
    const rawEffect = candidate.activeEffect;
    let activeEffect: CharacterResourceEffect | undefined;
    if (rawEffect && typeof rawEffect === 'object') {
      const duration = EFFECT_DURATIONS.includes(rawEffect.duration)
        ? rawEffect.duration
        : 'manual';
      const icon = typeof rawEffect.icon === 'string' ? rawEffect.icon.trim() : '';
      activeEffect = {
        duration,
        ...(icon ? { icon } : {}),
        ...(duration === 'rounds'
          ? { rounds: Math.max(1, finiteInteger(rawEffect.rounds, 1, 1)) }
          : {}),
      };
    }
    const recovery = isUnlimited
      ? ('manual' as const)
      : RECOVERY_TYPES.includes(candidate.recovery as ResourceRecovery)
      ? (candidate.recovery as ResourceRecovery)
      : 'manual';
    const effects = normalizeGameEffects(candidate.effects);
    const effectRuleId = candidate.effectRuleId === COMBAT_EFFECT_RULE_ID.BARBARIAN_RAGE_2024
      ? candidate.effectRuleId
      : undefined;
    result.push({
      id,
      name,
      ...(icon ? { icon } : {}),
      ...(description ? { description } : {}),
      ...(isUnlimited ? { isUnlimited: true } : {}),
      ...(!isUnlimited && spendMode === 'variable' ? { spendMode } : {}),
      ...(!isUnlimited && (spendMode === 'variable' || spendAmount !== 1)
        ? { spendAmount }
        : {}),
      ...(!isUnlimited && shortRestRestore > 0 ? { shortRestRestore } : {}),
      ...(linkedSpellId ? { linkedSpellId } : {}),
      ...(maintenance ? { maintenance } : {}),
      ...(activeEffect ? { activeEffect } : {}),
      ...(effectRuleId ? { effectRuleId } : {}),
      ...(effects.length > 0 ? { effects } : {}),
      max,
      current: isUnlimited ? 0 : Math.min(max, finiteInteger(candidate.current, max)),
      recovery,
    });
  }
  return result;
}

export function normalizeCharacterWeapons(value: unknown): CharacterWeapon[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((raw) => {
    if (!raw || typeof raw !== 'object') return [];
    const candidate = raw as Record<string, unknown>;
    const name = typeof candidate['name'] === 'string' ? candidate['name'].trim() : '';
    if (!name) return [];
    const damageType = typeof candidate['damageType'] === 'string'
      ? candidate['damageType'].trim()
      : '';
    return [{
      name,
      damage: formatWeaponDamageFormula(candidate['damage'], candidate['ability'] ?? 'str'),
      damageType: damageType || 'дробящий',
    }];
  });
}

export function normalizeCharacterSkills(value: unknown): CharacterSkill[] {
  if (!Array.isArray(value)) return [];
  const ids = new Set<string>();
  const result: CharacterSkill[] = [];

  for (const raw of value) {
    if (!raw || typeof raw !== 'object') continue;
    const candidate = raw as Partial<CharacterSkill>;
    const id = typeof candidate.id === 'string' ? candidate.id.trim() : '';
    const name = typeof candidate.name === 'string' ? candidate.name.trim() : '';
    const baseStat = candidate.baseStat as CharacterStatKey;
    const modifier = typeof candidate.modifier === 'number'
      ? candidate.modifier
      : Number.NaN;
    if (
      !id
      || ids.has(id)
      || !name
      || !CHARACTER_STAT_KEYS.includes(baseStat)
      || !Number.isFinite(modifier)
    ) {
      continue;
    }
    if (
      candidate.proficiency !== 'none'
      && candidate.proficiency !== 'proficient'
      && candidate.proficiency !== 'expertise'
    ) {
      continue;
    }

    ids.add(id);
    result.push({
      id,
      name,
      baseStat,
      proficiency: candidate.proficiency,
      modifier: Math.trunc(modifier),
    });
  }

  return result;
}

export function normalizeCharacter(character: ParsedCharacter): ParsedCharacter {
  const level = Math.max(1, finiteInteger(character.level, 1, 1));
  const stats = normalizeCharacterStats(character.stats);
  const proficiencyBonus = Math.max(
    0,
    finiteInteger(character.proficiencyBonus, getCharacterProficiencyBonus(level)),
  );
  const maxHp = Math.max(1, finiteInteger(character.maxHp, 10, 1));
  const spellSlots = character.spellSlots === undefined
    ? getAutomaticSpellSlots(character.class, level)
    : normalizeSpellSlots(character.spellSlots);
  return {
    ...character,
    level,
    stats,
    proficiencyBonus,
    savingThrows: normalizeSavingThrows(character.savingThrows, stats, proficiencyBonus),
    maxHp,
    currentHp: Math.min(maxHp, finiteInteger(character.currentHp, maxHp)),
    temporaryHp: finiteInteger(character.temporaryHp, 0),
    ac: finiteInteger(character.ac, 10),
    speed: finiteInteger(character.speed, 30),
    weapons: normalizeCharacterWeapons(character.weapons),
    abilities: Array.isArray(character.abilities) ? character.abilities : [],
    resistances: Array.isArray(character.resistances) ? character.resistances : [],
    inventory: Array.isArray(character.inventory) ? character.inventory : [],
    spells: Array.isArray(character.spells) ? character.spells : [],
    spellSlots,
    resources: normalizeCharacterResources(character.resources),
    skills: normalizeCharacterSkills(character.skills),
  };
}
