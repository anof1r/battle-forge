import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActiveStatusEffect } from '../../../core/models/combatant.model';
import { PlayerStatusVisualsComponent } from './player-status-visuals.component';

describe('PlayerStatusVisualsComponent', () => {
  let fixture: ComponentFixture<PlayerStatusVisualsComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PlayerStatusVisualsComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(PlayerStatusVisualsComponent);
  });

  it.each([
    ['burning', 'burning'],
    ['bleeding', 'bleeding'],
    ['poisoned', 'poisoned'],
    ['frozen', 'frozen'],
    ['frightened', 'frightened'],
    ['charmed', 'charmed'],
    ['petrified', 'petrified'],
  ])('renders the %s visual for an active effect', (type, visual) => {
    const effect = { id: 'effect-1', type, appliedAt: 1 } as ActiveStatusEffect;

    fixture.componentRef.setInput('effects', [effect]);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector(`.status-visuals__effect--${visual}`)).not.toBeNull();
  });

  it('renders all matching visuals together and removes them when effects clear', () => {
    const effects = [
      { id: 'fire', type: 'burning', appliedAt: 1 },
      { id: 'poison', type: 'poisoned', appliedAt: 2 },
    ] as ActiveStatusEffect[];

    fixture.componentRef.setInput('effects', effects);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('.status-visuals__effect').length).toBe(2);

    fixture.componentRef.setInput('effects', []);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.status-visuals__effect')).toBeNull();
  });

  it('does not render visuals for unrelated effects', () => {
    const effects = [
      { id: 'buff', type: 'buff', appliedAt: 1 },
      { id: 'rage', type: 'resource-active', appliedAt: 2 },
    ] as ActiveStatusEffect[];

    fixture.componentRef.setInput('effects', effects);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.status-visuals__effect')).toBeNull();
  });
});
