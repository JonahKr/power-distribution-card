import { mdiDelete, mdiPlus } from '@mdi/js';
import { type CSSResultGroup, css, html, LitElement, nothing, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { BAR_EDITOR_TAG } from '../card-tags';
import { deepEqual } from '../deep-equal';
import { localize } from '../localize/localize';
import type { BarSettings } from '../types';
import { fireCustomEvent, type HomeAssistant } from '../utils';
import type { HaFormSchema } from './ha-form';

const BAR_PRESETS = ['autarky', 'ratio', ''];

const SCHEMA: HaFormSchema[] = [
  { name: 'entity', selector: { entity: {} } },
  {
    type: 'grid',
    name: '',
    schema: [
      { name: 'name', selector: { text: {} } },
      { name: 'preset', selector: { select: { options: BAR_PRESETS, mode: 'dropdown' } } },
    ],
  },
  {
    type: 'grid',
    name: '',
    schema: [
      { name: 'lower_bound', selector: { number: {} } },
      { name: 'upper_bound', selector: { number: {} } },
    ],
  },
  {
    type: 'grid',
    name: '',
    schema: [
      { name: 'bar_color', selector: { ui_color: {} } },
      { name: 'bar_bg_color', selector: { ui_color: {} } },
    ],
  },
  {
    name: 'tap_action',
    selector: { ui_action: {} },
  },
  {
    name: 'double_tap_action',
    selector: { ui_action: {} },
  },
];

const LABEL_MAP: Record<string, string> = {
  bar_color: 'color',
  bar_bg_color: 'background_color',
};

const computeLabel = ({ name }: HaFormSchema) => localize(`editor.settings.${LABEL_MAP[name] ?? name}`);

/** Edits the bars of the center panel. Fires `bars-changed` with the new list. */
export class BarEditor extends LitElement {
  @property({ attribute: false }) hass?: HomeAssistant;

  @property({ attribute: false }) bars: BarSettings[] = [];

  @state() private _selected = 0;

  protected willUpdate(): void {
    // The bars can also change from outside, e.g. in the yaml editor
    this._selected = Math.max(0, Math.min(this._selected, this.bars.length - 1));
  }

  protected render() {
    if (!this.hass) return nothing;

    return html`
      <div class="toolbar">
        <ha-tab-group @wa-tab-show=${this._selectBar}>
          ${this.bars.map(
            (_bar, i) => html`
              <ha-tab-group-tab slot="nav" .panel=${i} .active=${i === this._selected}>${i + 1}</ha-tab-group-tab>
            `,
          )}
        </ha-tab-group>
        <ha-icon-button id="add-bar" .path=${mdiPlus} @click=${this._addBar}></ha-icon-button>
      </div>
      ${this.bars.length ? this._renderSelectedBar(this.hass) : nothing}
    `;
  }

  private _renderSelectedBar(hass: HomeAssistant): TemplateResult {
    return html`
      <div id="editor">
        <div id="bar-options">
          <ha-icon-button-arrow-prev
            .disabled=${this._selected === 0}
            .label=${hass.localize('ui.panel.lovelace.editor.edit_card.move_before')}
            @click=${() => this._move(-1)}
          ></ha-icon-button-arrow-prev>

          <ha-icon-button-arrow-next
            .disabled=${this._selected === this.bars.length - 1}
            .label=${hass.localize('ui.panel.lovelace.editor.edit_card.move_after')}
            @click=${() => this._move(1)}
          ></ha-icon-button-arrow-next>

          <ha-icon-button
            .label=${hass.localize('ui.panel.lovelace.editor.edit_card.delete')}
            .path=${mdiDelete}
            @click=${this._delete}
          ></ha-icon-button>
        </div>

        <ha-form
          .hass=${hass}
          .data=${this.bars[this._selected]}
          .schema=${SCHEMA}
          .computeLabel=${computeLabel}
          @value-changed=${this._formChanged}
        ></ha-form>
      </div>
    `;
  }

  private _update(bars: BarSettings[], selected = this._selected): void {
    this.bars = bars;
    this._selected = selected;
    fireCustomEvent<BarSettings[]>(this, 'bars-changed', bars);
  }

  private _formChanged(ev: CustomEvent<{ value: BarSettings }>): void {
    ev.stopPropagation();
    const { value } = ev.detail;
    if (deepEqual(this.bars[this._selected], value)) return;

    this._update(this.bars.map((bar, i) => (i === this._selected ? value : bar)));
  }

  private _selectBar(ev: CustomEvent<{ name: string }>): void {
    this._selected = parseInt(ev.detail.name, 10);
  }

  private _addBar(): void {
    this._update([...this.bars, {}], this.bars.length);
  }

  /** Moves the selected bar one position to the left (-1) or right (1) */
  private _move(delta: -1 | 1): void {
    const from = this._selected;
    const to = from + delta;
    if (to < 0 || to >= this.bars.length) return;

    const bars = [...this.bars];
    [bars[from], bars[to]] = [bars[to], bars[from]];
    this._update(bars, to);
  }

  private _delete(): void {
    const bars = this.bars.filter((_bar, i) => i !== this._selected);
    this._update(bars);
  }

  static get styles(): CSSResultGroup {
    return css`
      .toolbar {
        display: flex;
        justify-content: space-between;
        align-items: center;
      }
      ha-tab-group {
        flex-grow: 1;
        min-width: 0;
        --ha-tab-track-color: var(--card-background-color);
      }
      #bar-options {
        display: flex;
        justify-content: flex-end;
        width: 100%;
      }
      #editor {
        border: 1px solid var(--divider-color);
        padding: 12px;
      }
      @media (max-width: 450px) {
        #editor {
          margin: 0 -12px;
        }
      }
    `;
  }
}

customElements.define(BAR_EDITOR_TAG, BarEditor);
