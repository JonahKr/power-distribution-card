import { PresetType } from './presets';
import { ActionConfig, LovelaceCard, LovelaceCardConfig } from './utils';
import type { ColorConfig } from './utils/color-rules';
import { NavigateOptions } from './utils/hass-types/navigate';

declare global {
  interface HASSDomEvents {
    "action": { action: string };
    "config-changed": { config: any };
    "hass-more-info": { entityId: string };
    "ll-custom": ActionConfig;
    "ll-rebuild": Record<string, unknown>;
    "ll-upgrade": Record<string, unknown>;
    "show-dialog": { dialogTag: string; dialogParams: unknown; dialogImport?: () => Promise<void>; addHistory?: boolean };
    "location-changed": NavigateOptions;
  }
}

export interface PDCConfig extends LovelaceCardConfig {
  title?: string;
  animation?: 'none' | 'flash' | 'slide';
  entities: EntitySettings[];
  center: center;
}

export interface EntitySettings extends presetFeatures {
  attribute?: string;
  arrow_color?: ColorConfig;
  calc_excluded?: boolean;
  consumer?: boolean;
  /** Only used by the legacy `{ bigger, equal, smaller }` color format */
  color_threshold?: number;
  decimals?: number;
  display_abs?: boolean;
  double_tap_action?: ActionConfig;
  entity?: string;
  hide_arrows?: boolean;
  icon?: string;
  icon_color?: ColorConfig;
  invert_value?: boolean;
  invert_arrow?: boolean;
  name?: string | undefined;
  preset?: PresetType;
  producer?: boolean;
  /** Compare `arrow_color` with the secondary info instead of the main value */
  secondary_info_arrow_color?: boolean;
  secondary_info_attribute?: string;
  secondary_info_decimals?: number;
  secondary_info_entity?: string;
  /** Compare `icon_color` with the secondary info instead of the main value */
  secondary_info_icon_color?: boolean;
  secondary_info_replace_name?: boolean;
  tap_action?: ActionConfig;
  threshold?: number;
  unit_of_display?: string;
  unit_of_measurement?: string;
}

export interface center {
  type: 'none' | 'card' | 'bars';
  bars?: BarSettings[];
  card?: LovelaceCardConfig;
}

export interface presetFeatures {
  battery_percentage_entity?: string;
  grid_sell_entity?: string;
  grid_buy_entity?: string;
}
export interface BarSettings {
  bar_color?: string;
  bar_bg_color?: string;
  entity?: string;
  invert_value?: boolean;
  lower_bound?: number;
  name?: string | undefined;
  preset?: 'autarky' | 'ratio' | '';
  tap_action?: ActionConfig;
  unit_of_measurement?: string;
  upper_bound?: number;
  double_tap_action?: ActionConfig;
}

export type ArrowStates = 'right' | 'left' | 'none';

export interface Target extends EventTarget {
  checked?: boolean;
  configValue?: string;
  i?: number;
  value?: string | EntitySettings[] | BarSettings[] | { bigger: string; equal: string; smaller: string };
}

export interface CustomValueEvent<T> extends Event {
  target: Target;
  // currentTarget?: {
  //   i?: number;
  //   value?: string;
  // };
  detail?: {
    value?: T;
  };
}

export interface EditorTarget extends EventTarget {
  value?: string;
  index?: number;
  checked?: boolean;
  configValue?: string;
  type?: HTMLInputElement['type'];
  config?: ActionConfig;
}

export interface HTMLElementValue extends HTMLElement {
  value: string;
}
export interface CardHelpers {
  createCardElement: (config: LovelaceCardConfig) => LovelaceCard;
}

declare global {
  interface Window {
    loadCardHelpers?: () => Promise<CardHelpers>;
    customCards: { type?: string; name?: string; description?: string; preview?: boolean }[];
    ResizeObserver: { new (callback: ResizeObserverCallback): ResizeObserver; prototype: ResizeObserver };
  }

  interface Element {
    offsetWidth: number;
  }
}

