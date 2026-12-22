import { localize } from '../localize/localize';
import { type PresetType, StubConfig } from '../presets';
import type { HomeAssistant } from './ha/homeassistant';
import type { LovelaceCardConfig } from './ha/lovelace';

/**
 * A single entry offered to the user in the card picker's "Community" section.
 * See https://developers.home-assistant.io/blog/2026/05/27/custom-card-suggestions
 */
export interface EntitySuggestion {
  config: LovelaceCardConfig;
  label?: string;
}

export type GetEntitySuggestion = (
  hass: HomeAssistant,
  entityId: string,
) => EntitySuggestion | EntitySuggestion[] | null;

/**
 * Keywords mapped onto presets, checked against the entity id and the friendly name.
 * Ordered most specific first: a "solar battery" sensor should match `battery`,
 * and a "car charger" should not be swallowed by the generic `heating` match.
 * Words that are common in names of single devices (house, load, consumption, storage, utility)
 * are left out on purpose: a wrong guess is worse than letting the user choose.
 */
const PRESET_KEYWORDS: [PresetType, RegExp][] = [
  ['battery', /\b(battery|batterie|akku|speicher|bat|soc)\b/],
  ['car_charger', /\b(car|ev|wallbox|charger|ladepunkt|wallbe|charging)\b/],
  ['solar', /\b(solar|pv|photovoltaic|photovoltaik|inverter|wechselrichter)\b/],
  ['grid', /\b(grid|mains|netz|einspeisung|bezug)\b/],
  ['wind', /\b(wind|turbine)\b/],
  ['hydro', /\b(hydro|water\s?power|wasserkraft)\b/],
  ['pool', /\b(pool|swimming)\b/],
  ['heating', /\b(heating|heater|heizung|boiler|thermal|w(?:a|ae)rmepumpe|heatpump|heat\s?pump)\b/],
  ['home', /\bhome\b/],
];

/**
 * Guesses which preset fits an entity based on its id and friendly name.
 * Returns `undefined` when nothing matches, so the caller can offer a choice instead.
 */
function guessPreset(hass: HomeAssistant, entityId: string): PresetType | undefined {
  const friendlyName = hass.states[entityId]?.attributes?.friendly_name ?? '';
  // NFKD-fold diacritics (e.g. "ä" -> "a") so friendly names with real umlauts
  // match the same keywords as their ASCII-slugified entity_id counterparts.
  const haystack = `${entityId} ${friendlyName}`
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[._-]/g, ' ');

  return PRESET_KEYWORDS.find(([, pattern]) => pattern.test(haystack))?.[0];
}

/**
 * Wraps a single entity in the standard starting config. The picker only ever hands us one
 * entity, so the user is expected to add the remaining flows in the editor afterwards.
 */
function buildConfig(entityId: string, preset: PresetType): LovelaceCardConfig {
  return StubConfig([{ entity: entityId, preset }]);
}

/**
 * Offers the card in the picker for power sensors only.
 *
 * The card visualises power *flows* in watts, so anything that is not a power sensor
 * (energy meters in kWh, switches, lights, …) returns `null` to keep the picker clean.
 */
export function getEntitySuggestion(
  hass: HomeAssistant,
  entityId: string,
): EntitySuggestion | EntitySuggestion[] | null {
  const stateObj = hass.states[entityId];
  if (!stateObj || entityId.split('.')[0] !== 'sensor') return null;
  if (stateObj.attributes?.device_class !== 'power') return null;

  const preset = guessPreset(hass, entityId);
  if (preset) {
    return { config: buildConfig(entityId, preset) };
  }

  // Nothing recognisable in the name: let the user pick which side of the flow this is.
  return [
    { label: localize('suggestions.as_consumer'), config: buildConfig(entityId, 'consumer') },
    { label: localize('suggestions.as_producer'), config: buildConfig(entityId, 'producer') },
  ];
}
