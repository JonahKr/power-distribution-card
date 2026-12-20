import { mdiContentCopy, mdiDelete, mdiPlus } from '@mdi/js';
import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { COLOR_RULES_EDITOR_TAG } from '../card-tags';
import { deepEqual } from '../deep-equal';
import { localize } from '../localize/localize';
import { fireCustomEvent, formatNumber, type HomeAssistant } from '../utils';
import { type ColorRule, cleanColor, findRule, isExactRule, rangeStart } from '../utils/color-rules';
import type { Selector } from './ha-form';

const COLOR_SELECTOR: Selector = { ui_color: {} };

type RowKind = 'base' | 'range' | 'exact';

interface Row {
  id: number;
  kind: RowKind;
  /** Range start (kind 'range') or exact value (kind 'exact') */
  value?: number | string;
  color?: string;
}

/** Compares exact values like the card does: numeric strings equal numbers */
function valueKey(value: number | string | undefined): string {
  const num = Number(value);
  return typeof value === 'string' && (value.trim() === '' || Number.isNaN(num)) ? `s:${value}` : `n:${num}`;
}

/** localize() with `{name}` placeholders */
function t(key: string, vars: Record<string, string | number> = {}): string {
  let text = localize(`editor.colors.${key}`);
  for (const [name, value] of Object.entries(vars)) {
    text = text.replace(`{${name}}`, String(value));
  }
  return text;
}

/**
 * Edits one value dependent color config (a list of color rules) like Home Assistant's gauge segments:
 * a base color, ranges with a start value and exact values.
 *
 * Fires `rules-changed` with the new rule list (or undefined when nothing is configured).
 */
export class ColorRulesEditor extends LitElement {
  @property({ attribute: false }) hass?: HomeAssistant;

  @property() header = '';

  @property({ attribute: false }) iconPath = '';

  @property({ attribute: false }) rules: ColorRule[] = [];

  /** Unit the values are compared in */
  @property() unit = '';

  /** The value the colors currently compare against */
  @property({ attribute: false }) currentValue?: number;

  /** What the card currently shows, if it differs from currentValue */
  @property({ attribute: false }) shownValue?: number;

  /** Shows a hint that the rules were converted from the legacy format */
  @property({ type: Boolean }) legacy = false;

  /** Rules offered by the "copy" button while this list is empty */
  @property({ attribute: false }) copyRules?: ColorRule[];

  @property() copyLabel = '';

  @state() private _rows: Row[] = [];

  private _lastEmitted?: ColorRule[];

  private _nextId = 0;

  private _clearedIds = new Set<number>();

  private _expanded?: boolean;

  protected willUpdate(changed: PropertyValues): void {
    // item-editor creates a new (but equal) array on every hass update: only rebuild on real changes
    const previous = changed.get('rules') as ColorRule[] | undefined;
    if (
      changed.has('rules') &&
      !deepEqual(this.rules, this._lastEmitted) &&
      (previous === undefined || !deepEqual(this.rules, previous))
    ) {
      this._rows = this._buildRows(this.rules ?? []);
    }
    if (this._expanded === undefined) this._expanded = (this.rules ?? []).length > 0;
  }

  private _buildRows(rules: ColorRule[]): Row[] {
    let base: Row | undefined;
    const ranges: Row[] = [];
    const exacts: Row[] = [];
    for (const rule of rules) {
      const color = cleanColor(rule.color);
      if (isExactRule(rule)) {
        const value = typeof rule.equals === 'boolean' ? (rule.equals ? 'on' : 'off') : rule.equals;
        exacts.push({ id: this._nextId++, kind: 'exact', value, color });
        continue;
      }
      const start = rangeStart(rule);
      if (start === undefined) continue; // invalid `from`, ignored by the card as well
      if (start === -Infinity) base = { id: this._nextId++, kind: 'base', color };
      else ranges.push({ id: this._nextId++, kind: 'range', value: start, color });
    }
    if (ranges.length && !base) base = { id: this._nextId++, kind: 'base' };
    return [...(base ? [base] : []), ...this._sorted(ranges), ...this._sorted(exacts)];
  }

  private _sorted(rows: Row[]): Row[] {
    return [...rows].sort((a, b) => {
      const av = Number(a.value);
      const bv = Number(b.value);
      if (Number.isNaN(av) || Number.isNaN(bv)) return String(a.value).localeCompare(String(b.value));
      return av - bv;
    });
  }

