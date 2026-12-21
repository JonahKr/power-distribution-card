import { mdiChevronDown, mdiChevronUp, mdiContentCopy, mdiDelete, mdiPlus } from '@mdi/js';
import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { COLOR_RULES_EDITOR_TAG } from '../card-tags';
import { deepEqual } from '../deep-equal';
import { localize } from '../localize/localize';
import { fireCustomEvent, formatNumber, type HomeAssistant } from '../utils';
import { type ColorRule, cleanColor, findRule, isExactRule, rangeStart } from '../utils/color-rules';
import { computeCssColor } from '../utils/compute-color';
import type { HaFormSchema } from './ha-form';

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

/** Position on the value scale; text values (e.g. "on") go to the top */
function sortValue(row: Row): number {
  if (row.kind === 'base') return -Infinity;
  const num = Number(row.value);
  return typeof row.value === 'string' && (row.value.trim() === '' || Number.isNaN(num)) ? Infinity : num;
}

/** Display order: high values on top. At the same value the range is shown above the exact value. */
function compareRows(a: Row, b: Row): number {
  const diff = sortValue(b) - sortValue(a);
  if (diff !== 0 && !Number.isNaN(diff)) return diff;
  if (a.kind !== b.kind) return a.kind === 'exact' ? 1 : -1;
  return a.id - b.id;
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
 * Edits one value dependent color config (a list of color rules, like Home Assistant's gauge segments).
 *
 * Shown as a compact legend: one line per range with a color stripe (together they form a vertical scale,
 * high values on top) and exact values as dots between them. Clicking a line opens its fields in place.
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

  /** The line which is opened for editing */
  @state() private _openId?: number;

  /** Position of the open line, kept while editing so the line doesn't jump around while typing */
  private _openIndex = 0;

  private _lastEmitted?: ColorRule[];

  private _nextId = 0;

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
      this._openId = undefined;
    }
    if (this._expanded === undefined) this._expanded = (this.rules ?? []).length > 0;
  }

  private _buildRows(rules: ColorRule[]): Row[] {
    let base: Row | undefined;
    const rows: Row[] = [];
    for (const rule of rules) {
      const color = cleanColor(rule.color);
      if (isExactRule(rule)) {
        const value = typeof rule.equals === 'boolean' ? (rule.equals ? 'on' : 'off') : rule.equals;
        rows.push({ id: this._nextId++, kind: 'exact', value, color });
        continue;
      }
      const start = rangeStart(rule);
      if (start === undefined) continue; // invalid `from`, ignored by the card as well
      if (start === -Infinity) base = { id: this._nextId++, kind: 'base', color };
      else rows.push({ id: this._nextId++, kind: 'range', value: start, color });
    }
    if (rows.some((r) => r.kind === 'range') && !base) base = { id: this._nextId++, kind: 'base' };
    return base ? [...rows, base] : rows;
  }

  private _rowsToRules(rows: Row[], keepEmptyBase = false): ColorRule[] {
    const rules: ColorRule[] = [];
    // Saved like the gauge editor does: lowest first
    for (const row of [...rows].sort((a, b) => compareRows(b, a))) {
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
    // Without ranges an uncolored base line has no purpose
    const hasRanges = rows.some((r) => r.kind === 'range');
    this._rows = rows.filter((r) => r.kind !== 'base' || hasRanges || r.color || r.id === this._openId);
    const rules = this._rowsToRules(this._rows);
    this._lastEmitted = rules;
    fireCustomEvent<ColorRule[] | undefined>(this, 'rules-changed', rules.length ? rules : undefined);
  }

  private _updateRow(id: number, changes: Partial<Row>): void {
    this._setRows(this._rows.map((row) => (row.id === id ? { ...row, ...changes } : row)));
  }

  /** Rows in display order; the open line stays where it was when it was opened. */
  private _displayRows(): Row[] {
    const open = this._rows.find((r) => r.id === this._openId);
    const others = this._rows.filter((r) => r !== open).sort(compareRows);
    if (open) others.splice(Math.min(this._openIndex, others.length), 0, open);
    return others;
  }

  private _open(row: Row | undefined): void {
    if (!row || row.id === this._openId) {
      this._openId = undefined;
    } else {
      // Index in the sorted list without the previously open line
      this._openId = undefined;
      this._openIndex = this._displayRows().indexOf(row);
      this._openId = row.id;
    }
    // Drop an uncolored base line that only existed while it was open (it's not part of the rules anyway)
    const hasRanges = this._rows.some((r) => r.kind === 'range');
    this._rows = this._rows.filter((r) => r.kind !== 'base' || hasRanges || r.color || r.id === this._openId);
  }

  private _fmt(value: number | string | undefined): string {
    if (typeof value !== 'number') return String(value ?? '');
    return formatNumber(value || 0, this.hass?.locale);
  }

  private _withUnit(value: number | string | undefined): string {
    return this.unit && typeof value === 'number' ? `${this._fmt(value)} ${this.unit}` : this._fmt(value);
  }

  /** The row whose color currently applies */
  private _activeRow(): Row | undefined {
    if (this.currentValue === undefined || Number.isNaN(this.currentValue)) return undefined;
    const rules = this._rowsToRules(this._rows, true);
    const rule = findRule(rules, this.currentValue);
    if (!rule) return undefined;
    // _rowsToRules sorts; map back by kind and value
    return this._rows.find((row) =>
      isExactRule(rule)
        ? row.kind === 'exact' && valueKey(row.value) === valueKey(rule.equals as number | string)
        : rangeStart(rule) === -Infinity
          ? row.kind === 'base'
          : row.kind === 'range' && row.value === rangeStart(rule),
    );
  }

  private _rangeText(row: Row): string {
    const starts = this._rows.filter((r) => r.kind === 'range').map((r) => r.value as number);
    if (row.kind === 'base') {
      if (!starts.length) return t('all_values');
      return t('below', { value: this._withUnit(Math.min(...starts)) });
    }
    if (row.kind === 'exact') return t('exactly', { value: this._withUnit(row.value) });
    const from = row.value as number;
    const higher = starts.filter((s) => s > from);
    if (!higher.length) return t('above', { from: this._withUnit(from) });
    return t('between', { from: this._fmt(from), to: this._withUnit(Math.min(...higher)) });
  }

  private _colorName(color: string | undefined): string {
    if (!color) return t('default_color');
    const translated = this.hass?.localize?.(`ui.components.color-picker.colors.${color}`);
    if (translated) return translated;
    const name = color.replace(/-/g, ' ');
    return name.charAt(0).toUpperCase() + name.slice(1);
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
    const rows = this._displayRows();
    const empty = rows.length === 0;

    return html`
      <ha-expansion-panel outlined .header=${this.header} .secondary=${this._summary()} .expanded=${this._expanded}>
        <ha-svg-icon slot="leading-icon" .path=${this.iconPath}></ha-svg-icon>
        <div class="content">
          ${this.legacy ? html`<ha-alert alert-type="info">${t('legacy')}</ha-alert>` : nothing}
          ${this._renderCurrentValue()}
          ${empty ? html`<p class="empty">${t('empty')}</p>` : nothing}
          ${
            empty
              ? nothing
              : html`<div class="list">
                ${repeat(
                  rows,
                  (row) => row.id,
                  (row) => this._renderItem(row, row === active),
                )}
              </div>`
          }
          <div class="actions">
            <ha-button appearance="plain" @click=${this._addRange}>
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

  private _renderCurrentValue() {
    const value = this.currentValue;
    if (value === undefined || Number.isNaN(value)) return nothing;
    const shown = this.shownValue !== undefined && this.shownValue !== value ? this.shownValue : undefined;
    return html`<p class="current">
      ${t('current_value')} <b>${this._withUnit(value)}</b>${
        shown !== undefined ? html` · ${t('shown_as', { value: this._withUnit(shown) })}` : nothing
      }
    </p>`;
  }

  private _renderItem(row: Row, active: boolean): TemplateResult {
    const open = row.id === this._openId;
    const color = row.color ? computeCssColor(row.color) : undefined;
    const marker =
      row.kind === 'exact'
        ? html`<span class="marker"><span class="dot ${color ? '' : 'none'}" style=${color ? `background:${color}` : ''}></span></span>`
        : html`<span class="stripe ${color ? '' : 'none'}" style=${color ? `background:${color}` : ''}></span>`;
    return html`
      <div
        class="item ${row.kind} ${open ? 'open' : ''}"
        role="button"
        tabindex="0"
        aria-expanded=${open ? 'true' : 'false'}
        aria-current=${active ? 'true' : 'false'}
        @click=${() => this._open(row)}
        @keydown=${(ev: KeyboardEvent) => {
          if (ev.target !== ev.currentTarget || (ev.key !== 'Enter' && ev.key !== ' ')) return;
          ev.preventDefault();
          this._open(row);
        }}
      >
        ${marker}
        <div class="text">
          <div class="primary">${this._rangeText(row)}</div>
          <div class="secondary">${this._colorName(row.color)}</div>
        </div>
        ${active ? html`<span class="now">${t('now')}</span>` : nothing}
        <ha-svg-icon class="chevron" .path=${open ? mdiChevronUp : mdiChevronDown}></ha-svg-icon>
      </div>
      ${open ? this._renderEdit(row) : nothing}
    `;
  }

  private _renderEdit(row: Row): TemplateResult {
    const colorField: HaFormSchema = { name: 'color', selector: { ui_color: {} } };
    let schema: HaFormSchema[];
    if (row.kind === 'base') {
      schema = [colorField];
    } else {
      const name = row.kind === 'exact' ? 'equals' : 'from';
      // Exact values from YAML may be text (e.g. "on"), everything else is a number
      const valueField: HaFormSchema =
        typeof row.value === 'number'
          ? { name, selector: { number: { mode: 'box', step: 'any' } } }
          : { name, selector: { text: {} } };
      schema = [{ type: 'grid', name: '', schema: [valueField, colorField] }];
    }
    const data = { color: row.color ?? '', [row.kind === 'exact' ? 'equals' : 'from']: row.value };
    const canDelete = row.kind !== 'base' || !this._rows.some((r) => r.kind === 'range');
    const duplicate = row.kind !== 'base' && this._isDuplicate(row);

    return html`
      <div class="edit">
        <ha-form
          .hass=${this.hass}
          .data=${data}
          .schema=${schema}
          .computeLabel=${this._computeLabel}
          @value-changed=${(ev: CustomEvent) => this._formChanged(ev, row)}
        ></ha-form>
        ${
          duplicate
            ? html`<div class="error">
              ${t(row.kind === 'exact' ? 'duplicate_exact' : 'duplicate_range', { value: this._withUnit(row.value) })}
            </div>`
            : nothing
        }
        <div class="edit-actions">
          ${
            canDelete
              ? html`<ha-button appearance="plain" variant="danger" @click=${() => this._delete(row)}>
                <ha-svg-icon slot="start" .path=${mdiDelete}></ha-svg-icon>
                ${t(row.kind === 'exact' ? 'delete_exact' : 'delete_range')}
              </ha-button>`
              : html`<span></span>`
          }
          <ha-button appearance="plain" @click=${() => this._open(undefined)}>${t('done')}</ha-button>
        </div>
      </div>
    `;
  }

  private _computeLabel = (schema: HaFormSchema): string => {
    if (schema.name === 'color') return t('color');
    const label = t(schema.name === 'from' ? 'starts_at' : 'value');
    return this.unit ? `${label} (${this.unit})` : label;
  };

  private _isDuplicate(row: Row): boolean {
    const key = valueKey(row.value);
    return this._rows.some((other) => other !== row && other.kind === row.kind && valueKey(other.value) === key);
  }

  private _formChanged(ev: CustomEvent, row: Row): void {
    ev.stopPropagation();
    const data = ev.detail.value as { color?: string; from?: unknown; equals?: unknown };
    const changes: Partial<Row> = { color: cleanColor(data.color) };
    if (row.kind !== 'base') {
      const raw = row.kind === 'exact' ? data.equals : data.from;
      // Keep the last valid value while the field is empty or incomplete
      if (raw !== undefined && raw !== null && raw !== '') {
        if (typeof row.value === 'number') {
          const num = Number(raw);
          if (Number.isFinite(num)) changes.value = num;
        } else {
          changes.value = String(raw);
        }
      }
    }
    this._updateRow(row.id, changes);
  }

  private _addRange(): void {
    const starts = this._rows.filter((r) => r.kind === 'range').map((r) => r.value as number);
    const value = starts.length ? Math.max(...starts) + 100 : 0;
    const row: Row = { id: this._nextId++, kind: 'range', value };
    const rows = [...this._rows, row];
    if (!rows.some((r) => r.kind === 'base')) rows.push({ id: this._nextId++, kind: 'base' });
    this._expanded = true;
    this._openId = undefined;
    this._rows = rows;
    this._openIndex = this._displayRows().indexOf(row);
    this._openId = row.id;
    this._setRows(rows);
  }

  private _addExact(): void {
    const used = this._rows.filter((r) => r.kind === 'exact').map((r) => Number(r.value));
    const value = used.includes(0) ? Math.max(...used.filter((v) => !Number.isNaN(v))) + 1 : 0;
    const row: Row = { id: this._nextId++, kind: 'exact', value };
    this._expanded = true;
    this._openId = undefined;
    this._rows = [...this._rows, row];
    this._openIndex = this._displayRows().indexOf(row);
    this._openId = row.id;
    this._setRows(this._rows);
  }

  private _delete(row: Row): void {
    this._openId = undefined;
    this._setRows(this._rows.filter((r) => r !== row));
  }

  private _copy(): void {
    if (!this.copyRules?.length) return;
    this._openId = undefined;
    this._setRows(this._buildRows(structuredClone(this.copyRules)));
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
      display: flex;
      flex-direction: column;
      gap: var(--ha-space-3, 12px);
      padding: var(--ha-space-1, 4px) var(--ha-space-3, 12px) var(--ha-space-2, 8px);
    }
    .current,
    .empty {
      margin: 0;
      font-size: var(--ha-font-size-s, 12px);
      color: var(--secondary-text-color);
    }
    .empty {
      font-size: var(--ha-font-size-m, 14px);
      line-height: 1.4;
    }
    .current b {
      font-weight: var(--ha-font-weight-medium, 500);
      color: var(--primary-text-color);
    }

    /* Legend list */
    .list {
      border: 1px solid var(--divider-color);
      border-radius: var(--ha-border-radius-md, 8px);
      overflow: hidden;
    }
    .item {
      display: flex;
      align-items: center;
      gap: var(--ha-space-3, 12px);
      min-height: 52px;
      padding-inline: 10px var(--ha-space-2, 8px);
      cursor: pointer;
      outline: none;
      position: relative;
    }
    .item.exact {
      min-height: 44px;
    }
    .list > * + * {
      border-top: 1px solid var(--divider-color);
    }
    .item:hover {
      background: rgba(var(--rgb-primary-text-color, 0, 0, 0), 0.04);
    }
    .item:focus-visible {
      box-shadow: inset 0 0 0 2px var(--primary-color);
    }
    .item.open,
    .edit {
      background: rgba(var(--rgb-primary-color), 0.08);
    }
    .stripe {
      align-self: stretch;
      width: 6px;
      flex: none;
    }
    .marker {
      align-self: stretch;
      width: 6px;
      flex: none;
      position: relative;
    }
    .dot {
      position: absolute;
      left: 50%;
      top: 50%;
      width: 14px;
      height: 14px;
      margin: -7px 0 0 -7px;
      border-radius: 50%;
      border: 2px solid var(--card-background-color, var(--primary-background-color));
      box-shadow: 0 0 0 1px var(--divider-color);
    }
    .stripe.none,
    .dot.none {
      background: repeating-linear-gradient(135deg, transparent 0 3px, var(--secondary-text-color) 3px 4px);
      opacity: 0.6;
    }
    .text {
      flex: 1;
      min-width: 0;
      padding: var(--ha-space-2, 8px) 0;
    }
    .primary {
      font-size: var(--ha-font-size-m, 14px);
      color: var(--primary-text-color);
      font-variant-numeric: tabular-nums;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .secondary {
      font-size: var(--ha-font-size-s, 12px);
      color: var(--secondary-text-color);
    }
    .now {
      flex: none;
      padding: 2px var(--ha-space-2, 8px);
      border-radius: var(--ha-border-radius-pill, 9999px);
      font-size: 11px;
      font-weight: var(--ha-font-weight-medium, 500);
      color: var(--primary-color);
      background: rgba(var(--rgb-primary-color), 0.14);
      white-space: nowrap;
    }
    .chevron {
      flex: none;
      color: var(--secondary-text-color);
    }

    /* Inline editor of the open line */
    .edit {
      /* fields line up with the text of the lines */
      padding: var(--ha-space-3, 12px) var(--ha-space-3, 12px) var(--ha-space-1, 4px) 28px;
    }
    .edit-actions {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-top: var(--ha-space-2, 8px);
    }
    .error {
      margin-top: var(--ha-space-1, 4px);
      padding: 0 var(--ha-space-4, 16px);
      font-size: var(--ha-font-size-s, 12px);
      color: var(--error-color);
    }
    .actions {
      display: flex;
      flex-wrap: wrap;
      gap: var(--ha-space-1, 4px);
    }
  `;
}

if (!customElements.get(COLOR_RULES_EDITOR_TAG)) {
  customElements.define(COLOR_RULES_EDITOR_TAG, ColorRulesEditor);
}
