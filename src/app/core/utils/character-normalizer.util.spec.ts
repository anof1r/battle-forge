import { describe, expect, it } from 'vitest';
import { normalizeCharacterResources } from './character-normalizer.util';

describe('normalizeCharacterResources', () => {
  it('preserves supported combat effect rule profiles and drops unknown profiles', () => {
    const resources = normalizeCharacterResources([
      {
        id: 'rage',
        name: 'Rage',
        current: 2,
        max: 2,
        recovery: 'long-rest',
        activeEffect: { duration: 'until-next-turn-end' },
        effectRuleId: 'barbarian-rage-2024',
      },
      {
        id: 'unknown',
        name: 'Unknown',
        current: 1,
        max: 1,
        recovery: 'long-rest',
        activeEffect: { duration: 'manual' },
        effectRuleId: 'invented-rule',
      },
    ]);

    expect(resources[0]?.effectRuleId).toBe('barbarian-rage-2024');
    expect(resources[1]).not.toHaveProperty('effectRuleId');
  });
});
