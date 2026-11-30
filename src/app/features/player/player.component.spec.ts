import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Observable, of } from 'rxjs';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { TranslocoService } from '@jsverse/transloco';
import { COMBATANT_STATUS, COMBATANT_TYPE } from '../../core/constants/combatant.constants';
import { ParsedCharacter } from '../../core/models/character.model';
import { LANGUAGE_STORAGE_KEY } from '../../core/i18n/i18n.constants';
import { ActiveStatusEffect, Combatant, SpellData } from '../../core/models/combatant.model';
import { InventoryItem } from '../../core/models/inventory-item.model';
import { BattleService } from '../../core/services/battle/battle.service';
import { CharacterService } from '../../core/services/character/character.service';
import { CharacterParserService } from '../../core/services/characterParser/characterParser.service';
import { InventoryService } from '../../core/services/inventory/inventory.service';
import { LoggerService } from '../../core/services/logger/logger.service';
import { DisplaySettingsService } from '../../core/services/display-settings/display-settings.service';
import { PlayerComponent } from './player.component';

describe('PlayerComponent', () => {
  // jsdom does not implement native dialog methods; Chrome checks cover their browser behavior.
  const dialogPrototype = HTMLDialogElement.prototype;
  const originalShowModal = Object.getOwnPropertyDescriptor(dialogPrototype, 'showModal');
  const originalClose = Object.getOwnPropertyDescriptor(dialogPrototype, 'close');
  beforeAll(() => {
    Object.defineProperties(dialogPrototype, {
      showModal: {
        configurable: true,
        value: function (this: HTMLDialogElement) {
          this.setAttribute('open', '');
        },
      },
      close: {
        configurable: true,
        value: function (this: HTMLDialogElement) {
          this.removeAttribute('open');
        },
      },
    });
  });
  afterAll(() => {
    if (originalShowModal) Object.defineProperty(dialogPrototype, 'showModal', originalShowModal);
    else delete (dialogPrototype as Partial<HTMLDialogElement>).showModal;
    if (originalClose) Object.defineProperty(dialogPrototype, 'close', originalClose);
    else delete (dialogPrototype as Partial<HTMLDialogElement>).close;
  });
  let fixture: ComponentFixture<PlayerComponent>;
  let component: PlayerComponent;
  let characterService: {
    characterExists: ReturnType<typeof vi.fn>;
    loadCharacter: ReturnType<typeof vi.fn>;
    getAllPlayers: ReturnType<typeof vi.fn>;
    saveCharacter: ReturnType<typeof vi.fn>;
    subscribeToCharacter: ReturnType<typeof vi.fn>;
    usePlayerSpell: ReturnType<typeof vi.fn>;
    useResource: ReturnType<typeof vi.fn>;
    updatePlayerHealth: ReturnType<typeof vi.fn>;
  };
  let inventoryService: { consumeItem: ReturnType<typeof vi.fn> };
  let parser: {
    parseCharacter: ReturnType<typeof vi.fn>;
    getModifier: ReturnType<typeof vi.fn>;
  };
  let logger: { error: ReturnType<typeof vi.fn> };
  let showEnemyArmorClass: ReturnType<typeof signal<boolean>>;
  let showEnemyHealth: ReturnType<typeof signal<boolean>>;
  let battle: {
    aliveEnemies: ReturnType<typeof signal<Combatant[]>>;
    sortedCombatants: ReturnType<typeof signal<Combatant[]>>;
    currentCombatant: ReturnType<typeof signal<Combatant | null>>;
    currentRound: ReturnType<typeof signal<number>>;
    addPlayerToBattle: ReturnType<typeof vi.fn>;
    takeDamage: ReturnType<typeof vi.fn>;
    addStatusEffect: ReturnType<typeof vi.fn>;
    removeStatusEffect: ReturnType<typeof vi.fn>;
    refreshStatusEffect: ReturnType<typeof vi.fn>;
    heal: ReturnType<typeof vi.fn>;
  };

  const potion: InventoryItem = {
    id: 'potion-1',
    name: 'Potion',
    description: 'Restores HP',
    quantity: 3,
    isStackable: true,
    isConsumable: true,
    rarity: 'common',
  };

  const spell = (overrides: Partial<SpellData> = {}): SpellData => ({
    id: 'spell-1',
    name: 'Shield',
    level: 1,
    isCantrip: false,
    isPrepared: true,
    maxUses: 3,
    usesRemaining: 2,
    ...overrides,
  });

  const character = (overrides: Partial<ParsedCharacter> = {}): ParsedCharacter => ({
    name: 'Aria',
    class: 'Wizard',
    level: 5,
    race: 'Elf',
    stats: { str: 8, dex: 14, con: 12, int: 18, wis: 11, cha: 10 },
    maxHp: 30,
    currentHp: 24,
    ac: 13,
    speed: 30,
    weapons: [{ name: 'Dagger', damage: '1d4 + ЛОВ', damageType: 'piercing' }],
    inventory: [potion],
    abilities: [{ name: 'Darkvision', description: 'See in darkness' }],
    ...overrides,
  });

  const enemy: Combatant = {
    id: 'goblin-1',
    type: COMBATANT_TYPE.ENEMY,
    subtype: 'goblin',
    name: 'Goblin',
    initiative: 14,
    ac: 13,
    maxHp: 12,
    currentHp: 12,
    status: COMBATANT_STATUS.ALIVE,
  };

  const ally: Combatant = {
    id: 'player_Aria',
    type: COMBATANT_TYPE.PLAYER,
    name: 'Aria',
    initiative: 18,
    ac: 13,
    maxHp: 30,
    currentHp: 24,
    status: COMBATANT_STATUS.ALIVE,
    playerName: 'Aria',
    emoji: '🧙',
  };

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem(LANGUAGE_STORAGE_KEY, 'ru');
    characterService = {
      characterExists: vi.fn(),
      loadCharacter: vi.fn().mockResolvedValue(null),
      getAllPlayers: vi.fn().mockResolvedValue([]),
      saveCharacter: vi.fn().mockResolvedValue(undefined),
      subscribeToCharacter: vi.fn().mockReturnValue(of(character())),
      usePlayerSpell: vi.fn().mockResolvedValue(true),
      useResource: vi.fn().mockResolvedValue(true),
      updatePlayerHealth: vi.fn().mockResolvedValue(undefined),
    };
    inventoryService = {
      consumeItem: vi.fn().mockResolvedValue(true),
    };
    parser = {
      parseCharacter: vi.fn(),
      getModifier: vi.fn((score: number) => Math.floor((score - 10) / 2)),
    };
    logger = { error: vi.fn() };
    showEnemyArmorClass = signal(true);
    showEnemyHealth = signal(true);
    battle = {
      aliveEnemies: signal<Combatant[]>([]),
      sortedCombatants: signal<Combatant[]>([]),
      currentCombatant: signal<Combatant | null>(null),
      currentRound: signal(1),
      addPlayerToBattle: vi.fn().mockResolvedValue(undefined),
      takeDamage: vi.fn().mockResolvedValue(undefined),
      addStatusEffect: vi.fn().mockResolvedValue(true),
      removeStatusEffect: vi.fn().mockResolvedValue(true),
      refreshStatusEffect: vi.fn().mockResolvedValue(true),
      heal: vi.fn().mockResolvedValue(undefined),
    };

    TestBed.configureTestingModule({
      imports: [PlayerComponent],
      providers: [
        { provide: BattleService, useValue: battle },
        { provide: CharacterService, useValue: characterService },
        { provide: InventoryService, useValue: inventoryService },
        { provide: CharacterParserService, useValue: parser },
        { provide: LoggerService, useValue: logger },
        {
          provide: DisplaySettingsService,
          useValue: { showEnemyArmorClass, showEnemyHealth },
        },
      ],
    });

    fixture = TestBed.createComponent(PlayerComponent);
    component = fixture.componentInstance;
  });

  it('shows the alpha version signature on the login screen', () => {
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.bf-build-signature')).toHaveTextContent(
      'ver 0.0.1 alpha by anof1r',
    );
  });

  it('shows the active resource bonus beside the modified character stat', () => {
    component.session.update((state) => ({ ...state, loggedIn: true }));
    component.character.set(character({ ac: 15 }));
    battle.sortedCombatants.set([{
      ...ally,
      activeEffects: [{
        id: 'rage',
        type: 'resource-active',
        appliedAt: 1,
        customLabel: 'Rage',
        statModifiers: [{ stat: 'armorClass', value: 2 }],
      }],
    }]);

    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-stat-modifier="armorClass"]'))
      .toHaveTextContent('+2 · Rage');
  });

  it('renders the status visuals from the logged-in combatant effects', () => {
    component.session.update((state) => ({ ...state, loggedIn: true }));
    component.character.set(character());
    battle.sortedCombatants.set([{
      ...ally,
      activeEffects: [{ id: 'burning', type: 'burning', appliedAt: 1 } as ActiveStatusEffect],
    }]);

    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.status-visuals__effect--burning')).not.toBeNull();
  });

  it('rejects an empty login without calling the character service', () => {
    component.session.update((state) => ({ ...state, name: '   ' }));

    component.login();

    expect(component.session().error).toBe('Введите имя персонажа');
    expect(component.session().loggedIn).toBe(false);
    expect(characterService.characterExists).not.toHaveBeenCalled();
  });

  it('offers JSON upload when a character does not exist', async () => {
    characterService.characterExists.mockResolvedValue(false);
    component.session.update((state) => ({ ...state, name: 'Missing' }));

    component.login();

    await vi.waitFor(() => expect(component.session().uploadPrompt).toBe(true));
    expect(component.session().error).toBe('Персонаж не найден. Загрузите JSON-файл.');
    expect(characterService.loadCharacter).not.toHaveBeenCalled();
  });

  it('logs in, receives realtime character updates, and unsubscribes on logout', async () => {
    const initial = character();
    const updated = character({ currentHp: 10 });
    const unsubscribe = vi.fn();
    characterService.characterExists.mockResolvedValue(true);
    characterService.loadCharacter.mockResolvedValue(initial);
    characterService.subscribeToCharacter.mockReturnValue(
      new Observable<ParsedCharacter | null>((subscriber) => {
        subscriber.next(updated);
        return unsubscribe;
      }),
    );
    component.session.update((state) => ({ ...state, name: '  Aria  ' }));

    component.login();

    await vi.waitFor(() => expect(component.session().loggedIn).toBe(true));
    expect(characterService.characterExists).toHaveBeenCalledWith('Aria');
    expect(characterService.loadCharacter).toHaveBeenCalledWith('Aria');
    expect(characterService.subscribeToCharacter).toHaveBeenCalledWith('Aria');
    expect(battle.addPlayerToBattle).toHaveBeenCalledWith(initial, 0);
    expect(component.character()).toEqual(updated);
    expect(localStorage.getItem('battle-forge:last-player-name')).toBe('Aria');

    component.attackState.update((state) => ({ ...state, enemyId: enemy.id }));
    component.attackState.update((state) => ({ ...state, damage: 5 }));
    component.logout();

    expect(unsubscribe).toHaveBeenCalledOnce();
    expect(component.character()).toBeNull();
    expect(component.session().loggedIn).toBe(false);
    expect(component.session().name).toBe('');
    expect(component.attackState().enemyId).toBeNull();
    expect(component.attackState().damage).toBe(0);

    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.player__login-btn--remembered')).toHaveTextContent(
      'Войти как Aria',
    );
  });

  it('restores the last player and offers a one-tap login', async () => {
    localStorage.setItem('battle-forge:last-player-name', 'Aria');
    characterService.characterExists.mockResolvedValue(true);
    characterService.loadCharacter.mockResolvedValue(character());
    const rememberedFixture = TestBed.createComponent(PlayerComponent);
    rememberedFixture.detectChanges();

    const quickLogin = rememberedFixture.nativeElement.querySelector(
      '.player__login-btn--remembered',
    ) as HTMLButtonElement;
    expect(quickLogin).toHaveTextContent('Войти как Aria');
    quickLogin.click();

    await vi.waitFor(() => expect(characterService.characterExists).toHaveBeenCalledWith('Aria'));
    await vi.waitFor(() =>
      expect(rememberedFixture.componentInstance.session().loggedIn).toBe(true),
    );
    rememberedFixture.destroy();
  });

  it('reports login failures through the logger and a user-safe message', async () => {
    const error = new Error('network unavailable');
    characterService.characterExists.mockRejectedValue(error);
    component.session.update((state) => ({ ...state, name: 'Aria' }));

    component.login();

    await vi.waitFor(() =>
      expect(component.session().error).toBe('Ошибка при входе. Попробуйте позже.'),
    );
    expect(logger.error).toHaveBeenCalledWith('PlayerComponent.login', error);
  });

  it('keeps login working when local storage is unavailable', async () => {
    const storageError = new DOMException('Storage blocked', 'SecurityError');
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw storageError;
    });
    characterService.characterExists.mockResolvedValue(true);
    characterService.loadCharacter.mockResolvedValue(character());
    component.session.update((state) => ({ ...state, name: 'Aria' }));

    component.login();

    await vi.waitFor(() => expect(component.session().loggedIn).toBe(true));
    expect(logger.error).toHaveBeenCalledWith(
      'PlayerComponent.rememberSuccessfulLogin',
      storageError,
    );
  });

  it('parses, saves, and subscribes to a selected LSS JSON file', async () => {
    const parsed = character();
    parser.parseCharacter.mockReturnValue(parsed);

    class FakeFileReader {
      onload: ((event: { target: { result: string } }) => void) | null = null;

      readAsText(): void {
        this.onload?.({ target: { result: JSON.stringify({ data: {} }) } });
      }
    }
    vi.stubGlobal('FileReader', FakeFileReader);

    const file = new File(['{}'], 'aria.json', { type: 'application/json' });
    component.onFileSelected({
      target: { files: [file] },
    } as unknown as Event);

    await vi.waitFor(() => expect(characterService.saveCharacter).toHaveBeenCalledWith(parsed));
    expect(parser.parseCharacter).toHaveBeenCalledWith({ data: {} });
    expect(component.character()).toEqual(parsed);
    expect(component.session().loggedIn).toBe(true);
    expect(component.session().name).toBe('Aria');
    expect(localStorage.getItem('battle-forge:last-player-name')).toBe('Aria');
    expect(characterService.subscribeToCharacter).toHaveBeenCalledWith('Aria');
    expect(battle.addPlayerToBattle).toHaveBeenCalledWith(parsed, 0);
  });

  it('recovers trailing commas in an uploaded LSS wrapper', async () => {
    const parsed = character({ name: 'Квольхраф' });
    parser.parseCharacter.mockReturnValue(parsed);

    class FakeFileReader {
      onload: ((event: { target: { result: string } }) => void) | null = null;

      readAsText(): void {
        this.onload?.({ target: { result: '{"data":{},}' } });
      }
    }
    vi.stubGlobal('FileReader', FakeFileReader);

    component.onFileSelected({
      target: { files: [new File([''], 'kvollhraf.json')] },
    } as unknown as Event);

    await vi.waitFor(() => expect(characterService.saveCharacter).toHaveBeenCalledWith(parsed));
    expect(parser.parseCharacter).toHaveBeenCalledWith({ data: {} });
    expect(component.sheet().error).toBeNull();
  });

  it('keeps the player session active and logs when joining the battle fails', async () => {
    const joinError = new Error('room write failed');
    const savedCharacter = character();
    characterService.characterExists.mockResolvedValue(true);
    characterService.loadCharacter.mockResolvedValue(savedCharacter);
    battle.addPlayerToBattle.mockRejectedValue(joinError);
    component.session.update((state) => ({ ...state, name: 'Aria' }));

    component.login();

    await vi.waitFor(() =>
      expect(logger.error).toHaveBeenCalledWith('PlayerComponent.joinBattle', joinError),
    );
    expect(component.session().loggedIn).toBe(true);
    expect(component.character()).not.toBeNull();
  });

  it('rejects malformed uploaded JSON and records the parsing error', () => {
    class FakeFileReader {
      onload: ((event: { target: { result: string } }) => void) | null = null;

      readAsText(): void {
        this.onload?.({ target: { result: '{broken' } });
      }
    }
    vi.stubGlobal('FileReader', FakeFileReader);

    component.onFileSelected({
      target: { files: [new File([''], 'broken.json')] },
    } as unknown as Event);

    expect(component.sheet().error).toBe(
      'Не удалось распарсить файл. Убедитесь, что это JSON с LSS.',
    );
    expect(logger.error).toHaveBeenCalledWith(
      'PlayerComponent.onFileSelected',
      expect.any(SyntaxError),
    );
    expect(characterService.saveCharacter).not.toHaveBeenCalled();
  });

  it('enables attacks only for a live selected enemy and clears damage after success', async () => {
    battle.aliveEnemies.set([enemy]);
    component.selectEnemy(enemy.id);
    component.attackState.update((state) => ({ ...state, damage: 6 }));

    expect(component.selectedEnemy()).toEqual(enemy);
    expect(component.canAttack()).toBe(true);

    component.attack();

    await vi.waitFor(() => expect(battle.takeDamage).toHaveBeenCalledWith(enemy.id, 6));
    await vi.waitFor(() => expect(component.attackState().damage).toBe(0));

    battle.aliveEnemies.set([]);
    expect(component.selectedEnemy()).toBeNull();
    expect(component.canAttack()).toBe(false);
  });

  it('marks the damage field as numeric and requests a numeric mobile keyboard', () => {
    component.character.set(character());
    component.session.update((state) => ({ ...state, loggedIn: true }));
    component.sheet.update((state) => ({ ...state, tab: 'arena' }));
    battle.aliveEnemies.set([enemy]);
    component.selectEnemy(enemy.id);
    fixture.detectChanges();

    const damageInput = fixture.nativeElement.querySelector('.player__attack-input') as HTMLInputElement;

    expect(damageInput.type).toBe('number');
    expect(damageInput.inputMode).toBe('numeric');
    expect(fixture.nativeElement.querySelector('label[for="player-attack-damage"]'))
      .toHaveTextContent('Урон (число)');
  });

  it('accepts manually counted damage and allows an additional attack without a turn lock', async () => {
    battle.aliveEnemies.set([enemy]);
    component.selectEnemy(enemy.id);
    component.attackState.update((state) => ({ ...state, damage: 9 }));

    component.attack();

    await vi.waitFor(() => expect(battle.takeDamage).toHaveBeenNthCalledWith(1, enemy.id, 9));
    await vi.waitFor(() => expect(component.attackState().mode).toBe('additional'));

    component.attackState.update((state) => ({ ...state, damage: 7 }));
    component.attack();

    await vi.waitFor(() => expect(battle.takeDamage).toHaveBeenNthCalledWith(2, enemy.id, 7));
    expect(component.attackState().enemyId).toBe(enemy.id);
  });

  it('adds the active Rage bonus to manually entered Strength attack damage', async () => {
    const rageName = TestBed.inject(TranslocoService)
      .translate<string>('resourceManager.presetData.rage.name', {}, 'ru');
    component.character.set(character({
      class: 'Barbarian',
      level: 4,
      weapons: [{ name: 'Greataxe', damage: '1d12 + STR', damageType: 'slashing' }],
      resources: [{
        id: 'rage',
        name: rageName,
        description: 'Legacy Rage resource',
        effectRuleId: 'barbarian-rage-2024',
        current: 3,
        max: 3,
        recovery: 'long-rest',
      }],
    }));
    component.session.update((state) => ({ ...state, loggedIn: true }));
    component.sheet.update((state) => ({ ...state, tab: 'arena' }));
    battle.sortedCombatants.set([{
      ...ally,
      activeEffects: [{
        id: 'rage-effect',
        type: 'resource-active',
        appliedAt: 1,
        resourceId: 'legacy-rage-id',
        customLabel: rageName,
        source: rageName,
        statModifiers: [{ stat: 'armorClass', value: 2 }],
      }],
    }]);
    battle.aliveEnemies.set([enemy]);
    component.selectEnemy(enemy.id);
    component.attackState.update((state) => ({ ...state, damage: 8 }));

    fixture.detectChanges();
    component.attack();

    expect(fixture.nativeElement.querySelector('[data-rage-bonus]')).toHaveTextContent(`${rageName} +2`);
    expect(fixture.nativeElement.querySelector('[data-attack-damage-bonus]')).toHaveTextContent('8 + 2 = 10');
    expect(component.effectiveArmorClass()).toBe(13);
    expect(component.combatantArmorClass(battle.sortedCombatants()[0]!)).toBe(13);
    await vi.waitFor(() => expect(battle.takeDamage).toHaveBeenCalledWith(enemy.id, 10));
  });

  it('shows Russian characteristic abbreviations and the additional-attack tab', () => {
    component.character.set(character());
    component.session.update((state) => ({ ...state, loggedIn: true }));
    battle.aliveEnemies.set([enemy]);
    component.sheet.update((state) => ({ ...state, tab: 'arena' }));
    component.selectEnemy(enemy.id);

    fixture.detectChanges();

    expect(fixture.nativeElement).toHaveTextContent('Доп. удар');
    expect(fixture.nativeElement).toHaveTextContent('Ограничения на количество атак нет');
  });

  it('groups proficient skills in a separate bonus block below the stats', () => {
    component.character.set(
      character({
        skills: [
          {
            id: 'perception',
            name: 'Внимательность',
            baseStat: 'wis',
            proficiency: 'proficient',
            modifier: 3,
          },
          {
            id: 'survival',
            name: 'Выживание',
            baseStat: 'wis',
            proficiency: 'expertise',
            modifier: 3,
          },
          {
            id: 'intimidation',
            name: 'Запугивание',
            baseStat: 'cha',
            proficiency: 'proficient',
            modifier: 2,
          },
        ],
      }),
    );
    component.session.update((state) => ({ ...state, loggedIn: true }));

    fixture.detectChanges();

    expect(fixture.nativeElement.querySelectorAll('.player__stat-box .player__skill')).toHaveLength(
      0,
    );

    const bonusBlock = fixture.nativeElement.querySelector('.player__skill-bonuses') as HTMLElement;
    expect(bonusBlock).toBeInTheDocument();
    expect(bonusBlock.querySelector('.player__panel-title')).toHaveTextContent('Бонусы');

    const groups = Array.from<HTMLElement>(bonusBlock.querySelectorAll('.player__skill-group'));
    expect(groups).toHaveLength(2);
    expect(groups[0].querySelector('.player__skill-stat')).toHaveTextContent('МДР:');
    expect(groups[0]).toHaveTextContent('Внимательность');
    expect(groups[0]).toHaveTextContent('Выживание');
    expect(groups[0].querySelectorAll('.player__skill-mod')[0]).toHaveTextContent('+3');
    expect(groups[0].querySelectorAll('.player__skill-mod')[1]).toHaveTextContent('+3');
    expect(groups[0].querySelectorAll('.player__skill')[1]).toHaveAttribute('title', 'Экспертиза');
    expect(groups[1].querySelector('.player__skill-stat')).toHaveTextContent('ХАР:');
    expect(groups[1]).toHaveTextContent('Запугивание');
    expect(groups[1].querySelector('.player__skill-mod')).toHaveTextContent('+2');
  });

  it('translates standard skill bonuses independently of imported character names', () => {
    TestBed.inject(TranslocoService).setActiveLang('en');
    component.character.set(
      character({
        skills: [
          {
            id: 'perception',
            name: 'Внимательность',
            baseStat: 'wis',
            proficiency: 'proficient',
            modifier: 3,
          },
          {
            id: 'intimidation',
            name: 'Запугивание',
            baseStat: 'cha',
            proficiency: 'proficient',
            modifier: 2,
          },
        ],
      }),
    );
    component.session.update((state) => ({ ...state, loggedIn: true }));

    fixture.detectChanges();

    const bonusBlock = fixture.nativeElement.querySelector('.player__skill-bonuses') as HTMLElement;
    expect(bonusBlock).toHaveTextContent('WIS:');
    expect(bonusBlock).toHaveTextContent('Perception');
    expect(bonusBlock).toHaveTextContent('Intimidation');
    expect(bonusBlock).not.toHaveTextContent('Внимательность');
    expect(bonusBlock).not.toHaveTextContent('Запугивание');
  });

  it('shows the shared language switcher in a right-aligned settings tab', () => {
    component.character.set(character());
    component.session.update((state) => ({ ...state, loggedIn: true }));
    component.switchTab('settings');

    fixture.detectChanges();

    const settingsTab = fixture.nativeElement.querySelector('.player__tab--settings');
    expect(settingsTab).toHaveTextContent('Настройки');
    expect(settingsTab).toHaveAttribute('aria-selected', 'true');
    expect(
      fixture.nativeElement.querySelector('.player__settings bf-language-switcher'),
    ).toBeInTheDocument();
  });

  it('offers JSON reimport for an existing character in settings', () => {
    component.switchTab('settings');
    component.character.set(character());
    component.session.update((state) => ({ ...state, loggedIn: true }));

    fixture.detectChanges();

    const input = fixture.nativeElement.querySelector(
      '.player__reimport-input',
    ) as HTMLInputElement;
    expect(input).toBeInTheDocument();
    expect(input).toHaveAttribute('accept', '.json');
    expect(input.closest('label')).toHaveTextContent('Обновить JSON');
  });

  it('shows the calculated attack bonus in the weapon list and arena attack form', () => {
    component.character.set(character());
    component.session.update((state) => ({ ...state, loggedIn: true }));

    fixture.detectChanges();

    const weaponBonus = fixture.nativeElement.querySelector('.player__weapon-attack');
    expect(weaponBonus).toHaveTextContent('+5');

    component.sheet.update((state) => ({ ...state, tab: 'arena' }));
    battle.aliveEnemies.set([enemy]);
    battle.sortedCombatants.set([enemy]);
    component.selectEnemy(enemy.id);
    fixture.detectChanges();

    const arenaBonus = fixture.nativeElement.querySelector('.player__attack-bonus');
    expect(arenaBonus).toHaveTextContent('+5');
    expect(arenaBonus).toHaveTextContent(/Бонус к попаданию/);
  });

  it('includes a temporary Strength modifier and Rage in mace attacks and damage', async () => {
    // Arrange
    component.character.set(character({
      class: 'Barbarian',
      stats: { str: 15, dex: 14, con: 12, int: 18, wis: 11, cha: 10 },
      weapons: [{ name: 'Mace', damage: '1d6 + STR', damageType: 'bludgeoning' }],
    }));
    component.session.update((state) => ({ ...state, loggedIn: true }));
    component.sheet.update((state) => ({ ...state, tab: 'arena' }));
    battle.sortedCombatants.set([{
      ...ally,
      activeEffects: [
        {
          id: 'strength-buff', type: 'buff', appliedAt: 1,
          customLabel: 'Potion of Strength', statModifiers: [{ stat: 'str', value: 2 }],
        },
        {
          id: 'rage-effect', type: 'resource-active', appliedAt: 1,
          customLabel: 'Rage', effectRuleId: 'barbarian-rage-2024',
        },
      ],
    }]);
    battle.aliveEnemies.set([enemy]);
    component.selectEnemy(enemy.id);
    component.attackState.update((state) => ({ ...state, damage: 7 }));
    fixture.detectChanges();

    // Act
    component.attack();

    // Assert
    expect(component.selectedWeaponAttackBonus()).toBe('+6');
    expect(component.submittedAttackDamage()).toBe(10);
    expect(fixture.nativeElement.querySelector('[data-stat-damage-bonus]'))
      .toHaveTextContent('+1');
    expect(fixture.nativeElement.querySelector('[data-rage-bonus]')).toHaveTextContent('Rage +2');
    expect(fixture.nativeElement.querySelector('[data-attack-damage-bonus]'))
      .toHaveTextContent('7 + 3 = 10');
    await vi.waitFor(() => expect(battle.takeDamage).toHaveBeenCalledWith(enemy.id, 10));
  });

  it('keeps current and maximum HP in one dedicated vitality value', () => {
    component.character.set(character({ currentHp: 120, maxHp: 120 }));
    component.session.update((state) => ({ ...state, loggedIn: true }));

    fixture.detectChanges();

    const hp = fixture.nativeElement.querySelector('.player__vitality-value--hp');
    expect(hp).toHaveTextContent('120 / 120');
  });

  it('renders the arena safely before the first current turn is assigned', () => {
    component.character.set(character());
    component.session.update((state) => ({ ...state, loggedIn: true }));
    component.sheet.update((state) => ({ ...state, tab: 'arena' }));
    battle.aliveEnemies.set([enemy]);
    battle.sortedCombatants.set([enemy]);
    battle.currentCombatant.set(null);

    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.player__arena-view')).not.toBeNull();
    expect(fixture.nativeElement).toHaveTextContent('Goblin');
    expect(fixture.nativeElement.querySelector('.player__combatant-card--current')).toBeNull();
  });

  it('renders every combatant in initiative order and makes only enemies selectable', () => {
    component.character.set(character());
    component.session.update((state) => ({ ...state, loggedIn: true }));
    component.sheet.update((state) => ({ ...state, tab: 'arena' }));
    battle.aliveEnemies.set([enemy]);
    battle.sortedCombatants.set([ally, enemy]);
    battle.currentCombatant.set(ally);

    fixture.detectChanges();

    const cards = Array.from<HTMLElement>(
      fixture.nativeElement.querySelectorAll('.player__combatant-card'),
    );
    const names = Array.from<HTMLElement>(
      fixture.nativeElement.querySelectorAll('.player__combatant-label'),
    ).map((element) => element.textContent?.replace(/\s+/g, ' ').trim());

    expect(names).toEqual(['Aria', 'Goblin']);
    expect(cards).toHaveLength(2);
    expect(cards[0]).toHaveClass(
      'player__combatant-card--player',
      'player__combatant-card--current',
    );
    expect(cards[0]).not.toHaveAttribute('role');
    expect(cards[1]).toHaveClass('player__combatant-card--enemy');
    expect(cards[1]).toHaveAttribute('role', 'button');
    expect(fixture.nativeElement).toHaveTextContent('Участников: 2 · Врагов: 1');

    cards[0].click();
    expect(component.attackState().enemyId).toBeNull();
    cards[1].click();
    expect(component.attackState().enemyId).toBe(enemy.id);
  });

  it('applies the shared enemy AC and HP visibility settings in the arena', () => {
    const enemyWithTemporaryHp = { ...enemy, temporaryHp: 3 };
    component.character.set(character());
    component.session.update((state) => ({ ...state, loggedIn: true }));
    component.sheet.update((state) => ({ ...state, tab: 'arena' }));
    battle.aliveEnemies.set([enemyWithTemporaryHp]);
    battle.sortedCombatants.set([ally, enemyWithTemporaryHp]);
    showEnemyArmorClass.set(false);
    showEnemyHealth.set(false);

    fixture.detectChanges();

    const cards = fixture.nativeElement.querySelectorAll('.player__combatant-card');
    const playerCard: HTMLElement = cards[0];
    const enemyCard: HTMLElement = cards[1];
    expect(playerCard.querySelector('.player__combatant-hp-text')).toHaveTextContent('24 / 30');
    expect(playerCard.querySelector('.player__combatant-ac')).toHaveTextContent('13');
    expect(enemyCard.querySelector('.player__combatant-hp')).toBeNull();
    expect(enemyCard.querySelector('.player__combatant-ac')).toBeNull();
    expect(enemyCard.querySelector('.player__combatant-temporary-hp')).toBeNull();

    showEnemyArmorClass.set(true);
    showEnemyHealth.set(true);
    fixture.detectChanges();

    expect(enemyCard.querySelector('.player__combatant-hp-text')).toHaveTextContent('12 / 12');
    expect(enemyCard.querySelector('.player__combatant-ac')).toHaveTextContent('13');
    expect(enemyCard.querySelector('.player__combatant-temporary-hp')).toHaveTextContent('3');
  });

  it('shows the logged-in player active effects above both character tabs', () => {
    const affectedPlayer: Combatant = {
      ...ally,
      activeEffects: [
        { id: 'poison-1', type: 'poisoned', appliedAt: 1 },
        { id: 'fire-1', type: 'burning', appliedAt: 2 },
      ],
    };
    const affectedAlly: Combatant = {
      ...ally,
      id: 'player_Borin',
      name: 'Borin',
      playerName: 'Borin',
      activeEffects: [{ id: 'blessing-1', type: 'blessed', appliedAt: 3 }],
    };
    component.character.set(character());
    component.session.update((state) => ({ ...state, loggedIn: true }));
    battle.sortedCombatants.set([affectedAlly, affectedPlayer, enemy]);

    fixture.detectChanges();

    const effects = fixture.nativeElement.querySelector('bf-status-effect-list') as HTMLElement;
    expect(effects).toHaveTextContent('Текущие эффекты');
    expect(effects).toHaveTextContent('Отравление');
    expect(effects).toHaveTextContent('Горение');
    expect(effects).not.toHaveTextContent('Благословение');

    component.switchTab('arena');
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('bf-status-effect-list')).not.toBeNull();
  });

  it('shows Rage resistances in a separate list from the active resource', () => {
    TestBed.inject(TranslocoService).setActiveLang('en');
    component.character.set(character());
    component.session.update((state) => ({ ...state, loggedIn: true }));
    battle.sortedCombatants.set([{
      ...ally,
      resistances: ['fire'],
      activeEffects: [{
        id: 'rage-effect',
        type: 'resource-active',
        appliedAt: 1,
        customLabel: 'Rage',
        effectRuleId: 'barbarian-rage-2024',
      }],
    }]);

    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('bf-damage-resistance-list'))
      .toHaveTextContent('Resistances');
    expect(fixture.nativeElement.querySelector('bf-damage-resistance-list'))
      .toHaveTextContent('Bludgeoning, Piercing, Slashing');
    expect(fixture.nativeElement.querySelector('bf-damage-resistance-list'))
      .toHaveTextContent('Other');
    expect(fixture.nativeElement.querySelector('bf-damage-resistance-list'))
      .toHaveTextContent('Fire');
    expect(fixture.nativeElement.querySelector('bf-status-effect-list .effect-chip'))
      .not.toHaveTextContent('Bludgeoning');
  });

  it('shows temporary ability score buffs on the character sheet', () => {
    component.character.set(character());
    component.session.update((state) => ({ ...state, loggedIn: true }));
    battle.sortedCombatants.set([{
      ...ally,
      activeEffects: [{
        id: 'agility-buff',
        type: 'buff',
        appliedAt: 1,
        customLabel: 'Potion of Agility',
        statModifiers: [{ stat: 'dex', value: 2 }],
      }],
    }]);

    expect(component.getStatValue('dex')).toBe(character().stats.dex + 2);
  });

  it('shows the source of a temporary ability score modifier beside that stat', () => {
    component.session.update((state) => ({ ...state, loggedIn: true }));
    component.character.set(character());
    battle.sortedCombatants.set([{
      ...ally,
      activeEffects: [{
        id: 'strength-buff',
        type: 'buff',
        appliedAt: 1,
        customLabel: 'Potion of Strength',
        statModifiers: [{ stat: 'str', value: 2 }],
      }],
    }]);

    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[data-stat-value="str"]')).toHaveTextContent('10');
    expect(fixture.nativeElement.querySelector('[data-stat-effect="str"]'))
      .toHaveTextContent('+2 · Potion of Strength');
  });

  it('shows the logged-in player knockout and death save progress', () => {
    component.character.set(character({ currentHp: 0 }));
    component.session.update((state) => ({ ...state, loggedIn: true }));
    battle.sortedCombatants.set([
      {
        ...ally,
        currentHp: 0,
        status: COMBATANT_STATUS.DOWNED,
        deathSaves: { successes: 1, failures: 2 },
      },
    ]);

    fixture.detectChanges();

    const lifeState = fixture.nativeElement.querySelector('bf-combatant-life-state') as HTMLElement;
    expect(lifeState).toHaveTextContent('Без сознания');
    expect(lifeState).toHaveTextContent('✓ 1/3');
    expect(lifeState).toHaveTextContent('✕ 2/3');
  });

  it('keeps attack input intact and logs when damage persistence fails', async () => {
    const error = new Error('write failed');
    battle.aliveEnemies.set([enemy]);
    battle.takeDamage.mockRejectedValue(error);
    component.selectEnemy(enemy.id);
    component.attackState.update((state) => ({ ...state, damage: 4 }));

    component.attack();

    await vi.waitFor(() =>
      expect(logger.error).toHaveBeenCalledWith('PlayerComponent.attack', error),
    );
    expect(component.attackState().damage).toBe(4);
  });

  it('clamps item quantity and shows a receipt after successful consumption', async () => {
    component.character.set(character());
    component.useItem(potion);
    expect(component.inventoryState().open).toBe(true);
    expect(component.inventoryState().mode).toBe('use');

    component.onUseQuantityInput({ target: { value: '20' } } as unknown as Event);
    expect(component.inventoryState().quantity).toBe(3);

    component.confirmAndUseItem();

    await vi.waitFor(() =>
      expect(inventoryService.consumeItem).toHaveBeenCalledWith('Aria', 'potion-1', 3),
    );
    await vi.waitFor(() => expect(component.inventoryState().open).toBe(false));
    expect(component.inventoryState().selected).toBeNull();
    expect(component.inventoryState().quantity).toBe(1);
    expect(component.inventoryState().confirmation).toMatchObject({
      itemName: potion.name,
      quantity: 3,
    });
  });

  it('uses the manually entered healing result on a selected combatant and consumes one dose', async () => {
    const healingPotion: InventoryItem = {
      ...potion,
      effects: [{ kind: 'healing', target: 'selected' }],
      effectFormula: '2d4 + 2',
    };
    battle.sortedCombatants.set([ally, enemy]);
    component.character.set(character());
    component.useItem(healingPotion);
    fixture.detectChanges();
    const effectInputs = fixture.nativeElement.querySelector('.item-effect-inputs') as HTMLElement;
    expect(effectInputs).toHaveTextContent(healingPotion.effectFormula!);
    expect(Array.from(effectInputs.querySelectorAll<HTMLOptionElement>('option')).map(
      (option) => option.value,
    )).toContain(enemy.id);
    component.inventoryState.update((state) => ({
      ...state,
      effectTargetId: enemy.id,
      effectRoll: 7,
      quantity: 1,
    }));

    component.confirmAndUseItem();

    await vi.waitFor(() => expect(battle.heal).toHaveBeenCalledWith(enemy.id, 7));
    expect(inventoryService.consumeItem).toHaveBeenCalledWith('Aria', potion.id, 1);
    expect(characterService.updatePlayerHealth).not.toHaveBeenCalled();
    expect(component.inventoryState().confirmation).toMatchObject({
      itemName: healingPotion.name,
      icon: 'OK',
      effectResult: { targetName: enemy.name, amount: 7 },
    });
  });

  it('requires a positive manual effect roll before consuming a healing item', () => {
    const healingPotion: InventoryItem = {
      ...potion,
      effects: [{ kind: 'healing', target: 'selected' }],
    };
    component.character.set(character());
    component.useItem(healingPotion);

    component.confirmAndUseItem();

    expect(inventoryService.consumeItem).not.toHaveBeenCalled();
    expect(battle.heal).not.toHaveBeenCalled();
    expect(component.inventoryState().open).toBe(true);
    expect(component.inventoryState().error).not.toBeNull();
  });

  it('offers saved characters as healing targets even when they are not in initiative', async () => {
    const healingPotion: InventoryItem = {
      ...potion,
      effects: [{ kind: 'healing', target: 'selected' }],
    };
    const borin = character({ name: 'Borin', currentHp: 8, maxHp: 30 });
    characterService.getAllPlayers.mockResolvedValue([character(), borin]);
    component.character.set(character());

    component.useItem(healingPotion);

    await vi.waitFor(() =>
      expect(component.healingTargets()).toContainEqual({
        id: 'player_Borin',
        name: 'Borin',
        currentHp: 8,
        maxHp: 30,
      }),
    );
  });

  it('waits for persistence, prevents duplicate use and confirms the last item even after realtime removal', async () => {
    TestBed.inject(TranslocoService).setActiveLang('ru');
    let finish!: (success: boolean) => void;
    inventoryService.consumeItem.mockReturnValue(
      new Promise<boolean>((resolve) => (finish = resolve)),
    );
    component.character.set(character());
    component.useItem({ ...potion, quantity: 1 });
    component.confirmAndUseItem();
    component.confirmAndUseItem();
    fixture.detectChanges();
    expect(inventoryService.consumeItem).toHaveBeenCalledOnce();
    expect(fixture.nativeElement.querySelector('.modal-btn--confirm')).toBeDisabled();
    expect(fixture.nativeElement.querySelector('.item-confirmation')).toBeNull();

    component.character.set({ ...character(), inventory: [] });
    finish(true);
    await vi.waitFor(() => expect(component.inventoryState().pending).toBe(false));
    fixture.detectChanges();
    const dialog: HTMLDialogElement = fixture.nativeElement.querySelector('.item-confirmation');
    expect(dialog.open).toBe(true);
    expect(dialog).toHaveTextContent(
      TestBed.inject(TranslocoService).translate('player.items.used'),
    );
    expect(dialog).toHaveTextContent(potion.name);
    expect(component.inventoryState().confirmation?.quantity).toBe(1);
    dialog.querySelector<HTMLButtonElement>('button')!.click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.item-confirmation')).toBeNull();
    expect(inventoryService.consumeItem).toHaveBeenCalledOnce();
  });

  it.each(['insufficient', 'request failure'])(
    'keeps the item form and shows no receipt on %s',
    async (failure) => {
      if (failure === 'insufficient') inventoryService.consumeItem.mockResolvedValue(false);
      else inventoryService.consumeItem.mockRejectedValue(new Error('Offline'));
      component.character.set(character());
      component.useItem(potion);
      component.inventoryState.update((state) => ({ ...state, quantity: 2 }));
      component.confirmAndUseItem();
      await vi.waitFor(() => expect(component.inventoryState().pending).toBe(false));
      fixture.detectChanges();
      expect(component.inventoryState().open).toBe(true);
      expect(component.inventoryState().quantity).toBe(2);
      expect(fixture.nativeElement.querySelector('[role="alert"]')).toHaveTextContent(
        component.inventoryState().error!,
      );
      expect(fixture.nativeElement.querySelector('.item-confirmation')).toBeNull();
    },
  );

  it('dismisses the item receipt with Escape without consuming another item', async () => {
    component.character.set(character());
    component.useItem(potion);
    component.confirmAndUseItem();
    await vi.waitFor(() => expect(component.inventoryState().confirmation).not.toBeNull());
    fixture.detectChanges();
    fixture.nativeElement
      .querySelector('dialog')
      .dispatchEvent(new Event('cancel', { cancelable: true }));
    fixture.detectChanges();
    expect(component.inventoryState().confirmation).toBeNull();
    expect(inventoryService.consumeItem).toHaveBeenCalledOnce();
  });

  it('supports examine mode and character presentation helpers', () => {
    component.character.set(character());

    component.examineItem(potion);
    expect(component.inventoryState().mode).toBe('examine');
    expect(component.inventoryState().open).toBe(true);

    expect(component.getStatValue('dex')).toBe(14);
    expect(component.getStatModString('dex')).toBe('+2');
    expect(component.getStatValue('unknown')).toBe(0);

    component.toggleAbility('Darkvision');
    expect(component.sheet().expandedAbility).toBe('Darkvision');
    component.toggleAbility('Darkvision');
    expect(component.sheet().expandedAbility).toBeNull();
  });

  it('renders unlimited cantrips and spends an available leveled spell use', async () => {
    const cantrip = spell({
      id: 'fire-bolt',
      name: 'Fire Bolt',
      level: 0,
      isCantrip: true,
      maxUses: undefined,
      usesRemaining: undefined,
    });
    const shield = spell();
    component.character.set(character({ spells: [cantrip, shield] }));
    component.session.update((state) => ({ ...state, loggedIn: true }));

    fixture.detectChanges();

    const cards = Array.from<HTMLElement>(
      fixture.nativeElement.querySelectorAll('.player__spell-card'),
    );
    expect(cards[0]).toHaveTextContent('∞');
    expect(cards[1]).toHaveTextContent('2 / 3');

    const buttons = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('.player__spell-use-btn'),
    );
    buttons[1].click();

    await vi.waitFor(() =>
      expect(characterService.usePlayerSpell).toHaveBeenCalledWith('Aria', shield.id, undefined),
    );
    await vi.waitFor(() => expect(component.spellState().pendingId).toBeNull());
    expect(component.spellState().confirmation).toEqual({
      spellName: 'Shield',
      isCantrip: false,
      slotLevel: null,
    });

    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.spell-confirmation')).toHaveTextContent(
      'Списан заряд заклинания',
    );
  });

  it('collapses spell descriptions and highlights dice notation inside the text', () => {
    const description = 'Цель получает 2d6+3 урона огнём и ещё 1к4 урона в конце хода.';
    component.character.set(
      character({
        spells: [spell({ description, damageFormula: '2d6+3', damageType: 'огонь' })],
      }),
    );
    component.session.update((state) => ({ ...state, loggedIn: true }));

    fixture.detectChanges();

    const details = (fixture.nativeElement as HTMLElement).querySelector<HTMLDetailsElement>(
      '.player__spell-details',
    );
    const highlighted = Array.from<HTMLElement>(
      fixture.nativeElement.querySelectorAll('.player__spell-description .player__dice-notation'),
    );

    expect(details).not.toBeNull();
    expect(details?.open).toBe(false);
    expect(details?.querySelector('summary')).toHaveTextContent('Описание заклинания');
    expect(highlighted.map((element) => element.textContent)).toEqual(['2d6+3', '1к4']);
    expect(details?.querySelector('.player__spell-description')).toHaveTextContent(description);

    details?.querySelector<HTMLElement>('summary')?.click();
    expect(details?.open).toBe(true);
  });

  it('disables unavailable spells and reports persistence failures', async () => {
    const exhausted = spell({ usesRemaining: 0 });
    const available = spell({ id: 'available' });
    component.character.set(character({ spells: [exhausted, available] }));
    component.session.update((state) => ({ ...state, loggedIn: true }));
    characterService.usePlayerSpell.mockRejectedValue(new Error('write failed'));

    fixture.detectChanges();

    const buttons = Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('.player__spell-use-btn'),
    );
    expect(buttons[0]).toBeDisabled();
    buttons[1].click();

    await vi.waitFor(() =>
      expect(logger.error).toHaveBeenCalledWith('PlayerComponent.useSpell', expect.any(Error)),
    );
    expect(component.spellState().error).not.toBeNull();
    expect(component.spellState().confirmation).toBeNull();
  });

  it('uses the selected shared slot and confirms its level in a modal', async () => {
    const shield = spell();
    component.character.set(
      character({
        spells: [shield],
        spellSlots: [
          { level: 1, current: 1, max: 2 },
          { level: 2, current: 1, max: 1, recovery: 'short-rest' },
        ],
      }),
    );
    component.session.update((state) => ({ ...state, loggedIn: true }));

    fixture.detectChanges();

    const slotSelect = (fixture.nativeElement as HTMLElement).querySelector<HTMLSelectElement>(
      '.player__slot-select',
    );
    expect(slotSelect).not.toBeNull();
    expect(slotSelect?.options).toHaveLength(2);
    if (slotSelect) {
      slotSelect.value = '2';
      slotSelect.dispatchEvent(new Event('change'));
    }

    expect(component.getAvailableSlotLevels(shield)).toEqual([1, 2]);
    expect(component.getSelectedSlotLevel(shield)).toBe(2);
    expect(component.canUseSpell(shield)).toBe(true);
    component.useSpell(shield);

    await vi.waitFor(() =>
      expect(characterService.usePlayerSpell).toHaveBeenCalledWith('Aria', shield.id, 2),
    );
    await vi.waitFor(() =>
      expect(component.spellState().confirmation).toEqual({
        spellName: 'Shield',
        isCantrip: false,
        slotLevel: 2,
      }),
    );

    fixture.detectChanges();
    const confirmation = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(
      '.spell-confirmation',
    );
    expect(confirmation).toHaveTextContent('Shield');
    expect(confirmation).toHaveTextContent('Потрачена ячейка');
    expect(confirmation).toHaveTextContent('2 уровень');

    confirmation?.querySelector<HTMLButtonElement>('.spell-confirmation__close')?.click();
    expect(component.spellState().confirmation).toBeNull();
  });

  it('confirms that a cantrip does not spend a spell slot', async () => {
    const cantrip = spell({
      id: 'minor-illusion',
      name: 'Мелкие фокусы',
      level: 0,
      isCantrip: true,
      maxUses: undefined,
      usesRemaining: undefined,
    });
    component.character.set(
      character({
        spells: [cantrip],
        spellSlots: [{ level: 1, current: 2, max: 2 }],
      }),
    );

    component.useSpell(cantrip);

    await vi.waitFor(() =>
      expect(characterService.usePlayerSpell).toHaveBeenCalledWith('Aria', cantrip.id, undefined),
    );
    await vi.waitFor(() =>
      expect(component.spellState().confirmation).toEqual({
        spellName: 'Мелкие фокусы',
        isCantrip: true,
        slotLevel: null,
      }),
    );

    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.spell-confirmation')).toHaveTextContent(
      'Ячейка не расходуется',
    );
  });

  it('lets the player spend a configured class resource', async () => {
    component.character.set(
      character({
        resources: [
          {
            id: 'rage',
            name: 'Ярость',
            icon: '🔥',
            description: 'Преимущество к проверкам Силы.',
            current: 2,
            max: 2,
            recovery: 'long-rest',
          },
        ],
      }),
    );

    component.useResource('rage');

    await vi.waitFor(() =>
      expect(characterService.useResource).toHaveBeenCalledWith('Aria', 'rage', 1),
    );
    await vi.waitFor(() => expect(component.resourceState().pendingId).toBeNull());
    expect(component.resourceState().confirmation).toEqual({
      resourceName: 'Ярость',
      icon: '🔥',
      isUnlimited: false,
      remaining: 1,
      max: 2,
      spent: 1,
      activated: false,
    });

    fixture.detectChanges();
    const modal = fixture.nativeElement.querySelector('.resource-confirmation');
    expect(modal).toHaveTextContent('🔥');
    expect(modal).toHaveTextContent('Ресурс использован');
    expect(modal).toHaveTextContent('1 / 2');

    component.closeResourceUseConfirmation();
    expect(component.resourceState().confirmation).toBeNull();
  });

  it('renders and uses an unlimited resource without disabling it at zero', async () => {
    component.character.set(
      character({
        resources: [
          {
            id: 'sneak-attack',
            name: 'Скрытая атака',
            description: 'Один раз за ход при выполнении условий.',
            isUnlimited: true,
            current: 0,
            max: 0,
            recovery: 'manual',
          },
        ],
      }),
    );
    component.session.update((state) => ({ ...state, loggedIn: true }));
    fixture.detectChanges();

    const card = fixture.nativeElement.querySelector('.player__resource-card--unlimited');
    expect(card).toHaveTextContent('∞');
    expect(card.querySelector('summary')).toHaveTextContent('Описание ресурса');
    expect(card.querySelector('button')).not.toBeDisabled();

    component.useResource('sneak-attack');

    await vi.waitFor(() =>
      expect(characterService.useResource).toHaveBeenCalledWith('Aria', 'sneak-attack', 1),
    );
    await vi.waitFor(() =>
      expect(component.resourceState().confirmation).toEqual({
        resourceName: 'Скрытая атака',
        icon: '⚡',
        isUnlimited: true,
        remaining: 0,
        max: 0,
        spent: 0,
        activated: false,
      }),
    );

    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.resource-confirmation')).toHaveTextContent(
      '∞ Бесконечно',
    );
  });

  it('asks how many points to spend from a variable resource', async () => {
    component.character.set(
      character({
        resources: [
          {
            id: 'lay-on-hands',
            name: 'Наложение рук',
            icon: '✋',
            spendMode: 'variable',
            current: 5,
            max: 5,
            recovery: 'long-rest',
          },
        ],
      }),
    );

    component.useResource('lay-on-hands');

    expect(component.resourceState().selected?.id).toBe('lay-on-hands');
    expect(characterService.useResource).not.toHaveBeenCalled();
    component.setResourceUseAmount({ target: { value: '4' } } as unknown as Event);
    component.confirmResourceUse();

    await vi.waitFor(() =>
      expect(characterService.useResource).toHaveBeenCalledWith('Aria', 'lay-on-hands', 4),
    );
    await vi.waitFor(() =>
      expect(component.resourceState().confirmation).toEqual({
        resourceName: 'Наложение рук',
        icon: '✋',
        isUnlimited: false,
        remaining: 1,
        max: 5,
        spent: 4,
        activated: false,
      }),
    );
  });

  it('activates, extends and ends a linked resource effect', async () => {
    battle.sortedCombatants.set([ally]);
    battle.currentCombatant.set(ally);
    component.character.set(
      character({
        resources: [
          {
            id: 'rage',
            name: 'Ярость',
            description: 'Сопротивление физическому урону.',
            current: 2,
            max: 2,
            recovery: 'long-rest',
            shortRestRestore: 1,
            maintenance: { enabled: true, cost: 1 },
            activeEffect: { icon: '🔥', duration: 'until-next-turn-end' },
            effectRuleId: 'barbarian-rage-2024',
            effects: [{ kind: 'modifier', target: 'self', stat: 'armorClass', value: 2 }],
          },
        ],
      }),
    );

    component.useResource('rage');

    await vi.waitFor(() =>
      expect(battle.addStatusEffect).toHaveBeenCalledWith(
        ally.id,
        'resource-active',
        expect.objectContaining({
          resourceId: 'rage',
          customLabel: 'Ярость',
          customIcon: '🔥',
          trigger: 'turn-end',
          durationTriggers: 2,
          durationLabel: 'до конца следующего хода',
          effectRuleId: 'barbarian-rage-2024',
          statModifiers: [{ stat: 'armorClass', value: 2 }],
        }),
      ),
    );
    expect(component.resourceState().confirmation?.activated).toBe(true);

    battle.sortedCombatants.set([
      {
        ...ally,
        activeEffects: [
          {
            id: 'effect-rage',
            type: 'resource-active',
            appliedAt: 1,
            resourceId: 'rage',
            remainingTriggers: 1,
            statModifiers: [{ stat: 'armorClass', value: 2 }],
          },
        ],
      },
    ]);
    component.extendResourceEffect('rage');
    expect(component.character()?.ac).toBe(13);
    expect(component.effectiveArmorClass()).toBe(13);

    await vi.waitFor(() =>
      expect(battle.refreshStatusEffect).toHaveBeenCalledWith(
        ally.id,
        'effect-rage',
        2,
        'до конца следующего хода',
      ),
    );
    expect(characterService.useResource).toHaveBeenCalledTimes(2);
    expect(characterService.useResource).toHaveBeenLastCalledWith('Aria', 'rage', 1);
    await vi.waitFor(() =>
      expect(component.resourceState().effectConfirmation).toEqual({
        resourceName: 'Ярость',
        durationLabel: 'до конца следующего хода',
        icon: '🔥',
      }),
    );
    fixture.detectChanges();
    expect(
      fixture.nativeElement.querySelector('.resource-extension-confirmation'),
    ).toHaveTextContent('Ресурс продлён');

    component.closeResourceEffectConfirmation();
    component.endResourceEffect('rage');
    expect(battle.removeStatusEffect).toHaveBeenCalledWith(ally.id, 'effect-rage');
  });

  it('waits until an effect is due for maintenance before prompting', async () => {
    const activeAlly: Combatant = {
      ...ally,
      activeEffects: [
        {
          id: 'rage-effect',
          type: 'resource-active',
          appliedAt: 1,
          resourceId: 'rage',
          remainingTriggers: 2,
        },
      ],
    };
    battle.sortedCombatants.set([activeAlly]);
    battle.currentCombatant.set(activeAlly);
    component.character.set(character({
      resources: [{
        id: 'rage',
        name: 'Rage',
        current: 2,
        max: 2,
        recovery: 'long-rest',
        maintenance: { enabled: true, cost: 0 },
        activeEffect: { duration: 'until-next-turn-end' },
      }],
    }));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    expect(component.maintenancePrompt()).toBeNull();
    expect(fixture.nativeElement.querySelector('#resource-maintenance-title')).toBeNull();

    battle.sortedCombatants.set([{
      ...activeAlly,
      activeEffects: [{
        ...activeAlly.activeEffects![0],
        remainingTriggers: 1,
      }],
    }]);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();

    const dialog: HTMLDialogElement = fixture.nativeElement.querySelector(
      '#resource-maintenance-title',
    )?.closest('dialog');
    expect(dialog).toBeInTheDocument();
    expect(dialog).toHaveClass('resource-maintenance-prompt');
    expect(dialog).toHaveAttribute('open');
    expect(dialog).toHaveTextContent('Rage');
    expect(dialog.querySelector('.player__resource-maintenance-copy')).toBeInTheDocument();

    (dialog.querySelector('.modal-btn--confirm') as HTMLButtonElement).click();
    fixture.detectChanges();

    expect(dialog).not.toHaveAttribute('open');
    await vi.waitFor(() =>
      expect(battle.refreshStatusEffect).toHaveBeenCalledWith(
        activeAlly.id,
        'rage-effect',
        2,
        expect.any(String),
      ),
    );
  });

  it('does not prompt to maintain a resource whose active effect has ended', () => {
    battle.sortedCombatants.set([{ ...ally, activeEffects: [] }]);
    battle.currentCombatant.set(ally);
    component.character.set(character({
      resources: [{
        id: 'rage',
        name: 'Rage',
        current: 0,
        max: 2,
        recovery: 'long-rest',
        maintenance: { enabled: true, cost: 0 },
        activeEffect: { duration: 'until-next-turn-end' },
      }],
    }));

    fixture.detectChanges();

    expect(component.maintenancePrompt()).toBeNull();
    expect(fixture.nativeElement.querySelector('#resource-maintenance-title')).toBeNull();
  });

  it('visually disables a depleted finite resource', () => {
    component.character.set(
      character({
        resources: [
          {
            id: 'rage',
            name: 'Ярость',
            current: 0,
            max: 2,
            recovery: 'long-rest',
          },
        ],
      }),
    );
    component.session.update((state) => ({ ...state, loggedIn: true }));

    fixture.detectChanges();

    const card = fixture.nativeElement.querySelector('.player__resource-card--depleted');
    expect(card).toHaveTextContent('Ресурс исчерпан');
    expect(card.querySelector('button')).toBeDisabled();
    expect(card.querySelector('button')).toHaveTextContent('Исчерпан');
  });

  it('spends a shared character resource when casting a resource-backed spell', async () => {
    const fireblast = spell({
      id: 'ogre-fireblast',
      name: 'Fireblast',
      resourceId: 'ogre-mana',
      resourceCost: 1,
    });
    const mana = {
      id: 'ogre-mana',
      name: 'Мана',
      current: 5,
      max: 5,
      recovery: 'long-rest' as const,
    };
    component.character.set(
      character({
        spells: [fireblast],
        spellSlots: [{ level: 1, current: 4, max: 4 }],
        resources: [mana],
      }),
    );

    expect(component.spellResource(fireblast)).toEqual(mana);
    expect(component.spellCastingResources()).toEqual([mana]);
    expect(component.hasSlotBasedSpells()).toBe(false);
    expect(component.canUseSpell(fireblast)).toBe(true);
    component.useSpell(fireblast);

    await vi.waitFor(() =>
      expect(characterService.useResource).toHaveBeenCalledWith('Aria', mana.id, 1),
    );
    expect(characterService.usePlayerSpell).not.toHaveBeenCalled();
    expect(component.spellState().confirmation).toEqual({
      spellName: 'Fireblast',
      isCantrip: false,
      slotLevel: null,
      resourceName: 'Мана',
    });

    component.character.set(
      character({
        spells: [fireblast],
        resources: [{ ...mana, current: 0 }],
      }),
    );
    expect(component.canUseSpell(fireblast)).toBe(false);
  });

  it('keeps spell slots visible for characters with regular prepared spells', () => {
    const manaSpell = spell({ resourceId: 'mana', resourceCost: 1 });
    const regularSpell = spell({ id: 'regular-spell', level: 1 });

    component.character.set(character({ spells: [manaSpell, regularSpell] }));

    expect(component.hasSlotBasedSpells()).toBe(true);
  });

  it('casts a linked spell without spending a spell slot', async () => {
    const healingWord = spell({ id: 'healing-word', name: 'Исцеляющее слово' });
    const freeCast = {
      id: 'free-healing-word',
      name: 'Бесплатное применение',
      linkedSpellId: healingWord.id,
      current: 1,
      max: 1,
      recovery: 'long-rest' as const,
    };
    component.character.set(
      character({
        spells: [healingWord],
        spellSlots: [{ level: 1, current: 2, max: 2 }],
        resources: [freeCast],
      }),
    );

    component.useSpellWithResource(healingWord, freeCast);

    await vi.waitFor(() =>
      expect(characterService.useResource).toHaveBeenCalledWith('Aria', freeCast.id, 1),
    );
    expect(characterService.usePlayerSpell).not.toHaveBeenCalled();
    expect(component.spellState().confirmation).toEqual({
      spellName: 'Исцеляющее слово',
      isCantrip: false,
      slotLevel: null,
      resourceName: 'Бесплатное применение',
    });
  });

  it('does not show a resource confirmation when spending fails', async () => {
    characterService.useResource.mockResolvedValue(false);
    component.character.set(
      character({
        resources: [{ id: 'ki', name: 'Ци', current: 1, max: 2, recovery: 'short-rest' }],
      }),
    );

    component.useResource('ki');

    await vi.waitFor(() => expect(component.resourceState().pendingId).toBeNull());
    expect(component.resourceState().confirmation).toBeNull();
    expect(component.resourceState().error).not.toBeNull();
  });
  it('shows one shared spell resource pool and hides stale spell slots for resource-only casters', () => {
    const mana = {
      id: 'mana',
      name: 'Mana',
      current: 5,
      max: 5,
      recovery: 'long-rest' as const,
    };
    component.character.set(
      character({
        spells: [spell({ resourceId: mana.id, resourceCost: 1 })],
        spellSlots: [{ level: 1, current: 4, max: 4 }],
        resources: [mana],
      }),
    );
    component.session.update((state) => ({ ...state, loggedIn: true }));
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;

    root.querySelector<HTMLButtonElement>('[data-tool="spells"]')!.click();
    fixture.detectChanges();

    expect(root.querySelectorAll('.player__spell-resource-pools')).toHaveLength(1);
    expect(root.querySelector('.player__spell-resource-pools')).toHaveTextContent('Mana: 5/5');
    expect(
      root.querySelectorAll('.player__slot-pools:not(.player__spell-resource-pools)'),
    ).toHaveLength(0);
    expect(root.querySelectorAll('.player__spell-card')).toHaveLength(1);
    expect(root.querySelector('.player__spell-level')).toHaveTextContent('Mana');
    expect(root.querySelector('.player__spell-uses')).toHaveTextContent('Mana');
  });

  it('opens sheet sections from cards while keeping character HP visible', () => {
    component.character.set(character());
    component.session.update((state) => ({ ...state, loggedIn: true }));
    fixture.detectChanges();
    const root: HTMLElement = fixture.nativeElement;
    expect(root.querySelectorAll('.workspace-tool')).toHaveLength(5);
    expect(root.querySelector('.player__stats-panel')).not.toBeVisible();
    root.querySelector<HTMLButtonElement>('[data-tool="stats"]')!.click();
    fixture.detectChanges();
    expect(component.sheet().tool).toBe('stats');
    expect(root.querySelector('.player__stats-panel')).toBeVisible();
    expect(root.querySelector('.player__vitality-value--hp')).toBeVisible();
    root.querySelector<HTMLButtonElement>('[data-tool="equipment"]')!.click();
    fixture.detectChanges();
    expect(root.querySelector('.player__stats-panel')).not.toBeVisible();
    expect(root.querySelector('.player__weapons')).toBeVisible();
    component.switchTab('arena');
    fixture.detectChanges();
    expect(root.querySelector('.player__vitality-value--hp')).toBeVisible();
    component.switchTab('character');
    fixture.detectChanges();
    expect(root.querySelector('[data-tool="equipment"]')).toHaveAttribute('aria-expanded', 'true');
    expect(component.sheet().tool).toBe('equipment');
    root.querySelector<HTMLButtonElement>('.workspace-panel__close')!.click();
    fixture.detectChanges();
    expect(component.sheet().tool).toBeNull();
  });

  it('ignores a pending character load after logout', async () => {
    let finish!: (value: ParsedCharacter) => void;
    const pending = new Promise<ParsedCharacter>((resolve) => {
      finish = resolve;
    });
    characterService.characterExists.mockResolvedValue(true);
    characterService.loadCharacter.mockReturnValue(pending);
    component.session.update((state) => ({ ...state, name: 'Aria' }));
    component.login();
    await vi.waitFor(() => expect(characterService.loadCharacter).toHaveBeenCalled());
    component.logout();
    finish(character());
    await pending;
    await Promise.resolve();
    expect(component.character()).toBeNull();
    expect(component.session().loggedIn).toBe(false);
    expect(characterService.subscribeToCharacter).not.toHaveBeenCalled();
    expect(battle.addPlayerToBattle).not.toHaveBeenCalled();
  });

  it('keeps the latest login when requests finish out of order', async () => {
    let finish!: (value: ParsedCharacter) => void;
    const pending = new Promise<ParsedCharacter>((resolve) => {
      finish = resolve;
    });
    characterService.characterExists.mockResolvedValue(true);
    characterService.loadCharacter
      .mockReturnValueOnce(pending)
      .mockResolvedValueOnce(character({ name: 'Borin' }));
    characterService.subscribeToCharacter.mockReturnValue(of(character({ name: 'Borin' })));
    component.session.update((state) => ({ ...state, name: 'Aria' }));
    component.login();
    await vi.waitFor(() => expect(characterService.loadCharacter).toHaveBeenCalledWith('Aria'));
    component.session.update((state) => ({ ...state, name: 'Borin' }));
    component.login();
    await vi.waitFor(() => expect(component.character()?.name).toBe('Borin'));
    finish(character());
    await pending;
    await Promise.resolve();
    expect(component.character()?.name).toBe('Borin');
    expect(battle.addPlayerToBattle).toHaveBeenCalledTimes(1);
  });

  it('resets all character-specific workflows on logout', () => {
    component.character.set(character());
    component.switchTab('arena');
    component.setSheetTool('spells');
    component.toggleAbility('Darkvision');
    component.attackState.set({ enemyId: enemy.id, damage: 9, weaponIndex: 3, mode: 'additional' });
    component.useItem(potion);
    component.sheet.update((state) => ({ ...state, error: 'old import error' }));
    component.logout();
    expect(component.sheet()).toEqual({
      tool: null,
      tab: 'character',
      expandedAbility: null,
      error: null,
    });
    expect(component.attackState()).toEqual({
      enemyId: null,
      damage: 0,
      weaponIndex: 0,
      mode: 'main',
    });
    expect(component.inventoryState().selected).toBeNull();
    expect(component.inventoryState().open).toBe(false);
  });

  it('does not let an old spell completion clear a new request for the same character', async () => {
    let finishOld!: (value: boolean) => void;
    let finishNew!: (value: boolean) => void;
    const oldRequest = new Promise<boolean>((resolve) => {
      finishOld = resolve;
    });
    const newRequest = new Promise<boolean>((resolve) => {
      finishNew = resolve;
    });
    characterService.usePlayerSpell.mockReturnValueOnce(oldRequest).mockReturnValueOnce(newRequest);
    component.character.set(character());
    component.useSpell(spell());
    component.logout();
    component.character.set(character());
    component.useSpell(spell({ id: 'second' }));
    finishOld(true);
    await oldRequest;
    await Promise.resolve();
    expect(component.spellState().pendingId).toBe('second');
    expect(component.spellState().confirmation).toBeNull();
    finishNew(true);
    await newRequest;
    await vi.waitFor(() => expect(component.spellState().pendingId).toBeNull());
    expect(component.spellState().confirmation?.spellName).toBe('Shield');
  });

  it('ignores a spell rejection after leaving the session', async () => {
    let fail!: (error: Error) => void;
    const request = new Promise<boolean>((_, reject) => {
      fail = reject;
    });
    characterService.usePlayerSpell.mockReturnValue(request);
    component.character.set(character());
    component.useSpell(spell());
    component.logout();
    const error = new Error('late failure');
    fail(error);
    await vi.waitFor(() =>
      expect(logger.error).toHaveBeenCalledWith('PlayerComponent.useSpell', error),
    );
    expect(component.spellState().error).toBeNull();
    expect(component.spellState().confirmation).toBeNull();
  });

  it('does not activate an old resource effect after logout', async () => {
    let finish!: (value: boolean) => void;
    const request = new Promise<boolean>((resolve) => {
      finish = resolve;
    });
    characterService.useResource.mockReturnValue(request);
    component.character.set(
      character({
        resources: [
          {
            id: 'rage',
            name: 'Rage',
            current: 2,
            max: 2,
            recovery: 'long-rest',
            activeEffect: { duration: 'until-next-turn-end' },
          },
        ],
      }),
    );
    battle.sortedCombatants.set([ally]);
    component.useResource('rage');
    component.logout();
    finish(true);
    await request;
    await Promise.resolve();
    expect(battle.addStatusEffect).not.toHaveBeenCalled();
    expect(component.resourceState().confirmation).toBeNull();
  });

  it('rejects a fixed resource cost above the remaining amount instead of discounting it', () => {
    component.character.set(
      character({
        resources: [
          {
            id: 'ki',
            name: 'Ki',
            current: 1,
            max: 3,
            spendAmount: 2,
            recovery: 'short-rest',
          },
        ],
      }),
    );
    component.session.update((state) => ({ ...state, loggedIn: true }));
    component.useResource('ki');
    expect(characterService.useResource).not.toHaveBeenCalled();
    expect(component.canUseResource(component.characterResources()[0])).toBe(false);
  });

  it('shows import persistence errors on the login screen', async () => {
    parser.parseCharacter.mockReturnValue(character());
    characterService.saveCharacter.mockRejectedValue(new Error('save failed'));
    class FakeFileReader {
      onload: ((event: { target: { result: string } }) => void) | null = null;
      readAsText(): void {
        this.onload?.({ target: { result: '{}' } });
      }
    }
    vi.stubGlobal('FileReader', FakeFileReader);
    component.onFileSelected({
      target: { files: [new File(['{}'], 'aria.json')] },
    } as unknown as Event);
    await vi.waitFor(() => expect(component.sheet().error).not.toBeNull());
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain(
      component.sheet().error,
    );
    expect(component.session().loggedIn).toBe(false);
  });

  it('ignores an upload which finishes reading after the component is destroyed', () => {
    let finish!: () => void;
    class FakeFileReader {
      onload: ((event: { target: { result: string } }) => void) | null = null;
      readAsText(): void {
        finish = () => this.onload?.({ target: { result: '{}' } });
      }
    }
    vi.stubGlobal('FileReader', FakeFileReader);
    component.onFileSelected({
      target: { files: [new File(['{}'], 'aria.json')] },
    } as unknown as Event);
    fixture.destroy();
    finish();
    expect(parser.parseCharacter).not.toHaveBeenCalled();
    expect(characterService.saveCharacter).not.toHaveBeenCalled();
  });
});
