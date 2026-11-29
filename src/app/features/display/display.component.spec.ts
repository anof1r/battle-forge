import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it } from 'vitest';
import { BATTLE_STATUS, BattleStatus } from '../../core/constants/battle-status.constants';
import { COMBATANT_STATUS, COMBATANT_TYPE } from '../../core/constants/combatant.constants';
import { Combatant } from '../../core/models/combatant.model';
import { BattleService } from '../../core/services/battle/battle.service';
import { StorySlide } from '../../core/models/story-presentation.model';
import { StoryPresentationService } from '../../core/services/story-presentation/story-presentation.service';
import { TranslocoService } from '@jsverse/transloco';
import { DisplayComponent } from './display.component';
import { DisplaySettingsService } from '../../core/services/display-settings/display-settings.service';

describe('DisplayComponent', () => {
  const enemy: Combatant = {
    id: 'goblin-1',
    type: COMBATANT_TYPE.ENEMY,
    subtype: 'goblin',
    name: 'Goblin',
    initiative: 15,
    ac: 13,
    maxHp: 12,
    currentHp: 8,
    status: COMBATANT_STATUS.ALIVE,
    actions: [],
    abilities: [{ name: 'Nimble Escape', description: 'Can Hide as a bonus action.' }],
  };

  let status: ReturnType<typeof signal<BattleStatus>>;
  let enemies: ReturnType<typeof signal<Combatant[]>>;
  let current: ReturnType<typeof signal<Combatant | null>>;
  let round: ReturnType<typeof signal<number>>;
  let combatants: ReturnType<typeof signal<Combatant[]>>;
  let presentationMode: ReturnType<typeof signal<'battle' | 'story'>>;
  let activeStorySlide: ReturnType<typeof signal<StorySlide | null>>;
  let showEnemyArmorClass: ReturnType<typeof signal<boolean>>;
  let showEnemyHealth: ReturnType<typeof signal<boolean>>;

  beforeEach(() => {
    status = signal<BattleStatus>(BATTLE_STATUS.PREPARATION);
    enemies = signal<Combatant[]>([]);
    current = signal<Combatant | null>(null);
    round = signal(1);
    combatants = signal<Combatant[]>([]);
    presentationMode = signal<'battle' | 'story'>('battle');
    activeStorySlide = signal<StorySlide | null>(null);
    showEnemyArmorClass = signal(true);
    showEnemyHealth = signal(true);

    TestBed.configureTestingModule({
      imports: [DisplayComponent],
      providers: [
        {
          provide: BattleService,
          useValue: {
            battleStatus: status,
            aliveEnemies: enemies,
            sortedCombatants: combatants,
            currentCombatant: current,
            currentRound: round,
          },
        },
        {
          provide: StoryPresentationService,
          useValue: {
            mode: presentationMode,
            activeSlide: activeStorySlide,
          },
        },
        {
          provide: DisplaySettingsService,
          useValue: { showEnemyArmorClass, showEnemyHealth },
        },
      ],
    });
    TestBed.inject(TranslocoService).setActiveLang('en');
  });

  it('renders the correct waiting message for each non-battle state', () => {
    const fixture = TestBed.createComponent(DisplayComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.bf-build-signature')).toHaveTextContent(
      'ver 0.0.1 alpha by anof1r',
    );
    expect(fixture.nativeElement).toHaveTextContent('Awaiting the Dungeon Master');

    status.set(BATTLE_STATUS.INITIATIVE);
    fixture.detectChanges();
    expect(fixture.nativeElement).toHaveTextContent('Rolling initiative');

    status.set(BATTLE_STATUS.ENDED);
    fixture.detectChanges();
    expect(fixture.nativeElement).toHaveTextContent('The battle has ended');
  });

  it('renders live round, enemy count, HP and current-turn state during battle', () => {
    status.set(BATTLE_STATUS.BATTLE);
    enemies.set([enemy]);
    current.set(enemy);
    round.set(3);

    const fixture = TestBed.createComponent(DisplayComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.stage__intro')).toBeNull();
    expect(fixture.nativeElement.querySelector('.arena')).not.toBeNull();
    expect(fixture.nativeElement).toHaveTextContent('Round');
    expect(fixture.nativeElement).toHaveTextContent('3');
    expect(fixture.nativeElement).toHaveTextContent('Goblin');
    expect(fixture.nativeElement.querySelector('.seal--hp .seal__value')).toHaveTextContent('8');
    expect(fixture.nativeElement.querySelector('.seal--hp .seal__label')).toHaveTextContent(
      '/ 12 HP',
    );
    expect(fixture.nativeElement.querySelector('.bestiary-card')).toHaveClass(
      'bestiary-card--active',
    );
    expect(fixture.nativeElement.querySelector('.bestiary-card__abilities')).toHaveTextContent(
      'Nimble Escape',
    );
    expect(
      fixture.nativeElement.querySelector('.bestiary-card__abilities-wrapper'),
    ).toHaveTextContent('Abilities');
  });

  it('renders immersive enemy effects and a compact player effect roster', () => {
    const burningEnemy: Combatant = {
      ...enemy,
      activeEffects: [{ id: 'fire', type: 'burning', appliedAt: 1 }],
    };
    const frightenedPlayer: Combatant = {
      ...enemy,
      id: 'player_Aria',
      name: 'Aria',
      type: COMBATANT_TYPE.PLAYER,
      playerName: 'Aria',
      currentHp: 0,
      status: COMBATANT_STATUS.DOWNED,
      deathSaves: { successes: 1, failures: 1 },
      activeEffects: [{ id: 'fear', type: 'frightened', appliedAt: 1 }],
    };
    status.set(BATTLE_STATUS.BATTLE);
    enemies.set([burningEnemy]);
    combatants.set([frightenedPlayer, burningEnemy]);

    const fixture = TestBed.createComponent(DisplayComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.bestiary-card')).toHaveClass(
      'bestiary-card--burning',
    );
    expect(fixture.nativeElement.querySelector('.bestiary-card__active-effects')).toHaveTextContent(
      'Burning',
    );
    expect(fixture.nativeElement.querySelector('.arena__party-effects')).toHaveTextContent('Aria');
    expect(fixture.nativeElement.querySelector('.arena__party-effects')).toHaveTextContent(
      'Frightened',
    );
    expect(fixture.nativeElement.querySelector('.arena__party-effects')).toHaveTextContent(
      'Unconscious',
    );
  });

  describe('story presentation', () => {
    beforeEach(() => {
      status.set(BATTLE_STATUS.BATTLE);
      enemies.set([enemy]);
      presentationMode.set('story');
      activeStorySlide.set({
        id: 'tavern',
        order: 0,
        name: 'tavern.webp',
        sectionId: 'tavern',
        media: { key: 'slides/tavern.webp', version: 1 },
        createdAt: 1,
        lastUpdated: 1,
        url: '/media/slides/tavern.webp?v=1',
      });
    });

    it('shows the server image fullscreen with a blurred backdrop', () => {
      // Arrange
      const fixture = TestBed.createComponent(DisplayComponent);

      // Act
      fixture.detectChanges();

      // Assert
      const host = fixture.nativeElement as HTMLElement;
      const image = host.querySelector<HTMLImageElement>('.story-display__image');
      const backdrop = host.querySelector<HTMLImageElement>('.story-display__backdrop img');
      expect(image?.getAttribute('src')).toBe('/media/slides/tavern.webp?v=1');
      expect(image?.getAttribute('alt')).toBe('tavern.webp');
      expect(backdrop?.getAttribute('src')).toBe('/media/slides/tavern.webp?v=1');
      expect(backdrop?.getAttribute('alt')).toBe('');
      expect(host.querySelector('.arena')).toBeNull();
    });

    it('returns to the battle arena when the mode switches back', () => {
      // Arrange
      const fixture = TestBed.createComponent(DisplayComponent);
      fixture.detectChanges();

      // Act
      presentationMode.set('battle');
      fixture.detectChanges();

      // Assert
      const host = fixture.nativeElement as HTMLElement;
      expect(host.querySelector('.story-display')).toBeNull();
      expect(host.querySelector('.arena')).not.toBeNull();
    });
  });

  it('shows the full initiative queue and puts the current participant in the header', () => {
    status.set(BATTLE_STATUS.BATTLE);
    const player: Combatant = {
      ...enemy,
      id: 'player_Aria',
      type: COMBATANT_TYPE.PLAYER,
      name: 'Aria',
    };
    combatants.set([player, enemy]);
    enemies.set([enemy]);
    current.set(player);
    const fixture = TestBed.createComponent(DisplayComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.arena__title')).toHaveTextContent('Aria');
    expect(fixture.nativeElement.querySelectorAll('.arena__initiative-entry')).toHaveLength(2);
    expect(
      fixture.nativeElement.querySelector('.arena__initiative-entry--current'),
    ).toHaveTextContent('Aria');
  });

  it('shows a waiting state when story mode has no active image', () => {
    presentationMode.set('story');
    const fixture = TestBed.createComponent(DisplayComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.story-display__empty')).toBeVisible();
    expect(fixture.nativeElement.querySelector('.arena')).toBeNull();
  });
  it('hides every enemy AC and HP value while keeping player HP in initiative', () => {
    const player: Combatant = {
      ...enemy,
      id: 'player_Aria',
      type: COMBATANT_TYPE.PLAYER,
      name: 'Aria',
    };
    status.set(BATTLE_STATUS.BATTLE);
    enemies.set([{ ...enemy, temporaryHp: 3 }]);
    combatants.set([player, enemy]);
    showEnemyArmorClass.set(false);
    showEnemyHealth.set(false);

    const fixture = TestBed.createComponent(DisplayComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.seal--ac')).toBeNull();
    expect(fixture.nativeElement.querySelector('.seal--hp')).toBeNull();
    expect(fixture.nativeElement.querySelector('.bestiary-card__hp-bar')).toBeNull();
    expect(fixture.nativeElement.querySelectorAll('.bestiary-card__stat-box')).toHaveLength(1);
    const initiativeEntries = fixture.nativeElement.querySelectorAll('.arena__initiative-entry');
    expect(initiativeEntries[0].querySelector('small')).toHaveTextContent('8/12 HP');
    expect(initiativeEntries[1].querySelector('small')).toBeNull();
  });
});
