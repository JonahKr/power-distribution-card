import type { BarSettings, PDCConfig } from '../types';
import type { LovelaceCardConfig } from './hass-types/lovelace';

type Center = PDCConfig['center'];

/**
 * Migrates the old format, where `center.content` held either the bars or the card.
 * @returns The same object if there is nothing to migrate
 */
export function migrateCenter(center: Center): Center {
  if (!center || !('content' in center)) return center;

  const { content, ...rest } = center as Center & { content: unknown };
  switch (rest.type) {
    case 'bars':
      return { ...rest, bars: content as BarSettings[] };
    case 'card':
      return { ...rest, card: content as LovelaceCardConfig };
    default:
      return rest;
  }
}
