import { mdiDelete, mdiPlus } from '@mdi/js';
import { css, html, LitElement, nothing, type TemplateResult } from 'lit';
import { property } from 'lit/decorators.js';
import { COLOR_SEGMENTS_EDITOR_TAG } from '../card-tags';
import { localize } from '../localize/localize';
import { fireCustomEvent, type HomeAssistant } from '../utils';
import { type ColorSegment, modelToSegments, type SegmentModel, segmentsToModel } from '../utils/color-segments';
import type { Selector } from './ha-form';

const COLOR_SELECTOR: Selector = { ui_color: {} };
const NUMBER_SELECTOR: Selector = { number: { mode: 'box', step: 'any' } };

/**
 * Edits a list of color segments as a number line (low values at the top):
 * range, point, range, point, ..., range.
 *
 * Fires `segments-changed` with the new segment list (or undefined when empty).
 */
export class ColorSegmentsEditor extends LitElement {
  @property({ attribute: false }) hass?: HomeAssistant;

  @property() label = '';

  @property({ attribute: false }) segments?: ColorSegment[];

  private get _model(): SegmentModel {
    return segmentsToModel(this.segments ?? []);
  }

  protected render() {
    if (!this.hass) return nothing;

    const model = this._model;
    const rows: TemplateResult[] = [];
    model.ranges.forEach((_range, i) => {
      rows.push(this._renderRange(model, i));
      if (i < model.points.length) rows.push(this._renderPoint(model, i));
    });

    const ascending = model.points.every((p, i) => i === 0 || p.value > model.points[i - 1].value);

    return html`
      <div class="label">${this.label}</div>
      <div class="segments">${rows}</div>
      ${ascending ? nothing : html`<div class="error">${localize('editor.color_segments.order_error')}</div>`}
    `;
  }

  private _renderRange(model: SegmentModel, i: number): TemplateResult {
    const last = i === model.ranges.length - 1;
    return html`
      <div class="axis ${last ? 'end' : ''}"></div>
      <ha-selector
        .hass=${this.hass}
        .selector=${COLOR_SELECTOR}
        .value=${model.ranges[i] ?? ''}
        .label=${this._rangeLabel(model, i)}
        @value-changed=${(ev: CustomEvent) => this._setRangeColor(ev, i)}
      ></ha-selector>
      <ha-icon-button
        .label=${localize('editor.color_segments.add_point')}
        .path=${mdiPlus}
        @click=${() => this._addPoint(i)}
      ></ha-icon-button>
    `;
  }

  private _renderPoint(model: SegmentModel, i: number): TemplateResult {
    const point = model.points[i];
    return html`
      <div class="axis point"></div>
      <div class="point-fields">
        <ha-selector
          class="point-value"
          .hass=${this.hass}
          .selector=${NUMBER_SELECTOR}
          .value=${point.value}
          .label=${localize('editor.color_segments.value')}
          .required=${true}
          @value-changed=${(ev: CustomEvent) => this._setPointValue(ev, i)}
        ></ha-selector>
        <ha-selector
          class="point-color"
          .hass=${this.hass}
          .selector=${COLOR_SELECTOR}
          .value=${point.color ?? ''}
          .label=${`= ${point.value}`}
          @value-changed=${(ev: CustomEvent) => this._setPointColor(ev, i)}
        ></ha-selector>
      </div>
      <ha-icon-button
        .label=${localize('editor.color_segments.remove_point')}
        .path=${mdiDelete}
        @click=${() => this._removePoint(i)}
      ></ha-icon-button>
    `;
  }

  private _rangeLabel(model: SegmentModel, i: number): string {
    const lower = model.points[i - 1]?.value;
    const upper = model.points[i]?.value;
    if (lower === undefined && upper === undefined) return localize('editor.color_segments.all_values');
    if (lower === undefined) return `< ${upper}`;
    if (upper === undefined) return `> ${lower}`;
    return `${lower} … ${upper}`;
  }