  private _rowsToRules(rows: Row[], keepEmptyBase = false): ColorRule[] {
    const rules: ColorRule[] = [];
    for (const row of rows) {
      const color = row.color ? { color: row.color } : {};
      if (row.kind === 'base') {
        if (row.color || keepEmptyBase) rules.push(color);
      } else if (row.kind === 'range') {
        rules.push({ from: row.value as number, ...color });
      } else {
        rules.push({ equals: row.value as number | string, ...color });
      }
    }
    return rules;
  }

  private _setRows(rows: Row[]): void {
    // Without ranges an uncolored base row has no purpose
    const hasRanges = rows.some((r) => r.kind === 'range');
    this._rows = rows.filter((r) => r.kind !== 'base' || hasRanges || r.color);
    const rules = this._rowsToRules(this._rows);
    this._lastEmitted = rules;
    fireCustomEvent<ColorRule[] | undefined>(this, 'rules-changed', rules.length ? rules : undefined);
  }

  private _updateRow(id: number, changes: Partial<Row>): void {
    this._setRows(this._rows.map((row) => (row.id === id ? { ...row, ...changes } : row)));
  }

  private _fmt(value: number | string | undefined): string {
    if (typeof value !== 'number') return String(value ?? '');
    return formatNumber(value || 0, this.hass?.locale);
  }

  private _withUnit(value: number | string | undefined): string {
    return this.unit && typeof value === 'number' ? `${this._fmt(value)} ${this.unit}` : this._fmt(value);
  }

  private get _rangeRows(): Row[] {
    return this._rows.filter((r) => r.kind === 'range');
  }

  /** The row whose color currently applies */
  private _activeRow(): Row | undefined {
    if (this.currentValue === undefined || Number.isNaN(this.currentValue)) return undefined;
    const rules = this._rowsToRules(this._rows, true);
    const rule = findRule(rules, this.currentValue);
    return rule ? this._rows[rules.indexOf(rule)] : undefined;
  }

  private _rangeText(row: Row): string {
    const starts = this._rangeRows.map((r) => r.value as number);
    if (row.kind === 'base') {
      if (!starts.length) return t('all_values');
      return t('below', { value: this._withUnit(Math.min(...starts)) });
    }
    if (row.kind === 'exact') return t('at', { value: this._withUnit(row.value) });
    const from = row.value as number;
    const higher = starts.filter((s) => s > from);
    if (!higher.length) return t('above', { from: this._withUnit(from) });
    return t('between', { from: this._fmt(from), to: this._withUnit(Math.min(...higher)) });
  }

  private _summary(): string {
    const ranges = this._rows.filter((r) => r.kind !== 'exact').length;
    const exacts = this._rows.filter((r) => r.kind === 'exact').length;
    if (!ranges && !exacts) return t('summary_default');
    const parts: string[] = [];
    if (ranges) parts.push(t(ranges === 1 ? 'summary_range' : 'summary_ranges', { count: ranges }));
    if (exacts) parts.push(t(exacts === 1 ? 'summary_exact' : 'summary_exacts', { count: exacts }));
    return parts.join(' · ');
  }

  protected render() {
    if (!this.hass) return nothing;

    const active = this._activeRow();
    const rangeRows = this._rows.filter((r) => r.kind !== 'exact');
    const exactRows = this._rows.filter((r) => r.kind === 'exact');
    const empty = this._rows.length === 0;

    return html`
      <ha-expansion-panel outlined .header=${this.header} .secondary=${this._summary()} .expanded=${this._expanded}>
        <ha-svg-icon slot="leading-icon" .path=${this.iconPath}></ha-svg-icon>
        <div class="content">
          ${this.legacy ? html`<ha-alert alert-type="info">${t('legacy')}</ha-alert>` : nothing}
          ${this._renderCurrentValue(active)}
          ${empty ? html`<p class="empty">${t('empty')}</p>` : nothing}
          ${
            rangeRows.length
              ? html`<div class="rows">
                ${repeat(
                  rangeRows,
                  (row) => row.id,
                  (row) => this._renderRow(row, row === active),
                )}
              </div>`
              : nothing
          }
          ${
            exactRows.length
              ? html`<div class="section">
                <div class="section-title">${t('exact_title')}</div>
                <div class="section-help">${t('exact_help')}</div>
              </div>
              <div class="rows">
                ${repeat(
                  exactRows,
                  (row) => row.id,
                  (row) => this._renderRow(row, row === active),
                )}
              </div>`
              : nothing
          }
          <div class="actions">
            <ha-button appearance="filled" @click=${this._addRange}>
              <ha-svg-icon slot="start" .path=${mdiPlus}></ha-svg-icon>${t('add_range')}
            </ha-button>
            <ha-button appearance="plain" @click=${this._addExact}>
              <ha-svg-icon slot="start" .path=${mdiPlus}></ha-svg-icon>${t('add_exact')}
            </ha-button>
            ${
              empty && this.copyRules?.length
                ? html`<ha-button appearance="plain" @click=${this._copy}>
                  <ha-svg-icon slot="start" .path=${mdiContentCopy}></ha-svg-icon>${this.copyLabel}
                </ha-button>`
                : nothing
            }
          </div>
        </div>
      </ha-expansion-panel>
    `;
  }

