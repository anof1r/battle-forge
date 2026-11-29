import { TranslocoService } from '@jsverse/transloco';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { ActiveStatusEffect } from '../../../core/models/combatant.model';
import { DamageResistanceListComponent } from './damage-resistance-list.component';

describe('DamageResistanceListComponent', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [DamageResistanceListComponent] });
  });

  it('shows Rage resistances separately and names their source', () => {
    TestBed.inject(TranslocoService).setActiveLang('en');
    const fixture = TestBed.createComponent(DamageResistanceListComponent);
    const effects: ActiveStatusEffect[] = [{
      id: 'rage',
      type: 'resource-active',
      appliedAt: 1,
      customLabel: 'Rage',
      effectRuleId: 'barbarian-rage-2024',
    }];
    fixture.componentRef.setInput('effects', effects);
    fixture.detectChanges();

    expect(fixture.nativeElement).toHaveTextContent('Resistances');
    expect(fixture.nativeElement).toHaveTextContent('Rage');
    expect(fixture.nativeElement).toHaveTextContent('Bludgeoning, Piercing, Slashing');
  });

  it('renders nothing when there are no effect-based resistances', () => {
    const fixture = TestBed.createComponent(DamageResistanceListComponent);
    fixture.componentRef.setInput('effects', [{
      id: 'poison',
      type: 'poisoned',
      appliedAt: 1,
    }]);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.damage-resistance-list')).toBeNull();
  });

  it('shows resistance values assigned directly to the combatant', () => {
    TestBed.inject(TranslocoService).setActiveLang('en');
    const fixture = TestBed.createComponent(DamageResistanceListComponent);
    fixture.componentRef.setInput('resistances', ['fire']);
    fixture.detectChanges();

    expect(fixture.nativeElement).toHaveTextContent('Other');
    expect(fixture.nativeElement).toHaveTextContent('Fire');
  });
});
