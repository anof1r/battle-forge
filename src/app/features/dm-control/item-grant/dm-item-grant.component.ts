import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
} from '@angular/core';
import { TranslocoPipe } from '@jsverse/transloco';
import { KeyValuePipe } from '@angular/common';
import { BattleService } from '../../../core/services/battle/battle.service';
import { InventoryService } from '../../../core/services/inventory/inventory.service';
import { LoggerService } from '../../../core/services/logger/logger.service';
import { ItemLibraryService } from '../item-library/services/item-library/item-library.service';

@Component({
  selector: 'app-dm-item-grant',
  standalone: true,
  imports: [KeyValuePipe, TranslocoPipe],
  templateUrl: './dm-item-grant.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DmItemGrantComponent {
  private readonly battleService = inject(BattleService);
  private readonly inventoryService = inject(InventoryService);
  private readonly logger = inject(LoggerService);
  private readonly itemLibrary = inject(ItemLibraryService);

  readonly players = this.battleService.playersInBattle;
  readonly selectedPlayerId = signal<string | null>(null);
  readonly items = this.itemLibrary.items;
  readonly selectedItemId = signal('');
  readonly quantity = signal(1);
  readonly saving = signal(false);

  onPlayerChange(event: Event): void {
    const select = event.target as HTMLSelectElement;
    this.selectedPlayerId.set(select.value || null);
  }

  onItemChange(event: Event): void {
    const itemId = (event.target as HTMLSelectElement).value;
    this.selectedItemId.set(itemId);
    const item = this.items().find((candidate) => candidate.id === itemId);
    if (item) this.quantity.set(item.defaultQuantity);
  }

  onQuantityInput(event: Event): void {
    const input = event.target as HTMLInputElement;
    const value = Number(input.value);
    this.quantity.set(Number.isFinite(value) && value > 0 ? Math.floor(value) : 1);
  }

  giveItem(): void {
    const playerId = this.selectedPlayerId();
    const item = this.items().find((candidate) => candidate.id === this.selectedItemId());
    const quantity = this.quantity();
    if (!playerId || !item || quantity < 1 || this.saving()) return;

    this.saving.set(true);
    this.inventoryService
      .giveItem(playerId.replace('player_', ''), {
        name: item.name,
        quantity,
        description: item.description,
        effectFormula: item.effectFormula,
        rarity: item.rarity,
        isStackable: item.isStackable,
        isConsumable: item.isConsumable,
        icon: item.icon,
      })
      .then(() => this.resetForm())
      .catch((error: unknown) => this.logger.error('DmItemGrantComponent.giveItem', error))
      .finally(() => this.saving.set(false));
  }

  private resetForm(): void {
    this.selectedPlayerId.set(null);
    this.selectedItemId.set('');
    this.quantity.set(1);
  }
}
