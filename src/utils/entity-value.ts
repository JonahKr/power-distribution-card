import type { EntitySettings } from '../types';
import type { HomeAssistant } from './ha/homeassistant';

type ValueSettings = Pick<
  EntitySettings,
  'entity' | 'attribute' | 'invert_value' | 'threshold' | 'unit_of_measurement'
>;

const isKilo = (unit?: string): boolean => unit?.charAt(0) === 'k';

/** The unit without its k prefix, e.g. kW -> W */
export const baseUnit = (unit: string): string => (isKilo(unit) ? unit.substring(1) : unit);

/** 1000 for units with a k prefix, otherwise 1 */
export const unitFactor = (unit?: string): number => (isKilo(unit) ? 1000 : 1);

/** Raw state of an entity or one of its attributes, null if the entity doesn't exist */
export function getState(hass: HomeAssistant, entity?: string, attribute?: string): unknown {
  const stateObj = entity ? hass.states[entity] : undefined;
  if (!stateObj) return null;
  return attribute ? stateObj.attributes[attribute] : stateObj.state;
}

/** The configured unit or the one Home Assistant reports for the entity */
export function getUnit(
  hass: HomeAssistant,
  { entity, unit_of_measurement }: Pick<EntitySettings, 'entity' | 'unit_of_measurement'>,
): string | undefined {
  return unit_of_measurement || (getState(hass, entity, 'unit_of_measurement') as string | undefined) || undefined;
}

/**
 * The signed value in the base unit (kW values are scaled to W), with threshold and invert_value applied.
 * NaN if the state isn't a number, 0 if the entity doesn't exist.
 */
export function getValue(hass: HomeAssistant, item: ValueSettings): number {
  const value = Number(getState(hass, item.entity, item.attribute));
  if (item.threshold && Math.abs(value) < item.threshold) return 0;
  return value * unitFactor(getUnit(hass, item)) * (item.invert_value ? -1 : 1);
}
