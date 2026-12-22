import { html, LitElement, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { customElement, property, state } from 'lit/decorators.js';
import { version } from '../package.json';
import { actionHandler } from './action-handler';
import { CARD_TAG, EDITOR_TAG } from './card-tags';
import { deepEqual } from './deep-equal';
import { localize } from './localize/localize';
import { DefaultConfig, DefaultItem, PresetList, PresetObject } from './presets';
import { styles } from './styles';
import type { ArrowStates, BarSettings, EntitySettings, PDCConfig } from './types';
import {
  type ActionConfigParams,
  type ActionHandlerEvent,
  formatNumber,
  type HomeAssistant,
  handleAction,
  hasAction,
  type LovelaceCard,
  type LovelaceCardConfig,
  type LovelaceGridOptions,
  registerCustomCard,
} from './utils';
import { isLegacyColorConfig, resolveColor, roundForCompare, toRules } from './utils/color-rules';
import { computeCssColor } from './utils/compute-color';
import { baseUnit, getState, getUnit, getValue, unitFactor } from './utils/entity-value';
import { migrateCenter } from './utils/migrate-center';
import './editor/editor';

console.info(
  `%c POWER-DISTRIBUTION-CARD %c ${version} `,
  `font-weight: 500; color: black; background:#f6aa1c;`,
  `font-weight: 500; color: #f6aa1c; background: #220901;`,
);

registerCustomCard(CARD_TAG, 'Power Distribution Card', localize('common.description'));

@customElement(CARD_TAG)
export class PowerDistributionCard extends LitElement {
  static styles = styles;

  /**
   * Function for creating the editor for the power-distribution-card
   */
  public static getConfigElement(): HTMLElement {
    return document.createElement(EDITOR_TAG);
  }

  /**
   * Returns a mock config for preview in the card picker
   */
  public static getStubConfig(): Record<string, unknown> {
    return {
      title: 'Title',
      entities: [],
      center: {
        type: 'bars',
        bars: [
          { preset: 'autarky', name: localize('editor.settings.autarky') },
          { preset: 'ratio', name: localize('editor.settings.ratio') },
        ],
      },
    };
  }

  /**
   * Size in the grid of the sections view.
   * Height follows the content (entity rows + bars), so it is not user-resizable.
   * Below ~400px the card switches to its narrow layout, so half a section still fits.
   */
  public getGridOptions(): LovelaceGridOptions {
    return {
      columns: 12,
      rows: 'auto',
      min_columns: 6,
    };
  }

  /**
   * Height estimate for the masonry view, in units of 50px.
   */
  public getCardSize(): number {
    const itemRows = Math.max(1, Math.ceil((this._config?.entities?.length ?? 0) / 2));
    const title = this._config?.title ? 1 : 0;
    return title + Math.ceil(itemRows * 1.7);
  }

  @property({ attribute: false }) public hass!: HomeAssistant;

  @state() private _config!: PDCConfig;

  @state() private _card?: LovelaceCard;

  private _cardConfig?: LovelaceCardConfig;

  // Waits for the next frame, as the narrow layout changes the height of the observed card
  private _resizeObserver = new ResizeObserver(() =>
    requestAnimationFrame(() => {
      const width = this.offsetWidth;
      // 0 while the card is hidden or removed
      if (width) this.toggleAttribute('narrow', width < 400);
    }),
  );

  public connectedCallback(): void {
    super.connectedCallback();
    this._resizeObserver.observe(this);
  }

  public disconnectedCallback(): void {
    super.disconnectedCallback();
    this._resizeObserver.disconnect();
  }

  /**
   * Configuring all the passed Settings and Changing it to a more usefull Internal one.
   * @param config The Config Object configured via YAML
   */
  public setConfig(config: PDCConfig): void {
    // Home Assistant shows errors thrown here on an error card
    if (!Array.isArray(config.entities)) throw new Error('You need to define a list of entities');

    this._config = {
      ...DefaultConfig,
      ...config,
      center: migrateCenter(config.center ?? DefaultConfig.center),
      // Applying Defaults depending on preset
      entities: config.entities.map((item) =>
        item.preset && PresetList.includes(item.preset)
          ? { ...DefaultItem, ...PresetObject[item.preset], ...item }
          : item,
      ),
    };
  }

  protected willUpdate(changedProps: PropertyValues): void {
    if (changedProps.has('_config')) this._updateCenterCard();
    if (changedProps.has('hass') && this._card) this._card.hass = this.hass;
  }

  private _formatValue(value: number, entity: string, decimals?: number): string {
    const configured = Number(decimals ?? this.hass.entities[entity]?.display_precision ?? 2);
    // Intl.NumberFormat throws outside of this range
    const precision = Math.min(Math.max(configured || 0, 0), 20);
    const factor = 10 ** precision;
    // + 0 turns -0 into 0
    const rounded = Math.round(value * factor) / factor + 0;
    return formatNumber(rounded, this.hass.locale, { maximumFractionDigits: precision });
  }

  /** The state of an entity in its own unit, e.g. "1.5 kWh", or nothing for offline sensors */
  private _formatState(entity: string, value: number, decimals?: number): string {
    if (Number.isNaN(value)) return '';
    return `${this._formatValue(value, entity, decimals)}${getUnit(this.hass, { entity }) ?? ''}`;
  }

  /**
   * This is the main rendering function for this card
   * @returns html for the power-distribution-card
   */
  protected render(): TemplateResult | typeof nothing {
    if (!this.hass || !this._config) return nothing;

    const left_panel: TemplateResult[] = [];
    const right_panel: TemplateResult[] = [];

    let consumption = 0;
    let production = 0;

    this._config.entities.forEach((item, index) => {
      const value = getValue(this.hass, item);

      if (!item.calc_excluded) {
        if (item.producer && value > 0) production += value;
        if (item.consumer && value < 0) consumption -= value;
      }

      //Sorting the Items to either side
      const isLeft = index % 2 === 0;
      (isLeft ? left_panel : right_panel).push(this._renderItem(value, item, isLeft));
    });

    return html`
      <ha-card .header=${this._config.title}>
        <div class="card-content">
          <div id="left-panel">${left_panel}</div>
          <div id="center-panel">${this._renderCenter(consumption, production)}</div>
          <div id="right-panel">${right_panel}</div>
        </div>
      </ha-card>`;
  }

  private _renderCenter(consumption: number, production: number) {
    const { type, bars } = this._config.center;
    switch (type) {
      case 'card':
        return this._card;
      case 'bars':
        return bars?.map((bar) => this._renderBar(bar, consumption, production));
      default:
        return nothing;
    }
  }

  private _handleAction(ev: ActionHandlerEvent): void {
    if (this.hass && this._config && ev.detail.action) {
      const { entity, tap_action, double_tap_action } = ev.currentTarget as HTMLElement & ActionConfigParams;
      handleAction(this, this.hass, { entity, tap_action, double_tap_action }, ev.detail.action);
    }
  }

  /**
   * Creating a Item Element
   * @param value The signed value of the item in its base unit
   * @param item The EntitySettings Object of the Item
   * @param isLeft The side the item is on. This is needed for the Arrow Directions.
   * @returns Html for a single Item
   */
  private _renderItem(value: number, item: EntitySettings, isLeft: boolean): TemplateResult {
    //Placeholder item
    if (!item.entity) {
      return html`<item class="placeholder"></item>`;
    }

    const [scaledValue, unit] = this._scaleToDisplayUnit(value, item);
    const displayValue = item.display_abs ? Math.abs(scaledValue) : scaledValue;
    // The arrow and the legacy colors follow the sign of this value
    const flow = item.invert_arrow ? -scaledValue : scaledValue;
    // E.g. offline sensors
    const isInvalid = Number.isNaN(value);

    const direction = value === 0 || isInvalid ? 'none' : flow > 0 === isLeft ? 'right' : 'left';
    const iconColor = this._itemColor(item, 'icon_color', value, flow);
    const arrowColor = this._itemColor(item, 'arrow_color', value, flow);

    const secondaryInfo = this._secondaryInfo(item);
    const replaceName = item.secondary_info_replace_name;
    const showBuySell = item.preset === 'grid' && (item.grid_buy_entity || item.grid_sell_entity);

    return html`
      <item
        .entity=${item.entity}
        .tap_action=${item.tap_action}
        .double_tap_action=${item.double_tap_action}
        @action=${this._handleAction}
        .actionHandler=${actionHandler({ hasDoubleClick: hasAction(item.double_tap_action) })}
      >
        <badge>
          <icon>
            <ha-icon icon="${this._itemIcon(item)}" style="${iconColor ? `color:${iconColor};` : ''}"></ha-icon>
            ${secondaryInfo && !replaceName ? html`<p class="secondary">${secondaryInfo}</p>` : nothing}
          </icon>
          ${
            showBuySell
              ? this._renderBuySell(item)
              : html`<p class="subtitle">${(replaceName && secondaryInfo) || item.name}</p>`
          }
        </badge>
        <value>
          <p>${isInvalid ? nothing : `${this._formatValue(displayValue, item.entity, item.decimals)} ${unit}`}</p>
          ${item.hide_arrows ? nothing : this._renderArrow(direction, arrowColor)}
        </value>
      </item>
    `;
  }

  /** Converts a value from its base unit to `unit_of_display` */
  private _scaleToDisplayUnit(value: number, item: EntitySettings): [number, string] {
    const unit = item.unit_of_display || 'W';
    if (unit !== 'adaptive') return [value / unitFactor(unit), unit];

    const base = baseUnit(getUnit(this.hass, item) ?? 'W');
    return Math.abs(value) > 999 ? [value / 1000, `k${base}`] : [value, base];
  }

  private _secondaryInfo(item: EntitySettings): string | undefined {
    const { secondary_info_entity: entity, secondary_info_attribute: attribute } = item;
    if (!entity) return undefined;

    const state = String(getState(this.hass, entity, attribute) ?? '').trim();
    if (!state) return undefined;

    // Unlike parseFloat, Number doesn't read times and dates like 12:30 as numbers
    const value = Number(state);
    return attribute || Number.isNaN(value) ? state : this._formatState(entity, value, item.secondary_info_decimals);
  }

  /** The configured icon or the charge level of the battery preset */
  private _itemIcon(item: EntitySettings): string | undefined {
    if (item.preset !== 'battery' || !item.battery_percentage_entity) return item.icon;

    const charge = Number(getState(this.hass, item.battery_percentage_entity));
    if (Number.isNaN(charge)) return item.icon;
    // mdi:battery-100 and -0 don't exist thats why we have to handle it seperately
    if (charge < 5) return 'mdi:battery-outline';
    if (charge < 95) return `mdi:battery-${(charge / 10).toFixed(0)}0`;
    return 'mdi:battery';
  }

  /** Grid import and export, shown instead of the name */
  private _renderBuySell(item: EntitySettings): TemplateResult {
    const line = (label: string, className: string, entity?: string) =>
      entity
        ? html`<div class="${className}">
            ${label}: ${this._formatState(entity, Number(getState(this.hass, entity)), item.decimals)}
          </div>`
        : nothing;

    return html`
      <div class="buy-sell">
        ${line('B', 'grid-buy', item.grid_buy_entity)}
        ${line('S', 'grid-sell', item.grid_sell_entity)}
      </div>
    `;
  }

  /**
   * Resolves a value dependent color config to a CSS color
   * @param value Signed value in the base unit, compared by the rule list
   * @param flow Signed value in the unit of display, compared to color_threshold by the legacy format
   */
  private _itemColor(
    item: EntitySettings,
    key: 'icon_color' | 'arrow_color',
    value: number,
    flow: number,
  ): string | undefined {
    const config = item[key];
    let compared: unknown;
    if (item[`secondary_info_${key}`] && item.secondary_info_entity) {
      compared = getState(this.hass, item.secondary_info_entity, item.secondary_info_attribute);
    } else if (isLegacyColorConfig(config)) {
      compared = flow;
    } else {
      compared = roundForCompare(item.invert_arrow ? -value : value);
    }
    const color = resolveColor(toRules(config, item.color_threshold || 0), compared);
    return color && computeCssColor(color);
  }

  /**
   * Render function for Generating Arrows (CSS Only)
   * @param direction One of three Options: none, right, left
   */
  private _renderArrow(direction: ArrowStates, color?: string): TemplateResult {
    if (direction === 'none') {
      return html` <div class="blank" style="${color ? `background-color:${color};` : ''}"></div> `;
    }
    const { animation } = this._config;
    const delays = animation === 'flash' ? ['', 'delay-1', 'delay-2', ''] : ['', '', '', ''];
    return html`
      <div class="arrow-container ${direction}">
        ${delays.map(
          (delay) => html`<div class="arrow ${animation} ${delay}" style="border-left-color: ${color};"></div>`,
        )}
      </div>
    `;
  }

  /** The value of a bar in its base unit: its entity or a percentage calculated from the items */
  private _barValue(bar: BarSettings, consumption: number, production: number): number {
    const percentage = (part: number, total: number) =>
      total === 0 ? 0 : Math.min(Math.round((part * 100) / total), 100);

    if (!bar.entity) {
      if (bar.preset === 'autarky') return percentage(production, consumption);
      if (bar.preset === 'ratio') return percentage(consumption, production);
    }
    return getValue(this.hass, bar);
  }

  /**
   * Render function for the bars in the center, e.g. Autarky and Ratio
   * @param consumption the total home consumption
   * @param production the total home production
   */
  private _renderBar(bar: BarSettings, consumption: number, production: number): TemplateResult {
    const lower = bar.lower_bound ?? 0;
    const upper = bar.upper_bound ?? 100;
    const value = this._barValue(bar, consumption, production);
    // NaN for offline sensors
    const fill = ((value - lower) / (upper - lower)) * 100 || 0;
    const height = Math.min(Math.max(fill, 0), 100);

    const unit = getUnit(this.hass, bar) ?? '%';
    const label = this._formatValue(value / unitFactor(unit), bar.entity ?? '', unit === '%' ? 0 : undefined);

    return html`
      <div
        class="bar-element"
        .entity=${bar.entity}
        .tap_action=${bar.tap_action}
        .double_tap_action=${bar.double_tap_action}
        @action=${this._handleAction}
        .actionHandler=${actionHandler({ hasDoubleClick: hasAction(bar.double_tap_action) })}
        style="${bar.tap_action || bar.double_tap_action ? 'cursor: pointer;' : ''}"
      >
        <p class="bar-percentage">${Number.isNaN(value) ? nothing : `${label}${unit}`}</p>
        <div class="bar-wrapper" style="${bar.bar_bg_color ? `background-color:${computeCssColor(bar.bar_bg_color)};` : ''}">
          <bar style="height:${height}%; background-color:${bar.bar_color ? computeCssColor(bar.bar_color) : ''};"></bar>
        </div>
        <p>${bar.name || ''}</p>
      </div>
    `;
  }

  private _updateCenterCard(): void {
    const { type, card } = this._config.center;
    if (type !== 'card' || !card) {
      this._cardConfig = undefined;
      this._card = undefined;
    } else if (!deepEqual(this._cardConfig, card)) {
      this._cardConfig = card;
      this._loadCenterCard(card);
    }
  }

  private async _loadCenterCard(config: LovelaceCardConfig): Promise<void> {
    const helpers = await window.loadCardHelpers();
    // The config changed in the meantime
    if (this._cardConfig !== config) return;

    const card = helpers.createCardElement(config);
    if (this.hass) card.hass = this.hass;
    card.addEventListener(
      'll-rebuild',
      (ev) => {
        ev.stopPropagation();
        this._loadCenterCard(config);
      },
      { once: true },
    );
    this._card = card;
  }
}
