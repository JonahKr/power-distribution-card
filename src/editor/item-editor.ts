import { LitElement, html, css, CSSResult, nothing } from 'lit';
import { property } from 'lit/decorators.js';
import { COLOR_SEGMENTS_EDITOR_TAG, ITEM_EDITOR_TAG } from '../card-tags';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';

import { EntitySettings } from '../types';
import { localize } from '../localize/localize';
import { PresetList } from '../presets';
import { HaFormCondition, HaFormSchema } from './ha-form';
import { fireCustomEvent, fireEvent, HomeAssistant } from '../utils';
import { type ColorSegment, isLegacyColorConfig, toSegments } from '../utils/color-segments';
import './color-segments-editor';

// Conditional fields (HA 2026.8+). Older versions ignore `visible` and show every field.
const HAS_ENTITY: HaFormCondition = { field: "entity", operator: "exists" };
const HAS_SECONDARY_ENTITY: HaFormCondition = { field: "secondary_info_entity", operator: "exists" };

const BASE_SCHEMA: HaFormSchema[] = [
  {
    name: "general",
    type: "expandable",
    flatten: true,
    expanded: true,
    title: localize('editor.settings.general_settings', true),
    icon: "mdi:text",
    schema: [
      {
        name: "entity",
        selector: { entity: { domain: "sensor"} }
      },
      {
        type: "grid",
        name: "",
        schema: [
            { name: "name", selector: { text: {} } },
            { name: "icon", selector: { icon: {} } },
            { name: "attribute", selector: { attribute: {}}, context: { filter_entity: "entity" }, visible: HAS_ENTITY },
            { name: "preset", selector: { select: { options: PresetList as any as string[], mode: 'dropdown' } } },
        ]
      },
    ]
  },
  {
    name: "Value Settings",
    type: "expandable",
    flatten: true,
    title: localize('editor.settings.value', true) + " " +localize('editor.settings.settings', true),
    icon: "mdi:numeric",
    schema: [
      {
        type: "grid",
        name: "",
        schema: [
            { name: "unit_of_display", selector: { text: {} } },
            { name: "decimals", selector: { number: { step: 1} } },
            { name: "invert_value", type: "boolean"},
            { name: "display_abs", type: "boolean"},
            { name: "hide_arrows", type: "boolean"},
            { name: "calc_excluded", type: "boolean"},
            { name: "threshold", selector: { number: { } } },
        ]
      }
    ]
  },
  {
    name: "Secondary Info",
    type: "expandable",
    flatten: true,
    title: localize('editor.settings.secondary_info', true),
    icon: "mdi:attachment-plus",
    schema: [
      { name: "secondary_info_entity",
        selector: { entity: { domain: "sensor"} } },
      { name: "secondary_info_attribute", selector: { attribute: {}}, context: { filter_entity: "secondary_info_entity" }, visible: HAS_SECONDARY_ENTITY },
      // Decimals only apply to the entity state, not to an attribute value
      { name: "secondary_info_decimals", selector: { number: { step: 1 } },
        visible: [HAS_SECONDARY_ENTITY, { field: "secondary_info_attribute", operator: "not_exists" }] },
      { name: "secondary_info_replace_name", type: "boolean", visible: HAS_SECONDARY_ENTITY },
    ]
  },
  {
    name: "Action Settings",
    type: "expandable",
    flatten: true,
    title: localize('editor.settings.action_settings', true),
    icon: "mdi:gesture-tap",
    schema: [
      {
        type: "grid",
        name: "",
        schema: [
          {
            name: "tap_action",
            selector: { ui_action: {} },
        },
        {
            name: "double_tap_action",
            selector: { ui_action: {} },
        }
        ]
      }
    ]
  }
];

