const THEME_COLORS = new Set([
  'primary',
  'accent',
  'red',
  'pink',
  'purple',
  'deep-purple',
  'indigo',
  'blue',
  'light-blue',
  'cyan',
  'teal',
  'green',
  'light-green',
  'lime',
  'yellow',
  'amber',
  'orange',
  'deep-orange',
  'brown',
  'light-grey',
  'grey',
  'dark-grey',
  'blue-grey',
  'black',
  'white',
  // Only available in yaml
  'primary-text',
  'secondary-text',
  'disabled',
]);

/** Turns Home Assistant's color names into CSS variables, any other color is used as is. */
export function computeCssColor(color: string): string {
  return THEME_COLORS.has(color) ? `var(--${color}-color)` : color;
}
