import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ITEM_RARITY } from '../../../core/constants/item-rarity.constants';
import { BattleService } from '../../../core/services/battle/battle.service';
import { InventoryService } from '../../../core/services/inventory/inventory.service';
import { LoggerService } from '../../../core/services/logger/logger.service';
import { ItemLibraryService } from '../item-library/services/item-library/item-library.service';
import { DmItemGrantComponent } from './dm-item-grant.component';

describe('DmItemGrantComponent', () => {
  let component: DmItemGrantComponent;
  let inventory: { giveItem: ReturnType<typeof vi.fn> };
  let library: { items: ReturnType<typeof signal> };

  beforeEach(() => {
    inventory = { giveItem: vi.fn().mockResolvedValue(undefined) };
    library = { items: signal([{ id: 'potion', name: 'Potion', description: 'Heals', rarity: ITEM_RARITY.RARE, defaultQuantity: 2, isStackable: true, isConsumable: true, effectFormula: '2d4+2', icon: '', createdAt: 0, lastUpdated: 0 }]) };
    TestBed.configureTestingModule({
      imports: [DmItemGrantComponent],
      providers: [
        { provide: BattleService, useValue: { playersInBattle: signal({}) } },
        { provide: InventoryService, useValue: inventory },
        { provide: LoggerService, useValue: { error: vi.fn() } },
        { provide: ItemLibraryService, useValue: library },
      ],
    });
    component = TestBed.createComponent(DmItemGrantComponent).componentInstance;
  });

  it('gives a normalized item and resets after success', async () => {
    component.selectedPlayerId.set('player_Aria');
    component.selectedItemId.set('potion');
    component.quantity.set(2);

    component.giveItem();

    await vi.waitFor(() =>
      expect(inventory.giveItem).toHaveBeenCalledWith('Aria', {
        name: 'Potion',
        description: 'Heals',
        effectFormula: '2d4+2',
        quantity: 2,
        rarity: ITEM_RARITY.RARE,
        isStackable: true,
        isConsumable: true,
        icon: '',
      }),
    );
    expect(component.selectedPlayerId()).toBeNull();
    expect(component.selectedItemId()).toBe('');
  });

  it('normalizes invalid quantities at the DOM boundary', () => {
    component.onQuantityInput({ target: { value: '-4' } } as unknown as Event);
    expect(component.quantity()).toBe(1);
  });

  it('grants a selected library item with its saved details', async () => {
    component.selectedPlayerId.set('player_Aria');
    component.selectedItemId.set('potion');
    component.quantity.set(1);

    component.giveItem();

    await vi.waitFor(() => expect(inventory.giveItem).toHaveBeenCalledWith('Aria', {
      name: 'Potion', description: 'Heals', effectFormula: '2d4+2', quantity: 1,
      rarity: ITEM_RARITY.RARE, isStackable: true, isConsumable: true, icon: '',
    }));
  });
});
