/**
 * Value dependent colors.
 *
 * A color config is an ordered list of segments, read like a number line from low to high values:
 * - An entry with a `value` is a point. It colors exactly that value.
 * - An entry without a `value` is a range. It colors everything strictly between the point before it
 *   and the point after it (or -∞ / +∞ at the ends of the list).
 *
 * ```yaml
 * arrow_color:
 *   - color: red       # below -5
 *   - value: -5
 *     color: orange    # exactly -5
 *   - color: yellow    # between -5 and 5
 *   - value: 5         # exactly 5: no color
 *   - color: green     # above 5
 * ```
 *
 * The resolver only maps a number to a color, so it can be reused for any value (e.g. secondary info).
 */
export interface ColorSegment {
  color?: string;
  value?: number;
}

/** The old `{ bigger, equal, smaller }` format, compared against `color_threshold`. */
export interface LegacyColorConfig {
  bigger?: string;
  equal?: string;
  smaller?: string;
}

export type ColorConfig = ColorSegment[] | LegacyColorConfig;

/** Colors which mean "use the default color". */
const NO_COLOR = new Set(['', 'none']);

function cleanColor(color: unknown): string | undefined {
  if (typeof color !== 'string') return undefined;
  return NO_COLOR.has(color.trim()) ? undefined : color;
}

function pointValue(segment: ColorSegment): number | undefined {
  const raw = (segment as { value?: unknown }).value;
  if (raw === undefined || raw === null || raw === '') return undefined;
  const num = Number(raw);
  return Number.isFinite(num) ? num : undefined;
}

export function isPoint(segment: ColorSegment): boolean {
  return pointValue(segment) !== undefined;
}

/**
 * Converts the legacy `{ bigger, equal, smaller }` object into segments.
 * The result colors values exactly like the legacy logic did.
 */
export function legacyToSegments(legacy: LegacyColorConfig, threshold = 0): ColorSegment[] {
  const segments: ColorSegment[] = [];
  const add = (segment: ColorSegment, color?: string) => {
    const c = cleanColor(color);
    segments.push(c ? { ...segment, color: c } : segment);
  };
  add({}, legacy.smaller);
  add({ value: threshold }, legacy.equal);
  add({}, legacy.bigger);
  return segments;
}

/**
 * Brings any supported color config into the segment format.
 * @param config Segment list or legacy object
 * @param threshold Only used for the legacy format (`color_threshold`)
 */
export function toSegments(config: ColorConfig | undefined | null, threshold = 0): ColorSegment[] {
  if (!config) return [];
  if (Array.isArray(config)) return config.filter((s) => s && typeof s === 'object');
  if (typeof config === 'object') return legacyToSegments(config, threshold);
  return [];
}

/**
 * Finds the color for a value.
 * Points win over ranges; if several entries match, the first one wins.
 * @returns The configured color string (not yet converted to CSS) or undefined for the default color
 */
export function resolveSegmentColor(segments: ColorSegment[], value: number): string | undefined {
  if (typeof value !== 'number' || Number.isNaN(value)) return undefined;

  const points = segments.map(pointValue);

  // 1. Exact points
  for (let i = 0; i < segments.length; i++) {
    if (points[i] === value) return cleanColor(segments[i].color);
  }

  // 2. Ranges between the neighbouring points
  let lower = -Infinity;
  for (let i = 0; i < segments.length; i++) {
    const point = points[i];
    if (point !== undefined) {
      lower = point;
      continue;
    }
    let upper = Infinity;
    for (let j = i + 1; j < segments.length; j++) {
      const next = points[j];
      if (next !== undefined) {
        upper = next;
        break;
      }
    }
    if (value > lower && value < upper) return cleanColor(segments[i].color);
  }
  return undefined;
}

/**
 * Resolves a color config (segments or legacy object) for a value.
 * @param threshold `color_threshold`, only used for the legacy format
 */
export function resolveColor(config: ColorConfig | undefined | null, value: number, threshold = 0): string | undefined {
  return resolveSegmentColor(toSegments(config, threshold), value);
}

/**
 * Editor friendly view of a segment list: always alternating range, point, range, ..., range.
 * `ranges.length === points.length + 1`
 */
export interface SegmentModel {
  ranges: (string | undefined)[];
  points: { value: number; color?: string }[];
}

export function segmentsToModel(segments: ColorSegment[]): SegmentModel {
  const model: SegmentModel = { ranges: [undefined], points: [] };
  let rangeSeen = false;
  for (const segment of segments) {
    const value = pointValue(segment);
    if (value !== undefined) {
      model.points.push({ value, color: cleanColor(segment.color) });
      model.ranges.push(undefined);
      rangeSeen = false;
    } else if (!rangeSeen) {
      // Multiple ranges between the same points: the first one wins (same as the resolver)
      model.ranges[model.ranges.length - 1] = cleanColor(segment.color);
      rangeSeen = true;
    }
  }
  return model;
}

/** Serializes the editor model into the shortest equivalent segment list. */
export function modelToSegments(model: SegmentModel): ColorSegment[] {
  const segments: ColorSegment[] = [];
  model.ranges.forEach((range, i) => {
    if (range) segments.push({ color: range });
    const point = model.points[i];
    if (point) segments.push(point.color ? { value: point.value, color: point.color } : { value: point.value });
  });
  return segments;
}

export function isLegacyColorConfig(config: unknown): config is LegacyColorConfig {
  return !!config && typeof config === 'object' && !Array.isArray(config);
}
