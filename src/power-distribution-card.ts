import { type CSSResultGroup, html, LitElement, type PropertyValues, type TemplateResult } from 'lit';

import { customElement, property, state } from 'lit/decorators.js';
import { version } from '../package.json';
import { actionHandler } from './action-handler';
import { localize } from './localize/localize';
import { DefaultConfig, DefaultItem, PresetList, PresetObject } from './presets';
import { narrow_styles, styles } from './styles';
import type { ArrowStates, BarSettings, EntitySettings, PDCConfig } from './types';
import { createThing } from './utils';

import './editor/editor';

import { CARD_TAG, EDITOR_TAG } from './card-tags';
import { deepEqual } from './deep-equal';
import {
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
import { type ColorConfig, isLegacyColorConfig, resolveColor, roundForCompare, toRules } from './utils/color-rules';
import { computeCssColor } from './utils/compute-color';
import { debounce } from './utils/debounce';

console.info(
  `%c POWER-DISTRIBUTION-CARD %c ${version} `,
  `font-weight: 500; color: black; background:#f6aa1c;`,
  `font-weight: 500; color: #f6aa1c; background: #220901;`,
);

registerCustomCard(CARD_TAG, 'Power Distribution Card', localize('common.description'));

@customElement(CARD_TAG)
export class PowerDistributionCard extends LitElement {
  /**
   * Function for creating the editor for the power-distribution-card
   */
  public static async getConfigElement(): Promise<LitElement> {
    await import('./editor/editor');
    return document.createElement(EDITOR_TAG) as LitElement;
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

  private _resizeObserver?: ResizeObserver;
  @state() private _narrow = false;

  /**
   * Configuring all the passed Settings and Changing it to a more usefull Internal one.
   * @param config The Config Object configured via YAML
   */
  public async setConfig(config: PDCConfig): Promise<void> {
    //The Addition of the last object is needed to override the entities array for the preset settings
    const _config = Object.assign({}, DefaultConfig, config);

    // Migrate old format: center.content -> center.bars or center.card
    if (_config.center && 'content' in _config.center) {
      const oldContent = (_config.center as any).content;
      const { content: _removed, ..._centerWithoutContent } = _config.center as any;
      if (_config.center.type === 'bars') {
        _config.center = { ..._centerWithoutContent, bars: oldContent as BarSettings[] };
      } else if (_config.center.type === 'card') {
        _config.center = { ..._centerWithoutContent, card: oldContent as import('./utils').LovelaceCardConfig };
      } else {
        _config.center = _centerWithoutContent;
      }
    }

    // Applying Defaults depending on preset
    _config.entities = config.entities.map((item) => {
      if (item.preset && PresetList.includes(item.preset)) {
        return Object.assign({}, DefaultItem, PresetObject[item.preset], item);
      } else {
        return item;
      }
    });

    this._config = _config;
    // setConfig runs again after every change in the editor, after firstUpdated
    if (this.hass) this._inferEntityUnits();
  }

  /**
   * unit-of-measurement Auto Configuration from hass element
   */
  private _inferEntityUnits(): void {
    this._config.entities = this._config.entities.map((item) => {
      if (!item.entity || item.unit_of_measurement) return item;
      const hass_uom = this._state({ entity: item.entity, attribute: 'unit_of_measurement' }) as string;
      return { ...item, unit_of_measurement: hass_uom || 'W' };
    });
  }

  public firstUpdated(): void {
    const _config = this._config;

    this._inferEntityUnits();

    // Applying the same to bars
    if (_config.center.type === 'bars' && _config.center.bars) {
      const bars = _config.center.bars.map((item) => {
        if (item.unit_of_measurement) return item;

        let hass_uom = '%';
        if (item.entity) {
          hass_uom = this._state({ entity: item.entity, attribute: 'unit_of_measurement' }) as string;
        }
        return Object.assign({}, item, { unit_of_measurement: item.unit_of_measurement || hass_uom });
      });

      this._config.center = {
        ...this._config.center,
        bars: bars,
      };
    }

    //Resize Observer
    this._adjustWidth();
    this._attachObserver();
  }

  protected willUpdate(changedProps: PropertyValues): void {
    super.willUpdate(changedProps);
    if (changedProps.has('_config')) {
      this._updateCenterCard();
    }
  }

  protected updated(changedProps: PropertyValues): void {
    super.updated(changedProps);
    if (!this._card || (!changedProps.has('hass') && !changedProps.has('editMode') && !changedProps.has('_card'))) {
      return;
    }
    if (this.hass) {
      this._card.hass = this.hass;
    }
  }

  public static get styles(): CSSResultGroup {
    return styles;
  }

  public connectedCallback(): void {
    super.connectedCallback();
    this.updateComplete.then(() => this._attachObserver());
  }

  public disconnectedCallback(): void {
    if (this._resizeObserver) {
      this._resizeObserver.disconnect();
    }
  }

  private async _attachObserver(): Promise<void> {
    if (!this._resizeObserver) {
      this._resizeObserver = new ResizeObserver(debounce(() => this._adjustWidth(), 250, false));
    }
    const card = this.shadowRoot?.querySelector('ha-card');
    // If we show an error or warning there is no ha-card
    if (!card) return;
    this._resizeObserver.observe(card);
  }

  private _adjustWidth(): void {
    const card = this.shadowRoot?.querySelector('ha-card');
    if (!card) return;
    this._narrow = card.offsetWidth < 400;
  }

  private _formatValue(rawValue: number, entity?: string, decimals?: number): [string, number] {
    const precision = decimals != null ? decimals : entity ? (this.hass.entities[entity]?.display_precision ?? 2) : 2;
    const factor = 10 ** precision;
    const rounded = Math.round(rawValue * factor) / factor;
    return [formatNumber(rounded, this.hass.locale), rounded];
  }

  /**
   * Retrieving the sensor value of hass for a Item as a number
   * @param item a Settings object
   * @returns The current value from Homeassistant in Watts
   */
  private _val(item: EntitySettings | BarSettings): number {
    let modifier = item.invert_value ? -1 : 1;
    //Proper K Scaling e.g. 1kW = 1000W
    if (item.unit_of_measurement?.charAt(0) === 'k') modifier *= 1000;
    // If an entity exists, check if the attribute setting is entered -> value from attribute else value from entity
    let num = this._state(item as EntitySettings) as number;
    //Applying Threshold
    const threshold = (item as EntitySettings).threshold || null;
    num = threshold ? (Math.abs(num) < threshold ? 0 : num) : num;
    return num * modifier;
  }

  /**
   * Retrieving the raw state of an sensor/attribute
   * @param item A Settings object
   * @returns entitys/attributes state
   */
  private _state(item: EntitySettings): unknown {
    return item.entity && this.hass.states[item.entity]
      ? item.attribute
        ? this.hass.states[item.entity].attributes[item.attribute]
        : this.hass.states[item.entity].state
      : null;
  }

  /**
   * This is the main rendering function for this card
   * @returns html for the power-distribution-card
   */
  protected render(): TemplateResult {
    const left_panel: TemplateResult[] = [];
    const center_panel: (TemplateResult | LovelaceCard)[] = [];
    const right_panel: TemplateResult[] = [];

    let consumption = 0;
    let production = 0;

    this._config.entities.forEach((item, index) => {
      const value = this._val(item);

      if (!item.calc_excluded) {
        if (item.producer && value > 0) {
          production += value;
        }
        if (item.consumer && value < 0) {
          consumption -= value;
        }
      }

      const _item = this._render_item(value, item, index);
      //Sorting the Items to either side
      if (index % 2 === 0) left_panel.push(_item);
      else right_panel.push(_item);
    });

    //Populating the Center Panel
    const center = this._config.center;
    switch (center.type) {
      case 'none':
        break;
      case 'card':
        if (this._card) {
          center_panel.push(this._card);
        } else if (!center.card) {
          console.warn('NO CARD');
        }
        break;
      case 'bars':
        center_panel.push(this._render_bars(consumption, production));
        break;
    }

    return html` ${this._narrow ? narrow_styles : undefined}
      <ha-card .header=${this._config.title}>
        <div class="card-content">
          <div id="left-panel">${left_panel}</div>
          <div id="center-panel">${center_panel}</div>
          <div id="right-panel">${right_panel}</div>
        </div>
      </ha-card>`;
  }

  private _handleAction(ev: ActionHandlerEvent): void {
    if (this.hass && this._config && ev.detail.action) {
      handleAction(
        this,
        this.hass,
        {
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          entity: (ev.currentTarget as any).entity,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          tap_action: (ev.currentTarget as any).tap_action,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          double_tap_action: (ev.currentTarget as any).double_tap_action,
        },
        ev.detail.action,
      );
    }
  }

  /**
   * Creating a Item Element
   * @param value The Value of the Sensor
   * @param item The EntitySettings Object of the Item
   * @param index The index of the Item. This is needed for the Arrow Directions.
   * @returns Html for a single Item
   */
  private _render_item(value: number, item: EntitySettings, index: number): TemplateResult {
    //Placeholder item
    if (!item.entity) {
      return html`<item class="placeholder"></item>`;
    }
    let math_value = value;
    //Unit-Of-Display and Unit_of_measurement
    let unit_of_display = item.unit_of_display || 'W';
    const uod_split = unit_of_display.charAt(0);
    if (uod_split[0] === 'k') {
      math_value /= 1000;
    } else if (item.unit_of_display === 'adaptive') {
      //Using the uom suffix enables to adapt the initial unit to the automatic scaling naming
      let uom_suffix = 'W';
      if (item.unit_of_measurement) {
        uom_suffix =
          item.unit_of_measurement[0] === 'k' ? item.unit_of_measurement.substring(1) : item.unit_of_measurement;
      }
      if (Math.abs(math_value) > 999) {
        math_value /= 1000;
        unit_of_display = 'k' + uom_suffix;
      } else {
        unit_of_display = uom_suffix;
      }
    }

    // Arrow directions
    const state = item.invert_arrow ? math_value * -1 : math_value;

    // Toggle Absolute Values
    math_value = item.display_abs ? Math.abs(math_value) : math_value;

    // Decimal Precision
    const [formatValue, formatted_math_value] = this._formatValue(math_value, item.entity, item.decimals);

    //NaNFlag for Offline Sensors for example
    const NanFlag = isNaN(formatted_math_value);

    // Secondary info
    let secondary_info: string | undefined;
    if (item.secondary_info_entity) {
      if (item.secondary_info_attribute) {
        secondary_info =
          this._state({ entity: item.secondary_info_entity, attribute: item.secondary_info_attribute }) + '';
      } else {
        const siRaw = this._state({ entity: item.secondary_info_entity }) as string;

        if (isNaN(parseFloat(siRaw))) {
          secondary_info = String(siRaw);
        } else {
          secondary_info = `${this._formatValue(parseFloat(siRaw), item.secondary_info_entity, item.secondary_info_decimals)[0]}${this._state({ entity: item.secondary_info_entity, attribute: 'unit_of_measurement' }) || ''}`;
        }
      }
    }
    // Secondary info replace name
    let displayName = item.name;
    if (item.secondary_info_replace_name) {
      displayName = secondary_info;
      secondary_info = undefined;
    }

    //Preset Features
    // 1. Battery Icon
    let icon = item.icon;
    if (item.preset === 'battery' && item.battery_percentage_entity) {
      const bat_val = this._val({ entity: item.battery_percentage_entity });
      if (!isNaN(bat_val)) {
        icon = 'mdi:battery';
        // mdi:battery-100 and -0 don't exist thats why we have to handle it seperately
        if (bat_val < 5) {
          icon = 'mdi:battery-outline';
        } else if (bat_val < 95) {
          icon = 'mdi:battery-' + (bat_val / 10).toFixed(0) + '0';
        }
      }
    }
    // 2. Grid Buy-Sell
    let nameReplaceFlag = false;
    let grid_buy_sell = html``;
    if (item.preset === 'grid' && (item.grid_buy_entity || item.grid_sell_entity)) {
      nameReplaceFlag = true;

      const gridBuyValue = item.grid_buy_entity
        ? this._formatValue(this._val({ entity: item.grid_buy_entity }), item.grid_buy_entity, item.decimals)[0]
        : undefined;
      const gridSellValue = item.grid_sell_entity
        ? this._formatValue(this._val({ entity: item.grid_sell_entity }), item.grid_sell_entity, item.decimals)[0]
        : undefined;

      grid_buy_sell = html`
        <div class="buy-sell">
          ${
            item.grid_buy_entity
              ? html`<div class="grid-buy">
                B:
                ${gridBuyValue}${
                  this._state({
                    entity: item.grid_buy_entity,
                    attribute: 'unit_of_measurement',
                  }) || undefined
                }
              </div>`
              : undefined
          }
          ${
            item.grid_sell_entity
              ? html`<div class="grid-sell">
                S:
                ${gridSellValue}${
                  this._state({
                    entity: item.grid_sell_entity,
                    attribute: 'unit_of_measurement',
                  }) || undefined
                }
              </div>`
              : undefined
          }
        </div>
      `;
    }

    // COLOR CHANGE
    // New format: base unit (e.g. W), independent of unit_of_display. Legacy format: unchanged behaviour.
    const color_value = roundForCompare(item.invert_arrow ? value * -1 : value);
    const colorFor = (key: 'icon_color' | 'arrow_color') =>
      item[`secondary_info_${key}`] && item.secondary_info_entity
        ? this._resolveColor(
            item,
            item[key],
            this._state({ entity: item.secondary_info_entity, attribute: item.secondary_info_attribute }),
          )
        : this._resolveColor(item, item[key], color_value, state);
    const icon_color = colorFor('icon_color');
    const arrow_color = colorFor('arrow_color');

    return html`
      <item
        .entity=${item.entity}
        .tap_action=${item.tap_action}
        .double_tap_action=${item.double_tap_action}
        @action=${this._handleAction}
        .actionHandler=${actionHandler({
          hasDoubleClick: hasAction(item.double_tap_action),
        })}
      >
        <badge>
          <icon>
            <ha-icon icon="${icon}" style="${icon_color ? `color:${icon_color};` : ''}"></ha-icon>
            ${secondary_info ? html`<p class="secondary">${secondary_info}</p>` : null}
          </icon>
          ${nameReplaceFlag ? grid_buy_sell : html`<p class="subtitle">${displayName}</p>`}
        </badge>
        <value>
          <p>${NanFlag ? `` : formatValue} ${NanFlag ? `` : unit_of_display}</p>
          ${
            !item.hide_arrows
              ? this._render_arrow(
                  //This takes the side the item is on (index even = left) into account for the arrows
                  value === 0 || NanFlag
                    ? 'none'
                    : index % 2 === 0
                      ? state > 0
                        ? 'right'
                        : 'left'
                      : state > 0
                        ? 'left'
                        : 'right',
                  arrow_color,
                )
              : html``
          }
        </value>
      </item>
    `;
  }

  /**
   * Resolves a value dependent color config to a CSS color
   * @param config Rule list or legacy `{ bigger, equal, smaller }` object
   * @param value Signed value in the base unit or the raw secondary info (used by the rule list)
   * @param legacyValue Signed value in the unit of display (used by the legacy format, compared to color_threshold)
   */
  private _resolveColor(
    item: EntitySettings,
    config: ColorConfig | undefined,
    value: unknown,
    legacyValue = value,
  ): string | undefined {
    const v = isLegacyColorConfig(config) ? legacyValue : value;
    const color = resolveColor(toRules(config, item.color_threshold || 0), v);
    return color && computeCssColor(color);
  }

  /**
   * Render function for Generating Arrows (CSS Only)
   * @param direction One of three Options: none, right, left
   * @param index To detect which side the item is on and adapt the direction accordingly
   */
  private _render_arrow(direction: ArrowStates, color?: string): TemplateResult {
    const a = this._config.animation;
    if (direction === 'none') {
      return html` <div class="blank" style="${color ? `background-color:${color};` : ''}"></div> `;
    } else {
      return html`
        <div class="arrow-container ${direction}">
          <div class="arrow ${a} " style="border-left-color: ${color};"></div>
          <div class="arrow ${a} ${a === 'flash' ? 'delay-1' : ''}" style="border-left-color: ${color};"></div>
          <div class="arrow ${a} ${a === 'flash' ? 'delay-2' : ''}" style="border-left-color: ${color};"></div>
          <div class="arrow ${a}" style="border-left-color: ${color};"></div>
        </div>
      `;
    }
  }

  /**
   * Render Support Function Calculating and Generating the Autarky and Ratio Bars
   * @param consumption the total home consumption
   * @param production the total home production
   * @returns html containing the bars as Template Results
   */
  private _render_bars(consumption: number, production: number): TemplateResult {
    const bars: TemplateResult[] = [];
    if (!this._config.center.bars || this._config.center.bars.length === 0) return html``;
    this._config.center.bars.forEach((element) => {
      let value = -1;

      switch (element.preset) {
        case 'autarky': //Autarky in Percent = Home Production(Solar, Battery)*100 / Home Consumption
          if (!element.entity)
            value = consumption !== 0 ? Math.min(Math.round((production * 100) / Math.abs(consumption)), 100) : 0;
          break;
        case 'ratio': //Ratio in Percent = Home Consumption / Home Production(Solar, Battery)*100
          if (!element.entity)
            value = production !== 0 ? Math.min(Math.round((Math.abs(consumption) * 100) / production), 100) : 0;
          break;
      }
      const rawValue = value < 0 ? parseInt(this._val(element).toFixed(0), 10) : value;
      const lb = element.lower_bound ?? 0;
      const ub = element.upper_bound ?? 100;
      const barHeight = Math.min(Math.max(((rawValue - lb) / (ub - lb)) * 100, 0), 100);
      bars.push(html`
        <div
          class="bar-element"
          .entity=${element.entity}
          .tap_action=${element.tap_action}
          .double_tap_action=${element.double_tap_action}
          @action=${this._handleAction}
          .actionHandler=${actionHandler({
            hasDoubleClick: hasAction(element.double_tap_action),
          })}
          style="${element.tap_action || element.double_tap_action ? 'cursor: pointer;' : ''}"
        >
          <p class="bar-percentage">${Math.round(barHeight)}${element.unit_of_measurement || '%'}</p>
          <div class="bar-wrapper" style="${element.bar_bg_color ? `background-color:${computeCssColor(element.bar_bg_color)};` : ''}">
            <bar style="height:${barHeight}%; background-color:${element.bar_color ? computeCssColor(element.bar_color) : ''};" />
          </div>
          <p>${element.name || ''}</p>
        </div>
      `);
    });
    return html`${bars}`;
  }

  private _updateCenterCard(): void {
    const center = this._config?.center;
    if (center?.type !== 'card' || !center.card) {
      this._cardConfig = undefined;
      this._card = undefined;
      return;
    }

    if (this._card && this._cardConfig && deepEqual(this._cardConfig, center.card)) {
      return;
    }

    const cardConfig = center.card;
    this._cardConfig = cardConfig;
    this._createCardElement(cardConfig).then((element) => {
      if (this._cardConfig === cardConfig) {
        this._card = element;
      }
    });
  }

  private async _createCardElement(cardConfig: LovelaceCardConfig): Promise<LovelaceCard> {
    let element: LovelaceCard;
    if (window.loadCardHelpers) {
      const helpers = await window.loadCardHelpers();
      element = helpers.createCardElement(cardConfig);
    } else {
      element = createThing(cardConfig) as LovelaceCard;
    }
    if (this.hass) {
      element.hass = this.hass;
    }
    element.addEventListener(
      'll-rebuild',
      (ev) => {
        ev.stopPropagation();
        this._rebuildCard(element, cardConfig);
      },
      { once: true },
    );
    return element;
  }

  private async _rebuildCard(cardElToReplace: LovelaceCard, config: LovelaceCardConfig): Promise<void> {
    const newCardEl = await this._createCardElement(config);
    if (this._cardConfig !== config) {
      return;
    }
    if (cardElToReplace.parentElement) {
      cardElToReplace.parentElement.replaceChild(newCardEl, cardElToReplace);
    }
    if (this._card === cardElToReplace) {
      this._card = newCardEl;
    }
  }
}