  private _setRangeColor(ev: CustomEvent, i: number): void {
    ev.stopPropagation();
    const model = this._model;
    model.ranges[i] = ev.detail.value || undefined;
    this._emit(model);
  }

  private _setPointColor(ev: CustomEvent, i: number): void {
    ev.stopPropagation();
    const model = this._model;
    model.points[i] = { ...model.points[i], color: ev.detail.value || undefined };
    this._emit(model);
  }

  private _setPointValue(ev: CustomEvent, i: number): void {
    ev.stopPropagation();
    const value = Number(ev.detail.value);
    // Ignore intermediate input like an empty field or a lone "-"
    if (ev.detail.value === undefined || ev.detail.value === '' || !Number.isFinite(value)) return;
    const model = this._model;
    model.points[i] = { ...model.points[i], value };
    this._emit(model);
  }

  /** Splits range i by inserting a new point inside it. */
  private _addPoint(i: number): void {
    const model = this._model;
    const lower = model.points[i - 1]?.value;
    const upper = model.points[i]?.value;
    let value: number;
    if ((lower === undefined || lower < 0) && (upper === undefined || upper > 0)) {
      value = 0;
    } else if (lower !== undefined && upper !== undefined) {
      value = Math.round((lower + upper) / 2);
      if (value <= lower || value >= upper) value = (lower + upper) / 2;
    } else if (lower !== undefined) {
      value = lower + 100;
    } else {
      value = (upper as number) - 100;
    }
    model.points.splice(i, 0, { value });
    model.ranges.splice(i + 1, 0, model.ranges[i]);
    this._emit(model);
  }

  /** Removes point i and merges the ranges around it. */
  private _removePoint(i: number): void {
    const model = this._model;
    model.ranges[i] = model.ranges[i] ?? model.ranges[i + 1];
    model.ranges.splice(i + 1, 1);
    model.points.splice(i, 1);
    this._emit(model);
  }

  private _emit(model: SegmentModel): void {
    const segments = modelToSegments(model);
    fireCustomEvent<ColorSegment[] | undefined>(this, 'segments-changed', segments.length ? segments : undefined);
  }

  static styles = css`
    :host {
      display: block;
    }
    .label {
      margin-bottom: 8px;
      font-weight: 500;
    }
    .segments {
      display: grid;
      grid-template-columns: 16px minmax(0, 1fr) 40px;
      column-gap: 8px;
      row-gap: 8px;
      align-items: center;
    }
    .axis {
      position: relative;
      align-self: stretch;
      min-height: 56px;
    }
    /* The number line, bridging the row gap */
    .axis::before {
      content: '';
      position: absolute;
      left: 7px;
      top: -4px;
      bottom: -4px;
      width: 2px;
      background: var(--divider-color);
    }
    .axis:first-child::before {
      top: 0;
    }
    .axis.point::after {
      content: '';
      position: absolute;
      left: 2px;
      top: calc(50% - 6px);
      width: 12px;
      height: 12px;
      border-radius: 50%;
      background: var(--primary-text-color);
    }
    /* Arrow head: values grow towards the bottom */
    .axis.end::before {
      bottom: 6px;
    }
    .axis.end::after {
      content: '';
      position: absolute;
      left: 3px;
      bottom: 0;
      border-left: 5px solid transparent;
      border-right: 5px solid transparent;
      border-top: 8px solid var(--divider-color);
    }
    .point-fields {
      display: flex;
      gap: 8px;
      min-width: 0;
    }
    .point-value {
      flex: 0 0 110px;
    }
    .point-color {
      flex: 1 1 auto;
      min-width: 0;
    }
    ha-icon-button {
      --mdc-icon-button-size: 40px;
      --ha-icon-button-size: 40px;
      color: var(--secondary-text-color);
    }
    .error {
      margin-top: 8px;
      color: var(--error-color);
      font-size: 12px;
    }
  `;
}

if (!customElements.get(COLOR_SEGMENTS_EDITOR_TAG)) {
  customElements.define(COLOR_SEGMENTS_EDITOR_TAG, ColorSegmentsEditor);
}