const PRESET_LABEL_MAP: Record<string, string> = {
  battery_percentage_entity: 'battery_percentage',
  grid_buy_entity: 'grid_buy',
  grid_sell_entity: 'grid_sell',
  secondary_info_decimals: 'decimals',
};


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
      icon: "mdi:shape",
      schema: presetFields,
    };
    return [BASE_SCHEMA[0], presetSection, ...BASE_SCHEMA.slice(1)];
  }

  private _computeLabel = (schema: HaFormSchema) => {
    const key = PRESET_LABEL_MAP[schema.name] ?? schema.name;
    return `${localize('editor.settings.' + key)} ${!schema.required ? `(${localize('editor.optional')})` : ''}`;
  };

  protected render() {
    // If its a placeholder, don't render anything
    if (!this.hass || !this.config || this.config.preset == 'placeholder') {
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

  /**
   * Color settings live outside of ha-form, as ha-form has no field for lists of color segments.
   * Legacy `{ bigger, equal, smaller }` configs are shown as segments and only rewritten once edited.
   */
  private _renderColorSettings() {
    const config = this.config;
    if (!config) return nothing;
    const threshold = config.color_threshold || 0;
    const colorEditor = (key: 'icon_color' | 'arrow_color') => staticHtml`
      <${unsafeStatic(COLOR_SEGMENTS_EDITOR_TAG)}
        .hass=${this.hass}
        .label=${localize(`editor.settings.${key}`)}
        .segments=${toSegments(config[key], threshold)}
        @segments-changed=${(ev: CustomEvent<ColorSegment[] | undefined>) => this._colorChanged(key, ev.detail)}
      ></${unsafeStatic(COLOR_SEGMENTS_EDITOR_TAG)}>`;

    return html`
      <ha-expansion-panel outlined class="color-settings">
        <div slot="header" role="heading" aria-level="3" class="panel-header">
          <ha-icon icon="mdi:palette"></ha-icon>
          ${localize('editor.settings.color_settings', true)}
        </div>
        <div class="panel-content">
          <p class="secondary">${localize('editor.color_segments.help')}</p>
          ${colorEditor('icon_color')} ${colorEditor('arrow_color')}
        </div>
      </ha-expansion-panel>
    `;
  }

  private _formValueChanged(ev: CustomEvent): void {
    ev.stopPropagation();
    if (!this.config || !this.hass) return;

    fireEvent<any>(this, 'config-changed', ev.detail.value);
  }

  private _colorChanged(key: 'icon_color' | 'arrow_color', segments: ColorSegment[] | undefined): void {
    if (!this.config || !this.hass) return;

    const config: EntitySettings = { ...this.config, [key]: segments };
    if (!segments) delete config[key];
    // color_threshold is only read by the legacy format
    if (!isLegacyColorConfig(config.icon_color) && !isLegacyColorConfig(config.arrow_color)) {
      delete config.color_threshold;
    }
    fireCustomEvent<EntitySettings>(this, 'config-changed', config);
  }

  static get styles(): CSSResult {
    return css`
      .color-settings {
        display: block;
        margin-top: 24px;
      }
      .panel-header {
        display: flex;
        align-items: center;
      }
      .panel-header ha-icon {
        color: var(--secondary-text-color);
        margin-inline-end: 8px;
      }
      .panel-content {
        display: flex;
        flex-direction: column;
        gap: 24px;
        padding: 0 0 8px;
      }
      .panel-content .secondary {
        margin: 0;
        color: var(--secondary-text-color);
      }
      .checkbox {
        display: flex;
        align-items: center;
        padding: 8px 0;
      }
      .checkbox input {
        height: 20px;
        width: 20px;
        margin-left: 0;
        margin-right: 8px;
      }
      h3 {
        margin-bottom: 0.5em;
      }
      .row {
        margin-bottom: 12px;
        margin-top: 12px;
        display: block;
      }
      .side-by-side {
        display: flex;
      }
      .side-by-side > * {
        flex: 1 1 0%;
        padding-right: 4px;
      }
    `;
  }
}

customElements.define(ITEM_EDITOR_TAG, ItemEditor);
