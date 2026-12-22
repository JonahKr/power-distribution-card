import { repository } from '../../package.json';
import type { GetEntitySuggestion } from './entity-suggestion';

export interface CustomCardEntry {
  type: string;
  name: string;
  description?: string;
  preview?: boolean;
  documentationURL?: string;
  /**
   * Opt-in for the card picker's "Community" suggestions (Home Assistant 2026.6+).
   * Ignored by older frontends. See
   * https://developers.home-assistant.io/blog/2026/05/27/custom-card-suggestions
   */
  getEntitySuggestion?: GetEntitySuggestion;
}

export function registerCustomCard(
  type: string,
  name: string,
  description: string,
  getEntitySuggestion?: GetEntitySuggestion,
): void {
  const windowWithCards = window as unknown as Window & {
    customCards: CustomCardEntry[];
  };

  windowWithCards.customCards = windowWithCards.customCards || [];

  windowWithCards.customCards.push({
    type,
    name,
    description,
    preview: true,
    documentationURL: `${repository.url}/readme.md`,
    getEntitySuggestion,
  });
}
