/**
 * Value dependent colors.
 *
 * A color config is a list of rules, like the `segments` of Home Assistant's gauge card.
 * The order of the rules doesn't matter.
 * - `{ from, color }` is a range: it applies from `from` (inclusive) up to the next higher `from`.
 *   A rule without `from` applies to everything below the lowest `from`.
 * - `{ equals, color }` applies to exactly this value and wins over the ranges.
 * - A rule without `color` uses the default color.
 *
 * ```yaml
 * icon_color:
 *   - color: red        # below -1000
 *   - from: -1000
 *     color: yellow     # -1000 ≤ v < 100
 *   - from: 100
 *     color: green      # 100 and above
 *   - equals: 0
 *     color: grey       # exactly 0
 * ```
 *
 * The resolver only maps a value to a color, so it can be reused for any value source.
 */
export interface ColorRange {
  from?: number | null;
  color?: string;
}

export interface ColorExact {
  equals: number | string | boolean;
  color?: string;
}

export type ColorRule = ColorRange | ColorExact;

/** The old `{ bigger, equal, smaller }` format, compared against `color_threshold`. */
export interface LegacyColorConfig {
  bigger?: string;
  equal?: string;
  smaller?: string;
}

export type ColorConfig = ColorRule[] | LegacyColorConfig;

/** Colors which mean "use the default color". */
const NO_COLOR = new Set(['', 'none', 'default']);

export function cleanColor(color: unknown): string | undefined {
  if (typeof color !== 'string') return undefined;
  return NO_COLOR.has(color.trim().toLowerCase()) ? undefined : color;
}

export function isExactRule(rule: ColorRule): rule is ColorExact {
  return !!rule && typeof rule === 'object' && 'equals' in rule;
}

export function isLegacyColorConfig(config: unknown): config is LegacyColorConfig {
  return (
    !!config &&
    typeof config === 'object' &&
    !Array.isArray(config) &&
    ('bigger' in config || 'equal' in config || 'smaller' in config)
  );
}

/** Start of a range rule: -Infinity without `from`, undefined if `from` is invalid. */
export function rangeStart(rule: ColorRange): number | undefined {
  const from = (rule as { from?: unknown }).from;
  if (from === undefined || from === null) return -Infinity;
  if (typeof from !== 'number' && (typeof from !== 'string' || from.trim() === '')) return undefined;
  const num = Number(from);
  return Number.isNaN(num) ? undefined : num;
}

/** YAML 1.1 turns on/off into booleans; compare them like Home Assistant states. */
export function normalizeExact(value: unknown): string | number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value === 'boolean') return value ? 'on' : 'off';
  if (typeof value === 'number') return Number.isNaN(value) ? undefined : value;
  const str = String(value);
  const num = Number(str);
  return str.trim() !== '' && Number.isFinite(num) ? num : str;
}

/**
 * Converts the legacy `{ bigger, equal, smaller }` object into rules.
 * The result colors values exactly like the legacy logic did (> / == / < threshold).
 */
function legacyToRules(legacy: LegacyColorConfig, threshold: number): ColorRule[] {
  const smaller = cleanColor(legacy.smaller);
  const equal = cleanColor(legacy.equal);
  const bigger = cleanColor(legacy.bigger);
  const rules: ColorRule[] = [];
  if (smaller) rules.push({ color: smaller });
  if (bigger) rules.push({ from: threshold, color: bigger });
  else if (smaller) rules.push({ from: threshold });
  if (equal) rules.push({ equals: threshold, color: equal });
  else if (bigger) rules.push({ equals: threshold });
  return rules;
}

/**
 * Brings any supported color config into the rule format.
 * @param threshold `color_threshold`, only used for the legacy format
 */
export function toRules(config: ColorConfig | undefined | null, threshold = 0): ColorRule[] {
  if (!config) return [];
  if (Array.isArray(config)) return config.filter((rule) => !!rule && typeof rule === 'object');
  if (isLegacyColorConfig(config)) return legacyToRules(config, threshold);
  return [];
}

/**
 * Finds the rule which applies to a value.
 * Exact rules win over ranges. If several rules match equally, the last one wins (like the gauge card).
 */
export function findRule(rules: ColorRule[], value: unknown): ColorRule | undefined {
  const v = normalizeExact(value);
  if (v === undefined) return undefined;

  for (let i = rules.length - 1; i >= 0; i--) {
    const rule = rules[i];
    if (isExactRule(rule) && normalizeExact(rule.equals) === v) return rule;
  }

  if (typeof v !== 'number') return undefined;
  let best: ColorRule | undefined;
  let bestStart = -Infinity;
  for (const rule of rules) {
    if (isExactRule(rule)) continue;
    const start = rangeStart(rule);
    if (start === undefined || start > v) continue;
    if (!best || start >= bestStart) {
      best = rule;
      bestStart = start;
    }
  }
  return best;
}

/**
 * Resolves the color for a value.
 * @returns The configured color (not yet converted to CSS) or undefined for the default color
 */
export function resolveColor(rules: ColorRule[], value: unknown): string | undefined {
  const rule = findRule(rules, value);
  return rule ? cleanColor(rule.color) : undefined;
}

/** Removes floating point noise (e.g. 1.005 kW * 1000 = 1004.9999999999999 W) before comparing. */
export function roundForCompare(value: number): number {
  return Math.round(value * 1e6) / 1e6 + 0; // + 0 turns -0 into 0
}
