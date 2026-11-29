import { ItemRarity } from '../constants/item-rarity.constants';
import { GameEffectDefinition } from './game-effect.model';

export interface InventoryItem {
  id: string;
  name: string;
  description: string;
  effectFormula?: string;
  effects?: GameEffectDefinition[];
  quantity: number;
  isStackable: boolean;
  isConsumable: boolean;
  rarity?: ItemRarity;
  icon?: string;
}

export interface GiveItemInput {
  name: string;
  quantity: number;
  description?: string;
  rarity?: ItemRarity;
  effectFormula?: string;
  effects?: GameEffectDefinition[];
  isStackable?: boolean;
  isConsumable?: boolean;
  icon?: string;
}
