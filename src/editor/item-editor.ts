import { mdiArrowRight, mdiPaletteOutline } from '@mdi/js';
import { type CSSResult, css, html, LitElement, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import { COLOR_RULES_EDITOR_TAG, ITEM_EDITOR_TAG } from '../card-tags';
import { localize } from '../localize/localize';
import { PresetList } from '../presets';
import type { EntitySettings } from '../types';
import { fireCustomEvent, type HomeAssistant } from '../utils';
import { type ColorRule, isLegacyColorConfig, normalizeExact, roundForCompare, toRules } from '../utils/color-rules';
import { baseUnit, getState, getUnit, getValue, unitFactor } from '../utils/entity-value';
import type { HaFormCondition, HaFormSchema } from './ha-form';
import './color-rules-editor';

type ColorKey = 'icon_color' | 'arrow_color';

// Conditional fields (HA 2026.8+). Older versions ignore `visible` and show every field.
const HAS_ENTITY: HaFormCondition = { field: 'entity', operator: 'exists' };
const HAS_SECONDARY_ENTITY: HaFormCondition = { field: 'secondary_info_entity', operator: 'exists' };

const BASE_SCHEMA: HaFormSchema[] = [
  {
    name: 'general',
    type: 'expandable',
    flatten: true,
    expanded: true,
    title: localize('editor.settings.general_settings', true),
    icon: 'mdi:text',
    schema: [
      {
        name: 'entity',
        selector: { entity: { domain: 'sensor' } },
      },
      {
        type: 'grid',
        name: '',
        schema: [
          { name: 'name', selector: { text: {} } },
          { name: 'icon', selector: { icon: {} } },
          { name: 'attribute', selector: { attribute: {} }, context: { filter_entity: 'entity' }, visible: HAS_ENTITY },
          { name: 'preset', selector: { select: { options: [...PresetList], mode: 'dropdown' } } },
        ],
      },
    ],
  },
  {
    name: 'Value Settings',
    type: 'expandable',
    flatten: true,
    title: `${localize('editor.settings.value', true)} ${localize('editor.settings.settings', true)}`,
    icon: 'mdi:numeric',
    schema: [
      {
        type: 'grid',
        name: '',
        schema: [
          { name: 'unit_of_display', selector: { text: {} } },
          { name: 'decimals', selector: { number: { step: 1 } } },
          { name: 'invert_value', type: 'boolean' },
          { name: 'display_abs', type: 'boolean' },
          { name: 'hide_arrows', type: 'boolean' },
          { name: 'calc_excluded', type: 'boolean' },
          { name: 'threshold', selector: { number: {} } },
        ],
      },
    ],
  },
  {
    name: 'Secondary Info',
    type: 'expandable',
    flatten: true,
    title: localize('editor.settings.secondary_info', true),
    icon: 'mdi:attachment-plus',
    schema: [
      // Any domain, e.g. a binary_sensor to color by
      { name: 'secondary_info_entity', selector: { entity: {} } },
      {
        name: 'secondary_info_attribute',
        selector: { attribute: {} },
        context: { filter_entity: 'secondary_info_entity' },
        visible: HAS_SECONDARY_ENTITY,
      },
      // Decimals only apply to the entity state, not to an attribute value
      {
        name: 'secondary_info_decimals',
        selector: { number: { step: 1 } },
        visible: [HAS_SECONDARY_ENTITY, { field: 'secondary_info_attribute', operator: 'not_exists' }],
      },
      { name: 'secondary_info_replace_name', type: 'boolean', visible: HAS_SECONDARY_ENTITY },
    ],
  },
  {
    name: 'Action Settings',
    type: 'expandable',
    flatten: true,
    title: localize('editor.settings.action_settings', true),
    icon: 'mdi:gesture-tap',
    schema: [
      {
        type: 'grid',
        name: '',
        schema: [
          {
            name: 'tap_action',
            selector: { ui_action: {} },
          },
          {
            name: 'double_tap_action',
            selector: { ui_action: {} },
          },
        ],
      },
    ],
  },
];

const PRESET_LABEL_MAP: Record<string, string> = {
  battery_percentage_entity: 'battery_percentage',
  grid_buy_entity: 'grid_buy',
  grid_sell_entity: 'grid_sell',
  secondary_info_decimals: 'decimals',
};

/** Edits a single item. Fires `item-changed` with the new settings. */
export class ItemEditor extends LitElement {
  @property({ attribute: false }) config?: EntitySettings;

  @property({ attribute: false }) hass?: HomeAssistant;

  private get _schema(): HaFormSchema[] {
    const preset = this.config?.preset;
    const presetFields: HaFormSchema[] =
      preset === 'battery'
        ? [{ name: 'battery_percentage_entity', selector: { entity: {} } }]
        : preset === 'grid'
          ? [
              { name: 'grid_buy_entity', selector: { entity: {} } },
              { name: 'grid_sell_entity', selector: { entity: {} } },
            ]
          : [];

    if (presetFields.length === 0) return BASE_SCHEMA;

    const presetSection: HaFormSchema = {
      name: 'preset_section',
      type: 'expandable',
      flatten: true,
      title: localize('editor.settings.preset_settings', true),
      icon: 'mdi:shape',
      schema: presetFields,
    };
    return [BASE_SCHEMA[0], presetSection, ...BASE_SCHEMA.slice(1)];
  }

  private _computeLabel = (schema: HaFormSchema) => {
    const key = PRESET_LABEL_MAP[schema.name] ?? schema.name;
    return `${localize(`editor.settings.${key}`)} ${!schema.required ? `(${localize('editor.optional')})` : ''}`;
  };

  protected render() {
    // If its a placeholder, don't render anything
    if (!this.hass || !this.config || this.config.preset === 'placeholder') {
      return nothing;
    }

    return html`
      <ha-form
        .hass=${this.hass}
        .data=${this.config}
        .schema=${this._schema}
        .computeLabel=${this._computeLabel}
        @value-changed=${this._formValueChanged}
      ></ha-form>
      ${this._renderColorSettings()}
    `;
  }

  private _usesSecondaryInfo(config: EntitySettings, key: ColorKey): boolean {
    return !!config[`secondary_info_${key}`] && !!config.secondary_info_entity;
  }

  /**
   * Unit and values the colors compare against, mirroring the card: the raw secondary info or the main value in the
   * base unit (k prefix removed, kW values scaled to W), invert_value, threshold and invert_arrow applied.
   */
  private _colorValues(
    config: EntitySettings,
    key: ColorKey,
  ): { unit: string; compared?: number | string; shown?: number } {
    const hass = this.hass as HomeAssistant;

    if (this._usesSecondaryInfo(config, key)) {
      const { secondary_info_entity: entity, secondary_info_attribute: attribute } = config;
      return {
        unit: (!attribute && getUnit(hass, { entity })) || '',
        compared: normalizeExact(getState(hass, entity, attribute)),
      };
    }

    const unit = baseUnit(getUnit(hass, config) ?? 'W');
    const value = getValue(hass, config);
    if (!hass.states[config.entity || ''] || Number.isNaN(value)) return { unit };

    const compared = roundForCompare(config.invert_arrow ? -value : value);
    // The card shows absolute values by default for items with a preset
    const shown = roundForCompare((config.display_abs ?? !!config.preset) ? Math.abs(value) : value);
    return { unit, compared, shown };
  }

  /** Rules for the editor; legacy configs are converted (for the main value, their threshold is in the unit of display). */
  private _rulesFor(config: EntitySettings, key: ColorKey): ColorRule[] {
    const factor = this._usesSecondaryInfo(config, key) ? 1 : unitFactor(config.unit_of_display);
    return toRules(config[key], roundForCompare((config.color_threshold || 0) * factor));
  }

  /**
   * Color settings live outside of ha-form, as ha-form has no inline editor for lists of color rules.
   * Legacy `{ bigger, equal, smaller }` configs are shown as rules and only rewritten once edited.
   */
  private _renderColorSettings() {
    const config = this.config;
    if (!config) return nothing;

    const colorEditor = (key: ColorKey, iconPath: string, copyRules?: ColorRule[]) => {
      const { unit, compared, shown } = this._colorValues(config, key);
      return staticHtml`
        <${unsafeStatic(COLOR_RULES_EDITOR_TAG)}
          class="color-rules"
          .hass=${this.hass}
          .header=${localize(`editor.settings.${key}`)}
          .iconPath=${iconPath}
          .rules=${this._rulesFor(config, key)}
          .unit=${unit}
          .currentValue=${compared}
          .shownValue=${shown}
          .legacy=${isLegacyColorConfig(config[key])}
          .copyRules=${copyRules}
          @rules-changed=${(ev: CustomEvent<ColorRule[] | undefined>) => this._colorChanged(key, ev.detail)}
        >${
          // Shown once there is a secondary info
          config.secondary_info_entity
            ? html`<ha-form
              .hass=${this.hass}
              .data=${config}
              .schema=${[{ name: `secondary_info_${key}`, type: 'boolean' }]}
              .computeLabel=${({ name }: HaFormSchema) => localize(`editor.settings.${name}`)}
              @value-changed=${this._formValueChanged}
            ></ha-form>`
            : nothing
        }</${unsafeStatic(COLOR_RULES_EDITOR_TAG)}>`;
    };

    return html`
      ${colorEditor('icon_color', mdiPaletteOutline)}
      ${colorEditor(
        'arrow_color',
        mdiArrowRight,
        // The same rules only make sense for the same value
        this._usesSecondaryInfo(config, 'icon_color') === this._usesSecondaryInfo(config, 'arrow_color')
          ? this._rulesFor(config, 'icon_color')
          : undefined,
      )}
    `;
  }

  private _formValueChanged(ev: CustomEvent): void {
    ev.stopPropagation();
    if (!this.config || !this.hass) return;

    fireCustomEvent<EntitySettings>(this, 'item-changed', ev.detail.value);
  }

  private _colorChanged(key: ColorKey, rules: ColorRule[] | undefined): void {
    if (!this.config || !this.hass) return;

    const config: EntitySettings = { ...this.config, [key]: rules };
    if (!rules) delete config[key];
    // color_threshold is only read by the legacy format
    if (!isLegacyColorConfig(config.icon_color) && !isLegacyColorConfig(config.arrow_color)) {
      delete config.color_threshold;
    }
    fireCustomEvent<EntitySettings>(this, 'item-changed', config);
  }

  static get styles(): CSSResult {
    return css`
      .color-rules {
        margin-top: 24px;
      }
    `;
  }
}

customElements.define(ITEM_EDITOR_TAG, ItemEditor);