  private _renderCurrentValue(active: Row | undefined) {
    const value = this.currentValue;
    if (value === undefined || Number.isNaN(value)) return nothing;
    const shown = this.shownValue !== undefined && this.shownValue !== value ? this.shownValue : undefined;
    return html`<div class="current">
      <span>${t('current_value')} <b>${this._withUnit(value)}</b></span>
      ${shown !== undefined ? html`<span>${t('shown_as', { value: this._withUnit(shown) })}</span>` : nothing}
      ${active ? html`<span>· ${t('uses', { range: this._rangeText(active) })}</span>` : nothing}
    </div>`;
  }

  private _renderRow(row: Row, active: boolean): TemplateResult {
    const isBase = row.kind === 'base';
    const duplicate = !isBase && this._isDuplicate(row);
    const canDelete = !isBase || this._rangeRows.length === 0;
    return html`
      <div
        class="row ${isBase ? 'base' : ''} ${active ? 'active' : ''}"
        data-id=${row.id}
        aria-current=${active ? 'true' : 'false'}
      >
        ${isBase ? nothing : this._renderValueField(row)}
        <ha-selector
          class="color"
          .hass=${this.hass}
          .selector=${COLOR_SELECTOR}
          .value=${row.color ?? ''}
          .label=${this._rangeText(row)}
          @value-changed=${(ev: CustomEvent) => this._colorChanged(ev, row)}
        ></ha-selector>
        ${
          canDelete
            ? html`<ha-icon-button
              class="delete"
              .label=${t(row.kind === 'exact' ? 'delete_exact' : 'delete_range')}
              .path=${mdiDelete}
              @click=${() => this._delete(row)}
            ></ha-icon-button>`
            : nothing
        }
        ${
          duplicate
            ? html`<div class="error">
              ${t(row.kind === 'exact' ? 'duplicate_exact' : 'duplicate_range', { value: this._withUnit(row.value) })}
            </div>`
            : nothing
        }
      </div>
    `;
  }

  private _renderValueField(row: Row): TemplateResult {
    // Exact values from YAML may be text (e.g. "on"), everything else is a number
    const numeric = typeof row.value === 'number';
    const selector: Selector = numeric
      ? { number: { mode: 'box', step: 'any', unit_of_measurement: this.unit || undefined } }
      : { text: {} };
    return html`<ha-selector
      class="value"
      .hass=${this.hass}
      .selector=${selector}
      .value=${row.value}
      .label=${t(row.kind === 'exact' ? 'value' : 'from')}
      .required=${true}
      @value-changed=${(ev: CustomEvent) => this._valueChanged(ev, row, numeric)}
      @focusout=${this._valueBlur}
    ></ha-selector>`;
  }

  private _isDuplicate(row: Row): boolean {
    const index = this._rows.indexOf(row);
    const key = valueKey(row.value);
    return this._rows.some((other, i) => i < index && other.kind === row.kind && valueKey(other.value) === key);
  }

  private _colorChanged(ev: CustomEvent, row: Row): void {
    ev.stopPropagation();
    this._updateRow(row.id, { color: cleanColor(ev.detail.value) });
  }

  private _valueChanged(ev: CustomEvent, row: Row, numeric: boolean): void {
    ev.stopPropagation();
    const raw = ev.detail.value;
    if (raw === undefined || raw === null || raw === '') {
      // Keep the last valid value; the field shows it again once it loses focus
      this._clearedIds.add(row.id);
      return;
    }
    this._clearedIds.delete(row.id);
    if (numeric) {
      const value = Number(raw);
      if (!Number.isFinite(value)) return;
      this._updateRow(row.id, { value });
    } else {
      this._updateRow(row.id, { value: String(raw) });
    }
  }

  private _valueBlur(ev: FocusEvent): void {
    // Moving within the lists (e.g. to the color of the same row or a delete button) must not move rows around
    const to = ev.relatedTarget as Element | null;
    if (to && this.shadowRoot?.contains(to) && to.closest('.rows')) return;
    if (this._clearedIds.size) {
      // Re-create rows whose field was cleared, so they show their (unchanged) value again
      this._rows = this._rows.map((row) => (this._clearedIds.has(row.id) ? { ...row, id: this._nextId++ } : row));
      this._clearedIds.clear();
    }
    this._sortRows();
  }

