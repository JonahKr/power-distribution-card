import { mdiPencil } from '@mdi/js';
import { type CSSResultGroup, css, html, LitElement, nothing, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { html as staticHtml, unsafeStatic } from 'lit/static-html.js';
import { BAR_EDITOR_TAG, EDITOR_TAG, ITEM_EDITOR_TAG, ITEMS_EDITOR_TAG } from '../card-tags';
import { computeLabel, localize } from '../localize/localize';
import type { BarSettings, Center, EntitySettings, PDCConfig } from '../types';
import { fireEvent, type HomeAssistant } from '../utils';
import { loadHaComponents } from '../utils/ha-component-loader';
import { migrateCenter } from '../utils/migrate-center';
import './bar-editor';
import type { HaFormSchema } from './ha-form';
import './item-editor';
import './items-editor';

/**
 * Editor Settings
 */
const animation = ['none', 'flash', 'slide'];
const center: Center['type'][] = ['none', 'card', 'bars'];

type Editor = { type: 'main' | 'bars' | 'card' } | { type: 'item'; index: number };

const SCHEMA: HaFormSchema[] = [
  { name: 'title', selector: { text: {} } },
  { name: 'animation', selector: { select: { options: animation, mode: 'dropdown' } }, required: true },
];

export class PowerDistributionCardEditor extends LitElement {
  @property({ attribute: false }) public hass?: HomeAssistant;

  @state() private _config!: PDCConfig;
  @state() private _activeEditor: Editor = { type: 'main' };

  public setConfig(config: PDCConfig) {
    const center = migrateCenter(config.center);
    if (center === config.center) {
      this._config = config;
    } else {
      this._updateConfig({ ...config, center });
    }
  }

  protected firstUpdated() {
    loadHaComponents();
  }

  protected render() {
    if (!this.hass || !this._config) return nothing;

    if (this._activeEditor.type === 'main') {
      return this._renderMainEditor();
    }

    // All Subpages get an additional header
    return html`
      <div class="header">
        <div class="back-title">
          <ha-icon-button-arrow-prev @click=${this._goBack}></ha-icon-button-arrow-prev>
        </div>
      </div>
      ${this._renderSubEditor(this._activeEditor)}
    `;
  }

  private _renderSubEditor(editor: Editor) {
    switch (editor.type) {
      case 'item':
        return this._renderItemEditor(editor.index);
      case 'bars':
        return this._renderBarEditor();
      case 'card':
        return this._renderCardEditor();
      default:
        return nothing;
    }
  }

  private _goBack(): void {
    this._activeEditor = { type: 'main' };
  }

  private _updateConfig(config: PDCConfig): void {
    this._config = config;
    fireEvent(this, 'config-changed', { config });
  }

  private _formChanged(ev: CustomEvent<{ value: PDCConfig }>): void {
    ev.stopPropagation();
    this._updateConfig(ev.detail.value);
  }

  private _centerTypeChanged(ev: CustomEvent<{ value: Center['type'] }>): void {
    ev.stopPropagation();
    this._updateConfig({ ...this._config, center: { ...this._config.center, type: ev.detail.value } });
  }

  private _entitiesChanged(ev: CustomEvent<EntitySettings[]>): void {
    this._updateConfig({ ...this._config, entities: ev.detail });
  }

  private _barsChanged(ev: CustomEvent<BarSettings[]>): void {
    this._updateConfig({ ...this._config, center: { ...this._config.center, bars: ev.detail } });
  }

  private _itemChanged(index: number, item: EntitySettings): void {
    const entities = this._config.entities.map((entity, i) => (i === index ? item : entity));
    this._updateConfig({ ...this._config, entities });
  }

  private _renderMainEditor(): TemplateResult {
    const centerType = this._config.center?.type || 'none';

    return html`
      <ha-form
        .hass=${this.hass}
        .data=${this._config}
        .schema=${SCHEMA}
        .computeLabel=${computeLabel}
        @value-changed=${this._formChanged}
      ></ha-form>

      <br />
      <div class="row">
        <ha-select
          label="${localize('editor.settings.center')}"
          .value=${centerType}
          .options=${center.map((val) => ({ value: val, label: val }))}
          @selected=${this._centerTypeChanged}
        ></ha-select>
        ${
          centerType === 'none'
            ? nothing
            : html`<ha-icon-button
              class="edit-icon"
              .path=${mdiPencil}
              @click=${() => {
                this._activeEditor = { type: centerType };
              }}
            ></ha-icon-button>`
        }
      </div>
      <br />
      ${staticHtml`<${unsafeStatic(ITEMS_EDITOR_TAG)}
        .hass=${this.hass}
        .entities=${this._config.entities ?? []}
        @edit-item=${(ev: CustomEvent<number>) => {
          this._activeEditor = { type: 'item', index: ev.detail };
        }}
        @entities-changed=${this._entitiesChanged}
      ></${unsafeStatic(ITEMS_EDITOR_TAG)}>`}
    `;
  }

  private _renderItemEditor(index: number) {
    return staticHtml`<${unsafeStatic(ITEM_EDITOR_TAG)}
      .hass=${this.hass}
      .config=${this._config.entities[index]}
      @item-changed=${(ev: CustomEvent<EntitySettings>) => this._itemChanged(index, ev.detail)}
    ></${unsafeStatic(ITEM_EDITOR_TAG)}>`;
  }

  private _renderBarEditor() {
    return staticHtml`<${unsafeStatic(BAR_EDITOR_TAG)}
      .hass=${this.hass}
      .bars=${this._config.center?.bars ?? []}
      @bars-changed=${this._barsChanged}
    ></${unsafeStatic(BAR_EDITOR_TAG)}>`;
  }

  private _renderCardEditor(): TemplateResult {
    return html`
      <p />
      Card configuration is only editable via yaml.
      <p />
      Check out the
      <a target="_blank" rel="noopener noreferrer" href="https://github.com/JonahKr/power-distribution-card#cards-"
        >Readme</a
      >
      to check out the latest and best way to add it.
    `;
  }

  static get styles(): CSSResultGroup {
    return css`
      .row {
        display: flex;
        align-items: center;
        margin: 12px 0;
      }
      .row ha-select {
        flex-grow: 1;
      }
      .edit-icon {
        --mdc-icon-button-size: 36px;
        --ha-icon-button-size: 36px;
        color: var(--secondary-text-color);
      }
    `;
  }
}

customElements.define(EDITOR_TAG, PowerDistributionCardEditor);
