import { mdiChevronDown, mdiChevronUp, mdiClose, mdiContentCopy, mdiPlus } from '@mdi/js';
import { css, html, LitElement, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { repeat } from 'lit/directives/repeat.js';
import { COLOR_RULES_EDITOR_TAG } from '../card-tags';
import { deepEqual } from '../deep-equal';
import { localize } from '../localize/localize';
import { fireCustomEvent, formatNumber, type HomeAssistant } from '../utils';
import { type ColorRule, cleanColor, findRule, isExactRule, normalizeExact, rangeStart } from '../utils/color-rules';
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

/** Position on the value scale; text values (e.g. "on") go to the top */
function position(row: Row): number {
  if (row.kind === 'base') return -Infinity;
  return typeof row.value === 'number' ? row.value : Infinity;
}

function toRule({ kind, value, color }: Row): ColorRule {
  const rule = color ? { color } : {};
  if (kind === 'base') return rule;
  return kind === 'range' ? { from: value as number, ...rule } : { equals: value as number | string, ...rule };
}

/** The row the card would use for a value */
function findRow(rows: Row[], value: unknown): Row | undefined {
  const rules = rows.map(toRule);
  return rows[rules.indexOf(findRule(rules, value) as ColorRule)];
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
 * high values on top). Exact values are exceptions inside a range: a dot on its stripe, listed right below it.
 * Clicking a line opens its fields in place.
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
    const rows: Row[] = [];
    for (const rule of rules) {
      const exact = isExactRule(rule);
      const value = exact ? normalizeExact(rule.equals) : rangeStart(rule);
      if (value === undefined) continue; // invalid, ignored by the card as well
      const kind = exact ? 'exact' : value === -Infinity ? 'base' : 'range';
      rows.push({ id: this._nextId++, kind, value, color: cleanColor(rule.color) });
    }
    return this._withBase(rows);
  }

  /** The base line (below the lowest range) always exists next to ranges, otherwise only with a color */
  private _withBase(rows: Row[]): Row[] {
    const base = rows.filter((r) => r.kind === 'base').pop();
    const others = rows.filter((r) => r.kind !== 'base');
    if (others.some((r) => r.kind === 'range')) return [...others, base ?? { id: this._nextId++, kind: 'base' }];
    return base?.color ? [...others, base] : others;
  }

  private _setRows(rows: Row[]): void {
    this._rows = this._withBase(rows);
    // Saved like the gauge editor does: lowest first
    const rules = this._rows
      .filter((r) => r.kind !== 'base' || r.color)
      .sort((a, b) => position(a) - position(b))
      .map(toRule);
    this._lastEmitted = rules;
    fireCustomEvent<ColorRule[] | undefined>(this, 'rules-changed', rules.length ? rules : undefined);
  }

  private _ranges(): Row[] {
    return this._rows.filter((r) => r.kind !== 'exact');
  }

  /** High values on top, exact values below their range. The open line stays where it was when it was opened. */
  private _displayRows(): Row[] {
    const byValue = (a: Row, b: Row) => position(b) - position(a);
    const ranges = this._ranges();
    const exacts = this._rows.filter((r) => r.kind === 'exact').sort(byValue);
    const inside = (range?: Row) => exacts.filter((r) => findRow(ranges, r.value) === range);
    const rows = [...inside(), ...[...ranges].sort(byValue).flatMap((range) => [range, ...inside(range)])];

    const open = rows.findIndex((r) => r.id === this._openId);
    if (open >= 0) rows.splice(this._openIndex, 0, ...rows.splice(open, 1));
    return rows;
  }

  private _open(row: Row): void {
    this._openId = undefined;
    this._openIndex = this._displayRows().indexOf(row);
    this._openId = row.id;
  }

  private _toggle(row: Row): void {
    if (row.id === this._openId) this._openId = undefined;
    else this._open(row);
  }

  private _fmt(value: number | string | undefined): string {
    if (typeof value !== 'number') return String(value ?? '');
    return formatNumber(value || 0, this.hass?.locale);
  }

  private _withUnit(value: number | string | undefined): string {
    return this.unit && typeof value === 'number' ? `${this._fmt(value)} ${this.unit}` : this._fmt(value);
  }

  private _rangeText(row: Row): string {
    const value = this._withUnit(row.value);
    if (row.kind === 'exact') return t('exactly', { value });
    const higher = this._ranges()
      .map(position)
      .filter((start) => start > position(row));
    const next = this._withUnit(Math.min(...higher));
    if (row.kind === 'base') return higher.length ? t('below', { value: next }) : t('all_values');
    return higher.length ? t('between', { from: this._fmt(row.value), to: next }) : t('above', { from: value });
  }

  private _colorName(color: string | undefined): string {
    if (!color) return t('default_color');
    const translated = this.hass?.localize?.(`ui.components.color-picker.colors.${color}`);
    if (translated) return translated;
    const name = color.replace(/-/g, ' ');
    return name.charAt(0).toUpperCase() + name.slice(1);
  }

  private _summary(): string {
    const ranges = this._ranges().length;
    const exacts = this._rows.length - ranges;
    const count = (key: string, n: number) => (n ? [t(n === 1 ? key : `${key}s`, { count: n })] : []);
    return [...count('summary_range', ranges), ...count('summary_exact', exacts)].join(' · ') || t('summary_default');
  }

  protected render() {
    if (!this.hass) return nothing;

    const active = findRow(this._rows, this.currentValue);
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
            <ha-button appearance="plain" @click=${() => this._add('range', 100)}>
              <ha-svg-icon slot="start" .path=${mdiPlus}></ha-svg-icon>${t('add_range')}
            </ha-button>
            <ha-button appearance="plain" @click=${() => this._add('exact', 1)}>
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
    const exact = row.kind === 'exact';
    const stripe = exact ? findRow(this._ranges(), row.value) : row;
    const fill = (color?: string) => (color ? `background:${computeCssColor(color)}` : nothing);
    // The lowest range always exists while there are others
    const canDelete = row.kind !== 'base' || this._ranges().length === 1;
    return html`
      <div class="item ${row.kind} ${open ? 'open' : ''}" @click=${() => this._toggle(row)}>
        <span class="stripe" style=${fill(stripe?.color)}>
          ${exact ? html`<span class="dot" style=${fill(row.color)}></span>` : nothing}
        </span>
        <div
          class="text"
          role="button"
          tabindex="0"
          aria-expanded=${open ? 'true' : 'false'}
          aria-current=${active ? 'true' : 'false'}
          @keydown=${(ev: KeyboardEvent) => {
            if (ev.key !== 'Enter' && ev.key !== ' ') return;
            ev.preventDefault();
            this._toggle(row);
          }}
        >
          <div class="primary">${this._rangeText(row)}</div>
          <div class="secondary">${this._colorName(row.color)}</div>
        </div>
        ${active ? html`<span class="now">${t('now')}</span>` : nothing}
        ${
          open && canDelete
            ? html`<ha-icon-button
              class="remove-icon"
              .label=${t(exact ? 'delete_exact' : 'delete_range')}
              .path=${mdiClose}
              @click=${(ev: Event) => {
                ev.stopPropagation();
                this._delete(row);
              }}
            ></ha-icon-button>`
            : nothing
        }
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
    const duplicate = this._rows.some((r) => r !== row && r.kind === row.kind && r.value === row.value);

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
      </div>
    `;
  }

  private _computeLabel = (schema: HaFormSchema): string => {
    if (schema.name === 'color') return t('color');
    const label = t(schema.name === 'from' ? 'starts_at' : 'value');
    return this.unit ? `${label} (${this.unit})` : label;
  };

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
    this._setRows(this._rows.map((r) => (r.id === row.id ? { ...r, ...changes } : r)));
  }

  /** Adds a line above the highest one of its kind and opens it */
  private _add(kind: 'range' | 'exact', step: number): void {
    const used = this._rows.filter((r) => r.kind === kind && typeof r.value === 'number').map(position);
    const row: Row = { id: this._nextId++, kind, value: used.length ? Math.max(...used) + step : 0 };
    this._setRows([...this._rows, row]);
    this._open(row);
    this._expanded = true;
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
    }
    .list > * + * {
      border-top: 1px solid var(--divider-color);
    }
    .item:hover {
      background: rgba(var(--rgb-primary-text-color, 0, 0, 0), 0.04);
    }
    .item:has(.text:focus-visible) {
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
      position: relative;
      /* without a color */
      background: repeating-linear-gradient(135deg, transparent 0 3px, var(--secondary-text-color) 3px 4px);
    }
    .dot {
      position: absolute;
      box-sizing: border-box;
      left: 50%;
      top: 50%;
      width: 18px;
      height: 18px;
      transform: translate(-50%, -50%);
      border-radius: 50%;
      border: 2px solid var(--card-background-color, var(--primary-background-color));
      background: var(--secondary-text-color);
    }
    .text {
      flex: 1;
      min-width: 0;
      outline: none;
      padding: var(--ha-space-2, 8px) 0;
    }
    .exact .text {
      padding-inline-start: var(--ha-space-3, 12px);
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
    .remove-icon {
      flex: none;
      --mdc-icon-button-size: 36px;
      --ha-icon-button-size: 36px;
      /* the button has its own padding around the icon */
      margin-inline: -6px;
      color: var(--secondary-text-color);
    }
    .chevron {
      flex: none;
      color: var(--secondary-text-color);
    }

    /* Inline editor of the open line */
    .edit {
      /* fields line up with the text of the lines */
      padding: var(--ha-space-3, 12px) var(--ha-space-3, 12px) var(--ha-space-3, 12px) 28px;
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