  /** Rows are only re-sorted when focus leaves the lists, never while typing. */
  private _sortRows(): void {
    const base = this._rows.filter((r) => r.kind === 'base');
    const sorted = [
      ...base,
      ...this._sorted(this._rows.filter((r) => r.kind === 'range')),
      ...this._sorted(this._rows.filter((r) => r.kind === 'exact')),
    ];
    if (sorted.some((row, i) => row !== this._rows[i])) this._setRows(sorted);
  }

  private _addRange(): void {
    const starts = this._rangeRows.map((r) => r.value as number);
    const value = starts.length ? Math.max(...starts) + 100 : 0;
    const row: Row = { id: this._nextId++, kind: 'range', value };
    const rows = [...this._rows];
    if (!rows.some((r) => r.kind === 'base')) rows.unshift({ id: this._nextId++, kind: 'base' });
    const firstExact = rows.findIndex((r) => r.kind === 'exact');
    rows.splice(firstExact === -1 ? rows.length : firstExact, 0, row);
    this._expanded = true;
    this._setRows(rows);
  }

  private _addExact(): void {
    const used = this._rows.filter((r) => r.kind === 'exact').map((r) => Number(r.value));
    const value = used.includes(0) ? Math.max(...used.filter((v) => !Number.isNaN(v))) + 1 : 0;
    this._expanded = true;
    this._setRows([...this._rows, { id: this._nextId++, kind: 'exact', value }]);
  }

  private _delete(row: Row): void {
    this._setRows(this._rows.filter((r) => r !== row));
  }

  private _copy(): void {
    if (!this.copyRules?.length) return;
    const rules = structuredClone(this.copyRules);
    this._rows = this._buildRows(rules);
    this._setRows(this._rows);
  }

  static styles = css`
    :host {
      display: block;
    }
    ha-expansion-panel {
      display: block;
      --expansion-panel-content-padding: 0;
      border-radius: var(--ha-border-radius-md, 8px);
      --ha-card-border-radius: var(--ha-border-radius-md, 8px);
    }
    ha-svg-icon[slot='leading-icon'] {
      color: var(--secondary-text-color);
    }
    .content {
      container-type: inline-size;
      display: flex;
      flex-direction: column;
      gap: var(--ha-space-3, 12px);
      padding: var(--ha-space-3, 12px);
    }
    .current,
    .empty,
    .section-help {
      margin: 0;
      font-size: var(--ha-font-size-s, 12px);
      color: var(--secondary-text-color);
    }
    .empty {
      font-size: var(--ha-font-size-m, 14px);
    }
    .current span {
      white-space: nowrap;
    }
    .current b {
      font-weight: var(--ha-font-weight-medium, 500);
      color: var(--primary-text-color);
    }
    .rows {
      display: flex;
      flex-direction: column;
      gap: var(--ha-space-2, 8px);
    }
    .row {
      display: grid;
      grid-template-columns: minmax(96px, 128px) minmax(0, 1fr) 48px;
      column-gap: var(--ha-space-2, 8px);
      align-items: center;
      border-radius: var(--ha-border-radius-md, 8px);
    }
    .row.base .color {
      grid-column: 1 / 3;
    }
    .row.active {
      background: rgba(var(--rgb-primary-color), 0.12);
      box-shadow: 0 0 0 var(--ha-space-1, 4px) rgba(var(--rgb-primary-color), 0.12);
    }
    .delete {
      grid-column: 3;
      color: var(--secondary-text-color);
    }
    .error {
      grid-column: 1 / 3;
      padding: var(--ha-space-1, 4px) var(--ha-space-4, 16px) 0;
      font-size: var(--ha-font-size-s, 12px);
      color: var(--error-color);
    }
    .section-title {
      font-size: var(--ha-font-size-m, 14px);
      font-weight: var(--ha-font-weight-medium, 500);
      color: var(--primary-text-color);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--ha-space-2, 8px);
    }
    /* Narrow editors: value above color, delete next to both */
    @container (max-width: 420px) {
      .row {
        grid-template-columns: minmax(0, 1fr) 48px;
        row-gap: var(--ha-space-2, 8px);
      }
      .row .value,
      .row .color,
      .row.base .color,
      .error {
        grid-column: 1;
      }
      .delete {
        grid-column: 2;
        grid-row: 1 / span 2;
      }
      .rows {
        gap: var(--ha-space-6, 24px);
      }
    }
  `;
}

if (!customElements.get(COLOR_RULES_EDITOR_TAG)) {
  customElements.define(COLOR_RULES_EDITOR_TAG, ColorRulesEditor);
}
