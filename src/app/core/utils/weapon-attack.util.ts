import { getAbilityModifier } from './character-stat.util';
import { CharacterStats, CharacterWeapon } from '../models/character.model';

export type WeaponAttackAbility = keyof CharacterStats;

const WEAPON_STAT_PATTERNS: ReadonlyArray<{
  key: WeaponAttackAbility;
  pattern: RegExp;
}> = [
  { key: 'str', pattern: /(?:СИЛ|STR)/iu },
  { key: 'dex', pattern: /(?:ЛОВ|DEX)/iu },
  { key: 'con', pattern: /(?:ТЕЛ|CON)/iu },
  { key: 'int', pattern: /(?:ИНТ|INT)/iu },
  { key: 'wis', pattern: /(?:МДР|WIS)/iu },
  { key: 'cha', pattern: /(?:ХАР|CHA)/iu },
];

/** Returns the standard D&D proficiency bonus for a character level. */
export function getCharacterProficiencyBonus(level: number): number {
  const safeLevel = Number.isFinite(level) ? Math.min(20, Math.max(1, Math.trunc(level))) : 1;
  return 2 + Math.floor((safeLevel - 1) / 4);
}

/** Derives the attack ability from the stored damage formula. */
export function getWeaponAttackBonus(
  weapon: CharacterWeapon,
  stats: CharacterStats,
  level: number,
  proficiencyBonus = getCharacterProficiencyBonus(level),
): number | null {
  const ability = getWeaponAttackAbility(weapon);
  if (!ability) return null;

  const abilityModifier = getAbilityModifier(stats[ability]);
  return abilityModifier + proficiencyBonus;
}

export function getWeaponAttackAbility(weapon: CharacterWeapon): WeaponAttackAbility | null {
  const formula = typeof weapon.damage === 'string' ? weapon.damage : '';
  return WEAPON_STAT_PATTERNS.find(({ pattern }) => pattern.test(formula))?.key ?? null;
}

export function formatSignedModifier(value: number): string {
  return value >= 0 ? `+${value}` : `${value}`;
}
