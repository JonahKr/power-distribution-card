export { createThing } from './create-thing';
export * from './custom-cards';
export type { ActionConfig } from './ha/action';
export * from './ha/action_handler';
export { fireEvent, type HASSDomEvent } from './ha/fire_event';
export { formatNumber } from './ha/format-number';
export * from './ha/handle-action';
export * from './ha/has-action';
export * from './ha/homeassistant';
export * from './ha/lovelace';

export function fireCustomEvent<T>(node: HTMLElement | Window, type: string, detail: T): void {
  const event = new CustomEvent(type, { bubbles: false, composed: false, detail: detail });
  node.dispatchEvent(event);
}
