import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';
import { COMBATANT_STATUS, COMBATANT_TYPE } from '../../../core/constants/combatant.constants';
import { BattleService } from '../../../core/services/battle/battle.service';
import { LoggerService } from '../../../core/services/logger/logger.service';
import { DmBuffsComponent } from './dm-buffs.component';

describe('DmBuffsComponent', () => {
  const player = { id: 'player-1', type: COMBATANT_TYPE.PLAYER, name: 'Aria', initiative: 10,
    ac: 14, maxHp: 20, currentHp: 20, status: COMBATANT_STATUS.ALIVE };
  const battle = {
    sortedCombatants: signal([player]),
    combatants: signal({ [player.id]: player }),
    addStatusEffect: vi.fn().mockResolvedValue(true),
  };

  it('applies a labeled stat modifier with a turn duration', async () => {
    TestBed.configureTestingModule({ imports: [DmBuffsComponent], providers: [
      { provide: BattleService, useValue: battle },
      { provide: LoggerService, useValue: { error: vi.fn() } },
    ] });
    const component = TestBed.createComponent(DmBuffsComponent).componentInstance;
    component.selectedTargetId.set(player.id);
    component.label.set('Potion of Agility');
    component.selectedStat.set('dex');
    component.value.set(2);
    component.duration.set(3);

    await component.applyBuff();

    expect(battle.addStatusEffect).toHaveBeenCalledWith(player.id, 'buff', {
      customLabel: 'Potion of Agility', source: 'Potion of Agility',
      statModifiers: [{ stat: 'dex', value: 2 }], durationTriggers: 3,
      trigger: 'turn-end', durationLabel: expect.any(String),
    });
  });

  it('applies the stat selected in the form instead of the default stat', async () => {
    TestBed.configureTestingModule({ imports: [DmBuffsComponent], providers: [
      { provide: BattleService, useValue: battle },
      { provide: LoggerService, useValue: { error: vi.fn() } },
    ] });
    const fixture = TestBed.createComponent(DmBuffsComponent);
    const component = fixture.componentInstance;
    component.selectedTargetId.set(player.id);
    component.label.set('Potion of Strength');
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    const statSelect = fixture.nativeElement.querySelectorAll('select')[1] as HTMLSelectElement;
    expect(statSelect.value).toBe('dex');
    statSelect.value = 'str';
    statSelect.dispatchEvent(new Event('change'));

    await component.applyBuff();

    expect(battle.addStatusEffect).toHaveBeenLastCalledWith(player.id, 'buff', expect.objectContaining({
      statModifiers: [{ stat: 'str', value: 2 }],
    }));
  });
});
