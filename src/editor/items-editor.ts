import { mdiClose, mdiPencil, mdiPlusCircleOutline } from '@mdi/js';
import { type CSSResult, css, html, LitElement, nothing } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { ITEMS_EDITOR_TAG } from '../card-tags';
import { localize } from '../localize/localize';
import { DefaultItem, PresetList, PresetObject, type PresetType } from '../presets';
import type { EntitySettings } from '../types';

import { fireCustomEvent, type HomeAssistant } from '../utils';

/** Lists the items of the card. Fires `entities-changed` with the new list and `edit-item` with an index. */
export class ItemsEditor extends LitElement {
  @property({ attribute: false }) entities: EntitySettings[] = [];

  @property({ attribute: false }) hass?: HomeAssistant;

  @state() private _selectedPreset: PresetType = PresetList[0];

  private _entityKeys = new WeakMap<EntitySettings, string>();

  private _getKey(action: EntitySettings) {
    let key = this._entityKeys.get(action);
    if (!key) {
      key = Math.random().toString();
      this._entityKeys.set(action, key);
    }
    return key;
  }

  protected render() {
    if (!this.hass) {
      return nothing;
    }

    return html`
      <h3>${localize('editor.settings.entities')}</h3>
      <ha-sortable handle-selector=".handle" @item-moved=${this._rowMoved}>
        <div class="entities">
          ${repeat(
            this.entities,
            (entityConf) => this._getKey(entityConf),
            (entityConf, index) => html`
              <div class="entity">
                <div class="handle">
                  <ha-icon icon="mdi:drag"></ha-icon>
                </div>
                <ha-entity-picker
                  allow-custom-entity
                  hideClearIcon
                  .hass=${this.hass}
                  .value=${entityConf.entity}
                  @value-changed=${(ev: CustomEvent) => this._entityChanged(ev, index)}
                ></ha-entity-picker>

                <ha-icon-button
                  .label=${localize('editor.actions.remove')}
                  .path=${mdiClose}
                  class="remove-icon"
                  @click=${() => this._removeRow(index)}
                ></ha-icon-button>

                <ha-icon-button
                  .label=${localize('editor.actions.edit')}
                  .path=${mdiPencil}
                  class="edit-icon"
                  @click=${() => fireCustomEvent<number>(this, 'edit-item', index)}
                ></ha-icon-button>
              </div>
            `,
          )}
        </div>
      </ha-sortable>

      <div class="add-item">
        <ha-select
          label="${localize('editor.settings.preset')}"
          class="add-preset"
          .value=${this._selectedPreset}
          .options=${PresetList.map((val) => ({ value: val, label: val }))}
          @selected=${(ev: CustomEvent<{ value: PresetType }>) => {
            this._selectedPreset = ev.detail.value;
          }}
        ></ha-select>

        <ha-entity-picker
          .hass=${this.hass}
          name="entity"
          class="add-entity"
        ></ha-entity-picker>

        <ha-icon-button
          .label=${localize('editor.actions.add')}
          .path=${mdiPlusCircleOutline}
          class="add-icon"
          @click=${this._addRow}
        ></ha-icon-button>
      </div>
    `;
  }

  private _update(entities: EntitySettings[]): void {
    fireCustomEvent<EntitySettings[]>(this, 'entities-changed', entities);
  }

  private _entityChanged(ev: CustomEvent<{ value?: string }>, index: number): void {
    ev.stopPropagation();
    const entity = ev.detail.value || '';
    this._update(this.entities.map((item, i) => (i === index ? { ...item, entity } : item)));
  }

  private _removeRow(index: number): void {
    this._update(this.entities.filter((_item, i) => i !== index));
  }

  private _addRow(): void {
    const preset = this._selectedPreset || 'placeholder';
    const entity = this.renderRoot.querySelector<HTMLElement & { value?: string }>('.add-entity')?.value;

    this._update([
      ...this.entities,
      { ...DefaultItem, ...PresetObject[preset], entity, preset: entity === '' ? 'placeholder' : preset },
    ]);
  }

  private _rowMoved(ev: CustomEvent<{ oldIndex: number; newIndex: number }>): void {
    ev.stopPropagation();
    const { oldIndex, newIndex } = ev.detail;
    if (oldIndex === newIndex) return;

    const entities = [...this.entities];
    entities.splice(newIndex, 0, ...entities.splice(oldIndex, 1));
    this._update(entities);
  }

  static get styles(): CSSResult {
    return css`
      .entity,
      .add-item {
        display: flex;
        align-items: center;
      }
      .entity .handle {
        cursor: move;
        padding-inline-end: 8px;
        direction: var(--direction);
      }
      .entity .handle > * {
        pointer-events: none;
      }
      .entity ha-entity-picker,
      .add-item ha-entity-picker {
        flex-grow: 1;
      }
      .entities {
        margin-bottom: 8px;
      }
      .add-preset {
        padding-right: 8px;
        max-width: 130px;
      }
      .remove-icon,
      .edit-icon,
      .add-icon {
        --mdc-icon-button-size: 36px;
        --ha-icon-button-size: 36px;
        color: var(--secondary-text-color);
      }
    `;
  }
}

customElements.define(ITEMS_EDITOR_TAG, ItemsEditor);
