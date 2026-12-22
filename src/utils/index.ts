export { createThing } from './create-thing';
export * from './custom-cards';
export { getLovelace } from './get-lovelace';
export type { ActionConfig } from './hass-types/action';
export * from './hass-types/action_handler';
export * from './hass-types/event';
export { fireEvent } from './hass-types/fire_event';
export { applyPolyfills, formatNumber } from './hass-types/format-number';
export * from './hass-types/handle-action';
export * from './hass-types/has-action';
export * from './hass-types/homeassistant';
export * from './hass-types/lovelace';

export function fireCustomEvent<T>(node: HTMLElement | Window, type: string, detail: T): void {
  const event = new CustomEvent(type, { bubbles: false, composed: false, detail: detail });
  node.dispatchEvent(event);
}
