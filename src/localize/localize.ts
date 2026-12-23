import type { HaFormSchema } from '../editor/ha-form';
import * as de from './languages/de.json';
import * as en from './languages/en.json';
import * as eu from './languages/eu.json';
import * as sk from './languages/sk.json';

const languages = {
  en,
  de,
  sk,
  eu,
};

const lookup = (language, key: string): string => key.split('.').reduce((o, i) => o?.[i], language);

/**
 * Translating Strings to different languages.
 * Thanks to custom-cards/spotify-card
 * @param key The Section-Key Pair
 */
export function localize(key: string, capitalized = false): string {
  const lang = (localStorage.getItem('selectedLanguage') || navigator.language.split('-')[0] || 'en')
    .replace(/['"]+/g, '')
    .replace('-', '_');

  const translated = lookup(languages[lang], key) ?? lookup(languages.en, key);
  return capitalized ? capitalizeFirstLetter(translated) : translated;
}

function capitalizeFirstLetter(string: string) {
  if (!string) return '';
  return string.charAt(0).toUpperCase() + string.slice(1);
}

export function computeLabel(schema: HaFormSchema) {
  return `${localize(`editor.settings.${schema.name}`)} ${!schema.required ? `(${localize('editor.optional')})` : ''}`;
}
