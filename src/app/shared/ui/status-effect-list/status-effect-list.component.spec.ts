import { TranslocoService } from '@jsverse/transloco';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { ActiveStatusEffect } from '../../../core/models/combatant.model';
import { StatusEffectListComponent } from './status-effect-list.component';

describe('StatusEffectListComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [StatusEffectListComponent] });
  });

  it('renders effect labels, icons, and visual modifiers', () => {
    const fixture = TestBed.createComponent(StatusEffectListComponent);
    const effects: ActiveStatusEffect[] = [
      { id: 'poison-1', type: 'poisoned', appliedAt: 1 },
      { id: 'blessing-1', type: 'blessed', appliedAt: 2 },
    ];
    fixture.componentRef.setInput('effects', effects);
    fixture.componentRef.setInput('label', 'Текущие эффекты');
    fixture.detectChanges();

    const chips = Array.from<HTMLElement>(
      fixture.nativeElement.querySelectorAll('.effect-chip'),
    );

    expect(fixture.nativeElement).toHaveTextContent('Текущие эффекты');
    expect(fixture.nativeElement).toHaveTextContent('Отравление');
    expect(fixture.nativeElement).toHaveTextContent('Благословение');
    expect(chips[0]).toHaveClass('effect-chip--poisoned');
    expect(chips[1]).toHaveClass('effect-chip--blessed');
  });

  it('shows the selected ability score for a stat modifier', () => {
    const fixture = TestBed.createComponent(StatusEffectListComponent);
    fixture.componentRef.setInput('effects', [{
      id: 'strength-buff',
      type: 'buff',
      appliedAt: 1,
      customLabel: 'Potion of Strength',
      statModifiers: [{ stat: 'str', value: 2 }],
    }]);

    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.effect-chip__meta')).toHaveTextContent('+2 Сила');
  });

  it('updates labels when the language changes without a new battle snapshot', () => {
    const fixture = TestBed.createComponent(StatusEffectListComponent);
    fixture.componentRef.setInput('effects', [{ id: 'poison', type: 'poisoned', appliedAt: 1 }]);
    fixture.detectChanges();
    expect(fixture.nativeElement).toHaveTextContent('Отравление');
    TestBed.inject(TranslocoService).setActiveLang('en');
    fixture.detectChanges();
    expect(fixture.nativeElement).toHaveTextContent('Poisoned');
    expect(fixture.nativeElement.querySelector('.effect-chip')).toHaveAttribute('aria-label', 'Poisoned');
  });

  it('keeps the effect chip focused on the active effect label', () => {
    const fixture = TestBed.createComponent(StatusEffectListComponent);
    fixture.componentRef.setInput('effects', [{
      id: 'rage',
      type: 'resource-active',
      appliedAt: 1,
      customLabel: 'Rage',
      effectRuleId: 'barbarian-rage-2024',
    }]);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.effect-chip')).toHaveTextContent('Rage');
    expect(fixture.nativeElement.querySelector('.effect-chip'))
      .not.toHaveTextContent('Bludgeoning');
  });

  it('does not show legacy armor class modifiers for a Rage rules profile', () => {
    const fixture = TestBed.createComponent(StatusEffectListComponent);
    fixture.componentRef.setInput('effects', [{
      id: 'rage',
      type: 'resource-active',
      appliedAt: 1,
      customLabel: 'Rage',
      effectRuleId: 'barbarian-rage-2024',
      statModifiers: [{ stat: 'armorClass', value: 2 }],
    }]);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('.effect-chip__meta')).toHaveLength(0);
  });

  it('renders an empty list without placeholder content', () => {
    const fixture = TestBed.createComponent(StatusEffectListComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('.effect-chip')).toHaveLength(0);
    expect(fixture.nativeElement.querySelector('.status-effects__label')).toBeNull();
  });
});
