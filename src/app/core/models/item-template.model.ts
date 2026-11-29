import { ItemRarity } from '../constants/item-rarity.constants';
import { GameEffectDefinition } from './game-effect.model';

export interface ItemTemplate {
  id: string;
  name: string;
  description: string;
  effectFormula: string;
  effects?: GameEffectDefinition[];
  defaultQuantity: number;
  rarity: ItemRarity;
  isStackable: boolean;
  isConsumable: boolean;
  icon: string;
  createdAt: number;
  lastUpdated: number;
}

export type ItemTemplateDraft = Omit<ItemTemplate, 'id' | 'createdAt' | 'lastUpdated'> & {
  id?: string;
};
