import { TranslocoService } from '@jsverse/transloco';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { CombatEffectRulesService } from './combat-effect-rules.service';

describe('CombatEffectRulesService', () => {
  let service: CombatEffectRulesService;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [CombatEffectRulesService] });
    service = TestBed.inject(CombatEffectRulesService);
  });

  it('recognizes Rage resource names from the localization catalogs', () => {
    const i18n = TestBed.inject(TranslocoService);
    const russianName = i18n.translate('resourceManager.presetData.rage.name', {}, 'ru');
    const englishName = i18n.translate('resourceManager.presetData.rage.name', {}, 'en');

    expect(service.inferEffectRuleId(russianName)).toBe('barbarian-rage-2024');
    expect(service.inferEffectRuleId(englishName)).toBe('barbarian-rage-2024');
  });

  it('returns the damage resistances granted by 2024 Rage', () => {
    expect(service.damageResistances('barbarian-rage-2024')).toEqual([
      'bludgeoning',
      'piercing',
      'slashing',
    ]);
  });

  it('calculates Rage damage by level only for Strength attacks', () => {
    expect(service.damageBonus('barbarian-rage-2024', 4, 'str')).toBe(2);
    expect(service.damageBonus('barbarian-rage-2024', 9, 'str')).toBe(3);
    expect(service.damageBonus('barbarian-rage-2024', 16, 'str')).toBe(4);
    expect(service.damageBonus('barbarian-rage-2024', 4, 'dex')).toBe(0);
    expect(service.damageBonus(undefined, 4, 'str')).toBe(0);
  });
});
